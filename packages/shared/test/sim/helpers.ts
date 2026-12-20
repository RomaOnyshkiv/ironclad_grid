import { BASE_CELL, CELL, GRID_CELLS } from '../../src/constants.ts';
import { Tile, type Level } from '../../src/levels/loader.ts';
import { createWorld } from '../../src/sim/world.ts';
import { spawnEnemyTank } from '../../src/sim/enemies.ts';
import type { Bullet, PlayerInputs, Tank, WorldState } from '../../src/sim/types.ts';
import { step } from '../../src/sim/step.ts';
import type { Direction, EnemyType, GameSettings } from '../../src/types.ts';

/** An empty arena with only the base, for focused rule tests. */
export function blankLevel(waves: EnemyType[] = Array(20).fill('trooper')): Level {
  const tiles: Tile[] = Array(GRID_CELLS * GRID_CELLS).fill(Tile.EMPTY);
  for (const [dx, dy] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    tiles[(BASE_CELL.y + dy) * GRID_CELLS + BASE_CELL.x + dx] = Tile.BASE;
  }
  return { name: 'Blank', tiles, waves };
}

export function setTile(state: WorldState, cx: number, cy: number, tile: Tile): void {
  state.tiles[cy * GRID_CELLS + cx] = tile;
}

export function getTile(state: WorldState, cx: number, cy: number): Tile | undefined {
  return state.tiles[cy * GRID_CELLS + cx];
}

/**
 * A blank-arena world. Enemy spawning is dormant by default (the reserve exists, so the
 * stage isn't "complete", but nothing spawns) so rule tests stay focused; pass
 * `{ enemies: true }` for normal spawning.
 */
export function world(
  settings: Partial<GameSettings> = {},
  seed = 1,
  opts: { enemies?: boolean } = {},
): WorldState {
  const state = createWorld(blankLevel(), { mode: 1, lives: 3, ...settings }, seed);
  if (!opts.enemies) state.spawnCooldown = Number.MAX_SAFE_INTEGER;
  return state;
}

/** Places a player's tank at a position given in cells (top-left). */
export function placePlayer(state: WorldState, slot: 'P1' | 'P2', cx: number, cy: number) {
  const tank = state.players.find((p) => p.slot === slot)?.tank;
  if (!tank) throw new Error(`no tank for ${slot}`);
  tank.x = cx * CELL;
  tank.y = cy * CELL;
  return tank;
}

export function run(state: WorldState, ticks: number, inputs: PlayerInputs = {}): WorldState {
  let s = state;
  for (let i = 0; i < ticks; i++) s = step(s, inputs).state;
  return s;
}

export function p1(state: WorldState) {
  const tank = state.players.find((p) => p.slot === 'P1')?.tank;
  if (!tank) throw new Error('P1 has no tank');
  return tank;
}

export function addBullet(
  state: WorldState,
  b: { side: 'player' | 'enemy'; x: number; y: number; dir: Direction; speed: number },
): Bullet {
  const bullet: Bullet = { id: state.nextId++, ownerId: -1, slot: null, ...b };
  state.bullets.push(bullet);
  return bullet;
}

export const fire = (dir: Direction | null = null) => ({ P1: { dir, fire: true } });

export function addEnemy(
  state: WorldState,
  type: EnemyType,
  cx: number,
  cy: number,
  dir: Direction = 'down',
): Tank {
  const tank = spawnEnemyTank(state, type, cx * CELL, cy * CELL, dir);
  tank.aiTurnTicks = 1_000_000; // hold course unless blocked
  state.enemies.push(tank);
  return tank;
}

/** Stops further enemy spawns so tests control exactly which enemies exist. */
export function noMoreSpawns(state: WorldState): WorldState {
  state.waveQueue = [];
  state.pendingSpawns = [];
  return state;
}

/** Surrounds the base with steel so long-running tests aren't ended by a stray enemy shot. */
export function fortifyBase(state: WorldState): WorldState {
  for (let cx = 10; cx <= 15; cx++) setTile(state, cx, 22, Tile.STEEL);
  for (let cy = 22; cy <= 25; cy++) {
    setTile(state, 10, cy, Tile.STEEL);
    setTile(state, 15, cy, Tile.STEEL);
  }
  return state;
}
