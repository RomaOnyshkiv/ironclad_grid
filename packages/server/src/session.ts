import {
  createWorld,
  LEVELS,
  step,
  type ClientMessage,
  type ConfigureMessage,
  type GameSettings,
  type JoinMessage,
  type LobbyPlayer,
  type PlayerInputs,
  type RejectReason,
  type SessionPhase,
  type Skin,
  type Slot,
  type WorldState,
} from '@ironclad/shared';
import { noPhotos, type ClientId, type Clock, type PhotoLookup, type Transport } from './ports.ts';

export interface SessionOptions {
  transport: Transport;
  clock: Clock;
  photos?: PhotoLookup;
}

interface Seat {
  slot: Slot;
  name: string;
  /** Kept in memory only, for rejoin checks. Never sent, logged or persisted. */
  secret: string;
  skin: Skin;
  /** Connection currently holding this seat, or null while disconnected. */
  client: ClientId | null;
}

/**
 * The single game session: lobby state machine, player seats and the running world.
 * Transport-agnostic and clock-injected so it can be tested without sockets or real time.
 *
 *   EMPTY → LOBBY → (PLAYING | WAITING_FOR_P2 → PLAYING) → GAME_OVER → LOBBY
 */
export class Session {
  private readonly transport: Transport;
  private readonly clock: Clock;
  private readonly photos: PhotoLookup;

  private currentPhase: SessionPhase = 'EMPTY';
  private seats: Seat[] = [];
  private settings: GameSettings | null = null;
  private currentWorld: WorldState | null = null;
  private inputs: PlayerInputs = {};
  /** One-shot messages for a client, attached to its next lobbyState. */
  private readonly notices = new Map<ClientId, string>();

  constructor(opts: SessionOptions) {
    this.transport = opts.transport;
    this.clock = opts.clock;
    this.photos = opts.photos ?? noPhotos;
  }

  get phase(): SessionPhase {
    return this.currentPhase;
  }

  /** The running world (live object), or null outside a game. */
  get world(): WorldState | null {
    return this.currentWorld;
  }

  handleMessage(client: ClientId, message: ClientMessage): void {
    switch (message.type) {
      case 'join':
        this.join(client, message);
        return;
      case 'configure':
        this.configure(client, message);
        return;
      case 'input': {
        const seat = this.seatOf(client);
        if (seat && this.currentPhase === 'PLAYING') {
          this.inputs[seat.slot] = { dir: message.dir, fire: message.fire };
        }
        return;
      }
      case 'playAgain':
        this.playAgain(client);
        return;
      default: {
        const exhaustive: never = message;
        return exhaustive;
      }
    }
  }

  disconnect(client: ClientId): void {
    const seat = this.seatOf(client);
    if (!seat) return;

    if (this.currentPhase === 'PLAYING') {
      // T10: reserve the seat for rejoin. Until then, treat as leaving.
      seat.client = null;
      this.broadcastLobby();
      return;
    }
    if (seat.slot === 'P1') {
      this.reset('host_left');
      return;
    }
    this.seats = this.seats.filter((s) => s !== seat);
    this.broadcastLobby();
  }

  /** Advances the world one tick (called by the game loop at TICK_HZ). */
  tick(): void {
    if (this.currentPhase !== 'PLAYING' || !this.currentWorld) return;
    if (this.currentWorld.status === 'playing') {
      this.currentWorld = step(this.currentWorld, this.inputs).state;
    }
    if (this.currentWorld.status !== 'playing') this.finishGame();
  }

  // ---- Transitions -----------------------------------------------------------

  private join(client: ClientId, message: JoinMessage): void {
    if (this.seatOf(client)) return this.reject(client, 'invalid');

    switch (this.currentPhase) {
      case 'EMPTY':
        this.seat(client, 'P1', message);
        this.currentPhase = 'LOBBY';
        this.broadcastLobby(client);
        return;
      case 'WAITING_FOR_P2': {
        if (this.nameTaken(message.name)) return this.reject(client, 'name_taken');
        this.seat(client, 'P2', message);
        this.startGame();
        return;
      }
      case 'LOBBY':
        return this.reject(client, 'full');
      case 'PLAYING':
      case 'GAME_OVER':
        return this.reject(client, 'in_progress');
    }
  }

