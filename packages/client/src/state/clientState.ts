import type {
  GameOverMessage,
  GameSettings,
  LobbyStateMessage,
  RejectReason,
  ServerMessage,
  Slot,
} from '@ironclad/shared';

/** Everything the menus need, derived only from server messages and socket status. */
export interface ClientState {
  connection: 'connecting' | 'open' | 'closed';
  lobby: LobbyStateMessage | null;
  gameOver: GameOverMessage | null;
  /** Set by rejections/resets; shown on the join form. */
  error: string | null;
  inGame: boolean;
}

export type SocketEvent = { type: 'socketOpen' } | { type: 'socketClosed' };

export type Screen =
  | { kind: 'connecting' }
  | { kind: 'disconnected' }
  | { kind: 'join'; error: string | null }
  | { kind: 'hostSetup'; notice: string | null }
  | { kind: 'waitingForP2'; settings: GameSettings | null }
  | { kind: 'guestLobby'; hostName: string; settings: GameSettings | null }
  | { kind: 'playing' }
  | {
      kind: 'gameOver';
      results: { slot: Slot; name: string; score: number }[];
      victory: boolean;
      you: Slot;
    };

export function initialState(): ClientState {
  return { connection: 'connecting', lobby: null, gameOver: null, error: null, inGame: false };
}

export function reduce(state: ClientState, event: ServerMessage | SocketEvent): ClientState {
  switch (event.type) {
    case 'socketOpen':
      return { ...state, connection: 'open' };
    case 'socketClosed':
      return { ...state, connection: 'closed' };
    case 'lobbyState':
      return {
        ...state,
        lobby: event,
        error: null,
        inGame: event.phase === 'PLAYING',
        gameOver: event.phase === 'GAME_OVER' ? state.gameOver : null,
      };
    case 'gameStart':
      return { ...state, inGame: true, gameOver: null };
    case 'gameOver':
      return { ...state, inGame: false, gameOver: event };
    case 'rejected':
      return { ...state, lobby: null, inGame: false, error: rejectionText(event.reason) };
    case 'sessionReset':
      return {
        ...initialState(),
        connection: state.connection,
        error:
          event.reason === 'host_left'
            ? 'The host left, so the game was reset. Join again to host a new one.'
            : 'The host started a 1-player game. Join again once it is over.',
      };
    case 'hello':
    case 'snapshot':
      return state;
    default: {
      const exhaustive: never = event;
      return exhaustive;
    }
  }
}

export function screenOf(state: ClientState): Screen {
  if (state.connection === 'connecting') return { kind: 'connecting' };
  if (state.connection === 'closed') return { kind: 'disconnected' };
  const lobby = state.lobby;
  if (!lobby) return { kind: 'join', error: state.error };
  if (state.inGame) return { kind: 'playing' };

  switch (lobby.phase) {
    case 'GAME_OVER': {
      const scores = state.gameOver?.scores ?? {};
      const names = new Map(lobby.players.map((p) => [p.slot, p.name]));
      const results = (Object.entries(scores) as [Slot, number][]).map(([slot, score]) => ({
        slot,
        name: names.get(slot) ?? slot,
        score,
      }));
      return {
        kind: 'gameOver',
        results,
        victory: state.gameOver?.victory ?? false,
        you: lobby.you,
      };
    }
    case 'WAITING_FOR_P2':
      return { kind: 'waitingForP2', settings: lobby.settings };
    case 'LOBBY':
      if (lobby.you === 'P1') return { kind: 'hostSetup', notice: lobby.notice ?? null };
      return {
        kind: 'guestLobby',
        hostName: lobby.players.find((p) => p.slot === 'P1')?.name ?? 'the host',
        settings: lobby.settings,
      };
    case 'PLAYING':
      return { kind: 'playing' };
    case 'EMPTY':
      return { kind: 'join', error: state.error };
  }
}

const REJECTIONS: Record<RejectReason, string> = {
  full: 'The host is still setting up the game. Try again in a moment.',
  in_progress: 'A game is in progress. Only its players can rejoin.',
  bad_credentials: "That name is in this game, but the secret doesn't match.",
  name_taken: 'That name is already in use in this game.',
  invalid:
    "That isn't allowed right now. Check your name (1–16 letters, digits, space, _ or -) and secret (4–32 characters).",
};

export function rejectionText(reason: RejectReason): string {
  return REJECTIONS[reason];
}
