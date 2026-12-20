import type { Tile } from '../levels/loader.ts';
import type { Direction, EnemyType, Slot } from '../types.ts';

export interface Tank {
  id: number;
  side: 'player' | 'enemy';
  /** Owning player for player tanks, null for enemies. */
  slot: Slot | null;
  /** Enemy role, null for player tanks. */
  enemyType: EnemyType | null;
  /** Top-left corner, world units. */
  x: number;
  y: number;
  dir: Direction;
  moving: boolean;
  /** Ticks of invulnerability left (players after spawning). */
  shieldTicks: number;
  /** Hits left before destruction (juggernauts have 4; everyone else 1). */
  hp: number;
  /** Enemy AI: ticks until the next voluntary turn. Unused for players. */
  aiTurnTicks: number;
}

export interface Bullet {
  id: number;
  /** Tank that fired it; -1 if none (tests). */
  ownerId: number;
  side: 'player' | 'enemy';
  slot: Slot | null;
  /** Top-left corner, world units. */
  x: number;
  y: number;
  dir: Direction;
  /** World units per tick. */
  speed: number;
}

export interface PlayerState {
  slot: Slot;
  /** Remaining lives including the current tank; null means unlimited. */
  lives: number | null;
  score: number;
  tank: Tank | null;
  /** Ticks until the next tank appears; counts only while present. */
  respawnTicks: number;
  /** False while the player is disconnected: no tank, no respawn, but not "out". */
  present: boolean;
  /** Enemies destroyed this stage, by type (for the stage tally). */
  kills: Record<EnemyType, number>;
}

export interface PendingSpawn {
  type: EnemyType;
  /** Index into ENEMY_SPAWN_CELLS. */
  spawnIndex: number;
  ticksLeft: number;
}

export type WorldStatus = 'playing' | 'levelComplete' | 'gameOver';

export interface WorldState {
  tick: number;
  /** PRNG state (mulberry32). Advanced only by the simulation. */
  rng: number;
  nextId: number;
  levelName: string;
  tiles: Tile[];
  players: PlayerState[];
  enemies: Tank[];
  bullets: Bullet[];
  /** Enemies not yet spawned, in order. */
  waveQueue: EnemyType[];
  pendingSpawns: PendingSpawn[];
  nextSpawnIndex: number;
  spawnCooldown: number;
  baseDestroyed: boolean;
  status: WorldStatus;
}

export interface PlayerInput {
  dir: Direction | null;
  fire: boolean;
}

export type PlayerInputs = Partial<Record<Slot, PlayerInput>>;

export type SimEvent =
  | { type: 'fired'; side: 'player' | 'enemy' }
  | { type: 'brickHit'; x: number; y: number }
  | { type: 'bulletBlocked'; x: number; y: number }
  | { type: 'playerDestroyed'; slot: Slot; x: number; y: number }
  | { type: 'playerSpawned'; slot: Slot }
  | { type: 'enemySpawning'; x: number; y: number }
  | { type: 'enemySpawned'; enemyType: EnemyType }
  | { type: 'armorHit'; x: number; y: number }
  | { type: 'enemyDestroyed'; enemyType: EnemyType; slot: Slot | null; x: number; y: number }
  | { type: 'levelComplete' }
  | { type: 'baseDestroyed' }
  | { type: 'gameOver' };

export interface StepResult {
  state: WorldState;
  events: SimEvent[];
}
