import { createHash, timingSafeEqual } from 'node:crypto';
import {
  createWorld,
  nextStage,
  setPlayerPresent,
  LEVELS,
  step,
  type ClientMessage,
  type ConfigureMessage,
  type GameSettings,
  type JoinMessage,
  type Level,
  type LobbyPlayer,
  type PlayerInputs,
  type RejectReason,
  type SimEvent,
  type SessionPhase,
  type Skin,
  type Slot,
  type WorldState,
} from '@ironclad/shared';
import { noPhotos, type ClientId, type Clock, type PhotoLookup, type Transport } from './ports.ts';
import { buildSnapshot } from './snapshot.ts';

export interface SessionOptions {
  transport: Transport;
  clock: Clock;
  photos?: PhotoLookup;
  /** How long a fully-disconnected game waits for a rejoin before resetting. */
  rejoinTimeoutMs?: number;
  /** Stages in play order (defaults to the bundled levels). */
  levels?: readonly Level[];
  /** How long the stage-clear tally shows before the next stage loads. */
  stageClearMs?: number;
}

export const DEFAULT_STAGE_CLEAR_MS = 4000;

export const DEFAULT_REJOIN_TIMEOUT_MS = 180_000;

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
  private readonly rejoinTimeoutMs: number;
  private rejoinTimer: unknown = null;
  private readonly levels: readonly Level[];
  private readonly stageClearMs: number;
  private stageIndex = 0;
  private stageTimer: unknown = null;
  /** Set by dispose(): late socket events during shutdown must not start new timers. */
  private disposed = false;

  private currentPhase: SessionPhase = 'EMPTY';
  private seats: Seat[] = [];
  private settings: GameSettings | null = null;
  private currentWorld: WorldState | null = null;
  private inputs: PlayerInputs = {};
  /** Simulation events since the last snapshot. */
  private pendingEvents: SimEvent[] = [];
  /** One-shot messages for a client, attached to its next lobbyState. */
  private readonly notices = new Map<ClientId, string>();

  constructor(opts: SessionOptions) {
    this.transport = opts.transport;
    this.clock = opts.clock;
    this.photos = opts.photos ?? noPhotos;
    this.rejoinTimeoutMs = opts.rejoinTimeoutMs ?? DEFAULT_REJOIN_TIMEOUT_MS;
    this.levels = opts.levels ?? LEVELS;
    this.stageClearMs = opts.stageClearMs ?? DEFAULT_STAGE_CLEAR_MS;
    if (this.levels.length === 0) throw new Error('Session needs at least one level');
  }

  /** True while a game is running but every player is disconnected. */
  get paused(): boolean {
    return this.currentPhase === 'PLAYING' && this.seats.every((s) => s.client === null);
  }

  get phase(): SessionPhase {
    return this.currentPhase;
  }

  /** The running world (live object), or null outside a game. */
  get world(): WorldState | null {
    return this.currentWorld;
  }

  handleMessage(client: ClientId, message: ClientMessage): void {
    if (this.disposed) return;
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
    if (this.disposed) return;
    const seat = this.seatOf(client);
    if (!seat) return;

    if (this.currentPhase === 'PLAYING') {
      // Keep the seat (score, lives) for a rejoin; the partner plays on.
      seat.client = null;
      this.inputs[seat.slot] = { dir: null, fire: false };
      if (this.currentWorld) {
        this.currentWorld = setPlayerPresent(this.currentWorld, seat.slot, false);
      }
      if (this.paused) {
        this.rejoinTimer = this.clock.setTimeout(() => this.reset(), this.rejoinTimeoutMs);
      }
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

  /**
   * Shuts the session down: cancels pending timers (rejoin timeout, stage change) and
   * ignores any later events, e.g. socket closes that arrive while the server stops.
   */
  dispose(): void {
    this.disposed = true;
    if (this.rejoinTimer !== null) {
      this.clock.clearTimeout(this.rejoinTimer);
      this.rejoinTimer = null;
    }
    this.clearStageTimer();
  }

  /** Advances the world one tick (called by the game loop at TICK_HZ). */
  tick(): void {
    if (this.disposed || this.currentPhase !== 'PLAYING' || !this.currentWorld || this.paused) {
      return;
    }
    if (this.currentWorld.status === 'playing') {
      const result = step(this.currentWorld, this.inputs);
      this.currentWorld = result.state;
      this.pendingEvents.push(...result.events);
    }
    const status = this.currentWorld.status;
    if (status === 'levelComplete' && this.stageIndex + 1 < this.levels.length) {
      this.scheduleNextStage();
    } else if (status !== 'playing') {
      this.finishGame();
    }
  }

  /** Holds the cleared stage (the tally shows) for stageClearMs, then loads the next one. */
  private scheduleNextStage(): void {
    if (this.stageTimer !== null) return;
    this.stageTimer = this.clock.setTimeout(() => {
      this.stageTimer = null;
      const level = this.levels[this.stageIndex + 1];
      if (!this.currentWorld || !level || this.currentPhase !== 'PLAYING') return;
      this.stageIndex++;
      this.currentWorld = nextStage(this.currentWorld, level);
      this.inputs = {};
    }, this.stageClearMs);
  }

  /** Sends the current world to every connected player (called at the snapshot rate). */
  broadcastSnapshot(): void {
    if (this.currentPhase !== 'PLAYING' || !this.currentWorld) return;
    const snapshot = buildSnapshot(this.currentWorld, {
      stage: this.stageIndex + 1,
      paused: this.paused,
      events: this.pendingEvents,
    });
    this.pendingEvents = [];
    this.broadcast(snapshot);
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
        return this.rejoin(client, message);
      case 'GAME_OVER':
        return this.reject(client, 'in_progress');
    }
  }

  /** During a game, only a disconnected player can come back, with the same name + secret. */
  private rejoin(client: ClientId, message: JoinMessage): void {
    const wanted = message.name.toLowerCase();
    const seat = this.seats.find((s) => s.name.toLowerCase() === wanted);
    if (!seat) return this.reject(client, 'in_progress');
    if (seat.client !== null) return this.reject(client, 'name_taken');
    if (!secretsMatch(seat.secret, message.secret)) return this.reject(client, 'bad_credentials');

    if (this.rejoinTimer !== null) {
      this.clock.clearTimeout(this.rejoinTimer);
      this.rejoinTimer = null;
    }
    seat.client = client;
    seat.skin = this.resolveSkin(client, message);
    if (this.currentWorld) {
      this.currentWorld = setPlayerPresent(this.currentWorld, seat.slot, true);
    }
    this.broadcastLobby();
    this.transport.send(client, { type: 'gameStart' });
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
    this.stageIndex = 0;
    this.clearStageTimer();
    const level = this.levels[0];
    if (!level) throw new Error('no levels');
    this.currentWorld = createWorld(level, this.settings, this.clock.now() >>> 0);
    this.inputs = {};
    this.pendingEvents = [];
    this.currentPhase = 'PLAYING';
    this.broadcastLobby();
    this.broadcast({ type: 'gameStart' });
  }

  private finishGame(): void {
    const world = this.currentWorld;
    if (!world) return;
    this.broadcastSnapshot();
    this.currentPhase = 'GAME_OVER';
    const scores: Partial<Record<Slot, number>> = {};
    for (const p of world.players) scores[p.slot] = p.score;

    // Seats are only reserved during play: absent players leave now. If the host is the
    // one gone, the remaining player takes over as host.
    this.seats = this.seats.filter((s) => s.client !== null);
    const remaining = this.seats[0];
    if (remaining && !this.seats.some((s) => s.slot === 'P1')) remaining.slot = 'P1';

    this.broadcastLobby();
    this.broadcast({ type: 'gameOver', scores, victory: world.status === 'levelComplete' });
  }

  /** Back to EMPTY. Connected non-host players are told why (if a reason is given). */
  private reset(reason?: 'host_left'): void {
    if (this.rejoinTimer !== null) {
      this.clock.clearTimeout(this.rejoinTimer);
      this.rejoinTimer = null;
    }
    this.clearStageTimer();
    for (const seat of this.seats) {
      if (reason && seat.client && seat.slot !== 'P1') {
        this.transport.send(seat.client, { type: 'sessionReset', reason });
      }
    }
    this.seats = [];
    this.settings = null;
    this.currentWorld = null;
    this.inputs = {};
    this.currentPhase = 'EMPTY';
  }

  private clearStageTimer(): void {
    if (this.stageTimer !== null) {
      this.clock.clearTimeout(this.stageTimer);
      this.stageTimer = null;
    }
  }

  private release(seat: Seat): void {
    this.seats = this.seats.filter((s) => s !== seat);
    if (seat.client) this.transport.send(seat.client, { type: 'sessionReset', reason: 'released' });
  }

  // ---- Helpers -----------------------------------------------------------------

  private seat(client: ClientId, slot: Slot, message: JoinMessage): void {
    const skin = this.resolveSkin(client, message);
    this.seats.push({ slot, name: message.name, secret: message.secret, skin, client });
  }

  /** Photo skin only if a photo exists; otherwise classic, with a notice explaining why. */
  private resolveSkin(client: ClientId, message: JoinMessage): Skin {
    if (message.skin !== 'photo') return 'classic';
    if (this.photos.has(message.name)) return 'photo';
    this.notices.set(client, `No photo found for ${message.name}; using the classic tank.`);
    return 'classic';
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

/** Constant-time comparison (hashing first makes the lengths equal). */
function secretsMatch(expected: string, given: string): boolean {
  const a = createHash('sha256').update(expected).digest();
  const b = createHash('sha256').update(given).digest();
  return timingSafeEqual(a, b);
}
