export const debugState: IroncladDebugState = {
  connection: 'connecting',
  release: __RELEASE__,
  screen: 'connecting',
  phase: null,
  you: null,
};

export function exposeDebugState(): void {
  window.__ironclad = debugState;
}
