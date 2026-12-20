export const debugState: IroncladDebugState = {
  connection: 'connecting',
  release: __RELEASE__,
};

export function exposeDebugState(): void {
  window.__ironclad = debugState;
}
