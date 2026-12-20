declare const __RELEASE__: string;

interface IroncladDebugState {
  connection: 'connecting' | 'connected' | 'closed';
  release: string;
  /** Current screen kind (join, hostSetup, waitingForP2, playing, …). */
  screen: string;
  /** Last session phase seen from the server, if any. */
  phase: string | null;
  you: string | null;
}

interface Window {
  /** Read-only debug state used by E2E tests. Contains no secrets. */
  __ironclad?: IroncladDebugState;
}
