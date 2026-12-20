import { BASE_CELL, CELL, GRID_CELLS } from '../../src/constants.ts';
import { Tile, type Level } from '../../src/levels/loader.ts';
import { createWorld } from '../../src/sim/world.ts';
import type { Bullet, PlayerInputs, WorldState } from '../../src/sim/types.ts';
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

export function world(settings: Partial<GameSettings> = {}, seed = 1): WorldState {
  return createWorld(blankLevel(), { mode: 1, lives: 3, ...settings }, seed);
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
