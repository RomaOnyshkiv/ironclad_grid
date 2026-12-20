import { Tile } from '../levels/loader.ts';

/** Gameplay tuning. Speeds are in world units per tick (CELL = 32 units, 30 ticks/s). */
export const PLAYER_SPEED = 6;

/** Tiles that stop tanks. Bushes and empty cells don't. */
export const TANK_BLOCKING_TILES: ReadonlySet<Tile> = new Set([
  Tile.BRICK,
  Tile.STEEL,
  Tile.WATER,
  Tile.BASE,
]);
