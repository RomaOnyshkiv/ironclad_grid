export const debugState: IroncladDebugState = {
  connection: 'connecting',
  release: __RELEASE__,
  screen: 'connecting',
  phase: null,
  you: null,
  tick: null,
  tiles: null,
  hud: null,
  playerTanks: [],
  photoTanks: [],
};

export function exposeDebugState(): void {
  window.__ironclad = debugState;
}
