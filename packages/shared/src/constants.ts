export const GAME_TITLE = 'Ironclad Grid';

// ---- World geometry ---------------------------------------------------------
// The arena is 13×13 blocks; each block is 2×2 cells, so 26×26 cells.
// Positions are integers in world units. A cell is 32 units, a tank is 2×2 cells.

export const GRID_CELLS = 26;
export const CELL = 32;
export const WORLD_SIZE = GRID_CELLS * CELL;
export const TANK_SIZE = 2 * CELL;

// ---- Time ---------------------------------------------------------------------

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;

// ---- Fixed layout conventions (in cells, top-left of a 2×2 area) ---------------

export interface CellPos {
  x: number;
  y: number;
}

export const ENEMY_SPAWN_CELLS: readonly CellPos[] = [
  { x: 0, y: 0 },
  { x: 12, y: 0 },
  { x: 24, y: 0 },
];
export const PLAYER_SPAWN_CELLS = {
  P1: { x: 8, y: 24 },
  P2: { x: 16, y: 24 },
} as const satisfies Record<string, CellPos>;
export const BASE_CELL: CellPos = { x: 12, y: 24 };

export const ENEMIES_PER_STAGE = 20;
