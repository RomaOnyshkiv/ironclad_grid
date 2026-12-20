import { Tile } from '../levels/loader.ts';

/** Gameplay tuning. Speeds are in world units per tick (CELL = 32 units, 30 ticks/s). */
export const PLAYER_SPEED = 6;

/** Players are invulnerable for this long after (re)spawning. */
export const SPAWN_SHIELD_TICKS = 90;
/** Delay between losing a tank and respawning, when lives remain. */
export const RESPAWN_DELAY_TICKS = 45;

/** Tiles that stop tanks. Bushes and empty cells don't. */
export const TANK_BLOCKING_TILES: ReadonlySet<Tile> = new Set([
  Tile.BRICK,
  Tile.STEEL,
  Tile.WATER,
  Tile.BASE,
]);

/** Bullets are BULLET_SIZE × BULLET_SIZE squares. */
export const BULLET_SIZE = 8;
export const PLAYER_BULLET_SPEED = 16;
export const ENEMY_BULLET_SPEED = 12;
export const FAST_BULLET_SPEED = 20;
/** Bullets advance in this many sub-steps per tick so they never skip a wall or each other. */
export const BULLET_SUBSTEPS = 4;

/** Tiles that stop bullets. Water and bushes don't. */
export const BULLET_BLOCKING_TILES: ReadonlySet<Tile> = new Set([
  Tile.BRICK,
  Tile.STEEL,
  Tile.BASE,
]);