  private configure(client: ClientId, message: ConfigureMessage): void {
    const seat = this.seatOf(client);
    if (!seat || seat.slot !== 'P1' || this.currentPhase !== 'LOBBY') {
      return this.reject(client, 'invalid');
    }
    this.settings = { mode: message.mode, lives: message.lives };
    const p2 = this.seats.find((s) => s.slot === 'P2');

    if (message.mode === 1) {
      if (p2) this.release(p2);
      this.startGame();
    } else if (p2) {
      this.startGame(); // player 2 stayed from the previous game
    } else {
      this.currentPhase = 'WAITING_FOR_P2';
      this.broadcastLobby();
    }
  }

  private playAgain(client: ClientId): void {
    if (!this.seatOf(client) || this.currentPhase !== 'GAME_OVER') {
      return this.reject(client, 'invalid');
    }
    this.currentPhase = 'LOBBY';
    this.settings = null;
    this.currentWorld = null;
    this.inputs = {};
    this.broadcastLobby();
  }

  private startGame(): void {
    if (!this.settings) throw new Error('startGame without settings');
    const level = LEVELS[0];
    if (!level) throw new Error('no levels bundled');
    this.currentWorld = createWorld(level, this.settings, this.clock.now() >>> 0);
    this.inputs = {};
    this.currentPhase = 'PLAYING';
    this.broadcastLobby();
    this.broadcast({ type: 'gameStart' });
  }

  private finishGame(): void {
    const world = this.currentWorld;
    if (!world) return;
    this.currentPhase = 'GAME_OVER';
    const scores: Partial<Record<Slot, number>> = {};
    for (const p of world.players) scores[p.slot] = p.score;
    this.broadcastLobby();
    this.broadcast({ type: 'gameOver', scores, victory: world.status === 'levelComplete' });
  }

  private reset(reason: 'host_left'): void {
    for (const seat of this.seats) {
      if (seat.client && seat.slot !== 'P1') {
        this.transport.send(seat.client, { type: 'sessionReset', reason });
      }
    }
    this.seats = [];
    this.settings = null;
    this.currentWorld = null;
    this.inputs = {};
    this.currentPhase = 'EMPTY';
  }

  private release(seat: Seat): void {
    this.seats = this.seats.filter((s) => s !== seat);
    if (seat.client) this.transport.send(seat.client, { type: 'sessionReset', reason: 'released' });
  }

  // ---- Helpers -----------------------------------------------------------------

  private seat(client: ClientId, slot: Slot, message: JoinMessage): void {
    const wantsPhoto = message.skin === 'photo';
    const skin: Skin = wantsPhoto && this.photos.has(message.name) ? 'photo' : 'classic';
    this.seats.push({ slot, name: message.name, secret: message.secret, skin, client });
    if (wantsPhoto && skin === 'classic')
      this.notices.set(client, `No photo found for ${message.name}; using the classic tank.`);
  }

  private seatOf(client: ClientId): Seat | undefined {
    return this.seats.find((s) => s.client === client);
  }

  private nameTaken(name: string): boolean {
    const wanted = name.toLowerCase();
    return this.seats.some((s) => s.name.toLowerCase() === wanted);
  }

  private reject(client: ClientId, reason: RejectReason): void {
    this.transport.send(client, { type: 'rejected', reason });
  }

  private broadcast(message: Parameters<Transport['send']>[1]): void {
    for (const seat of this.seats) if (seat.client) this.transport.send(seat.client, message);
  }

  /** Sends each connected player (or just `only`) its personal view of the lobby. */
  private broadcastLobby(only?: ClientId): void {
    const players: LobbyPlayer[] = this.seats
      .map((s) => ({ slot: s.slot, name: s.name, connected: s.client !== null, skin: s.skin }))
      .sort((a, b) => a.slot.localeCompare(b.slot));
    for (const seat of this.seats) {
      if (!seat.client || (only !== undefined && seat.client !== only)) continue;
      const notice = this.notices.get(seat.client);
      this.notices.delete(seat.client);
      this.transport.send(seat.client, {
        type: 'lobbyState',
        phase: this.currentPhase,
        you: seat.slot,
        settings: this.settings,
        players,
        ...(notice ? { notice } : {}),
      });
    }
  }
}
