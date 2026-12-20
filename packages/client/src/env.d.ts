declare const __RELEASE__: string;

interface IroncladDebugState {
  connection: 'connecting' | 'connected' | 'closed';
  release: string;
  /** Current screen kind (join, hostSetup, waitingForP2, playing, …). */
  screen: string;
  /** Last session phase seen from the server, if any. */
  phase: string | null;
  you: string | null;
  /** Rendered world (for E2E assertions); null when no game is shown. */
  tick: number | null;
  tiles: number[] | null;
  hud: {
    stage: number;
    enemyReserve: number;
    players: { slot: string; lives: number | null; present: boolean }[];
  } | null;
  /** Player slots currently drawn with their photo skin. */
  photoTanks: string[];
  playerTanks: { slot: string; x: number; y: number; dir: string }[];
}

interface Window {
  /** Read-only debug state used by E2E tests. Contains no secrets. */
  __ironclad?: IroncladDebugState;
}
