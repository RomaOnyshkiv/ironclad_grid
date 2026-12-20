import { Tile } from '../levels/loader.ts';
import type { EnemyType } from '../types.ts';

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

// ---- Enemies -------------------------------------------------------------------

export interface EnemyStats {
  speed: number;
  bulletSpeed: number;
  hp: number;
  score: number;
}

export const ENEMY_STATS: Record<EnemyType, EnemyStats> = {
  scout: { speed: 8, bulletSpeed: ENEMY_BULLET_SPEED, hp: 1, score: 200 },
  trooper: { speed: 4, bulletSpeed: ENEMY_BULLET_SPEED, hp: 1, score: 100 },
  gunner: { speed: 4, bulletSpeed: FAST_BULLET_SPEED, hp: 1, score: 300 },
  juggernaut: { speed: 3, bulletSpeed: ENEMY_BULLET_SPEED, hp: 4, score: 400 },
};

/** Enemies on the field plus those materialising. */
export const MAX_ACTIVE_ENEMIES = 4;
/** Ticks between successive enemy spawns. */
export const ENEMY_SPAWN_INTERVAL_TICKS = 90;
/** Ticks a spawn "sparkle" shows before the enemy appears. */
export const SPAWN_SPARKLE_TICKS = 30;
/** First enemy spawn point (index into ENEMY_SPAWN_CELLS): center. */
export const FIRST_SPAWN_INDEX = 1;

/** AI: ticks between voluntary direction changes. */
export const AI_TURN_MIN_TICKS = 30;
export const AI_TURN_MAX_TICKS = 120;
/** AI: chance per tick to fire (when no bullet is in flight), normally and when blocked. */
export const AI_FIRE_CHANCE = 1 / 25;
export const AI_FIRE_CHANCE_BLOCKED = 1 / 4;
/** AI: chance that a new heading is chosen toward the base instead of at random. */
export const AI_BASE_BIAS = 0.4;
