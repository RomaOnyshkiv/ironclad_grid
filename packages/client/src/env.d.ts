declare const __RELEASE__: string;

interface IroncladDebugState {
  connection: 'connecting' | 'connected' | 'closed';
  release: string;
}

interface Window {
  /** Read-only debug state used by E2E tests. Contains no secrets. */
  __ironclad?: IroncladDebugState;
}
