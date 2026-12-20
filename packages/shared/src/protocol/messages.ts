import type { Direction, GameSettings, Lives, Mode, Skin, Slot } from '../types.ts';

// ---- Client → server -------------------------------------------------------

export interface JoinMessage {
  type: 'join';
  name: string;
  secret: string;
  skin: Skin;
}

export interface ConfigureMessage {
  type: 'configure';
  mode: Mode;
  lives: Lives;
}

export interface InputMessage {
  type: 'input';
  seq: number;
  dir: Direction | null;
  fire: boolean;
}

export interface PlayAgainMessage {
  type: 'playAgain';
}

export type ClientMessage = JoinMessage | ConfigureMessage | InputMessage | PlayAgainMessage;

// ---- Server → client -------------------------------------------------------

export type SessionPhase = 'EMPTY' | 'LOBBY' | 'WAITING_FOR_P2' | 'PLAYING' | 'GAME_OVER';

export interface LobbyPlayer {
  slot: Slot;
  name: string;
  connected: boolean;
  skin: Skin;
}

export interface HelloMessage {
  type: 'hello';
  title: string;
  release: string;
}

export interface LobbyStateMessage {
  type: 'lobbyState';
  phase: SessionPhase;
  you: Slot;
  settings: GameSettings | null;
  players: LobbyPlayer[];
  /** Human-readable note for this client, e.g. why a photo skin fell back to classic. */
  notice?: string;
}

export type RejectReason = 'full' | 'in_progress' | 'bad_credentials' | 'name_taken' | 'invalid';

export interface RejectedMessage {
  type: 'rejected';
  reason: RejectReason;
}

export interface GameStartMessage {
  type: 'gameStart';
}

export interface GameOverMessage {
  type: 'gameOver';
  scores: Partial<Record<Slot, number>>;
  victory: boolean;
}

/** The session was reset (e.g. the host left the lobby); the client returns to Join. */
export interface SessionResetMessage {
  type: 'sessionReset';
  reason: 'host_left' | 'released';
}

export type ServerMessage =
  | HelloMessage
  | LobbyStateMessage
  | RejectedMessage
  | GameStartMessage
  | GameOverMessage
  | SessionResetMessage;
