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
}

export interface PlayerState {
  slot: Slot;
  /** Remaining lives including the current tank; null means unlimited. */
  lives: number | null;
  score: number;
  tank: Tank | null;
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
  status: WorldStatus;
}

export interface PlayerInput {
  dir: Direction | null;
  fire: boolean;
}

export type PlayerInputs = Partial<Record<Slot, PlayerInput>>;

export type SimEvent = { type: 'placeholder' };

export interface StepResult {
  state: WorldState;
  events: SimEvent[];
}
