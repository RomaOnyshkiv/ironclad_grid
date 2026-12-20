import { tileAt } from '../levels/loader.ts';
import type { Direction } from '../types.ts';
import {
  coveredCells,
  DELTAS,
  insideWorld,
  isVertical,
  overlaps,
  snapToCell,
  tankRect,
} from './geometry.ts';
import { TANK_BLOCKING_TILES } from './rules.ts';
import type { Tank, WorldState } from './types.ts';

export function allTanks(state: WorldState): Tank[] {
  const tanks: Tank[] = [];
  for (const p of state.players) if (p.tank) tanks.push(p.tank);
  tanks.push(...state.enemies);
  return tanks;
}

/** True if `tank` may occupy (x, y): inside the arena, off blocking tiles and other tanks. */
export function canOccupy(state: WorldState, tank: Tank, x: number, y: number): boolean {
  const next = tankRect({ x, y });
  if (!insideWorld(next)) return false;
  for (const [cx, cy] of coveredCells(next)) {
    if (TANK_BLOCKING_TILES.has(tileAt(state.tiles, cx, cy))) return false;
  }
  const current = tankRect(tank);
  for (const other of allTanks(state)) {
    if (other.id === tank.id) continue;
    const otherRect = tankRect(other);
    // Tanks that already overlap (e.g. at a spawn point) may move apart.
    if (overlaps(next, otherRect) && !overlaps(current, otherRect)) return false;
  }
  return true;
}

/**
 * Turns and moves a tank up to `speed` units. Turning 90° first snaps the tank onto the
 * nearest cell lane if that spot is free. Returns the distance actually travelled.
 */
export function moveTank(state: WorldState, tank: Tank, dir: Direction, speed: number): number {
  if (isVertical(dir) !== isVertical(tank.dir)) {
    const snapped = isVertical(dir)
      ? { x: snapToCell(tank.x), y: tank.y }
      : { x: tank.x, y: snapToCell(tank.y) };
    if (canOccupy(state, tank, snapped.x, snapped.y)) {
      tank.x = snapped.x;
      tank.y = snapped.y;
    }
  }
  tank.dir = dir;

  const { dx, dy } = DELTAS[dir];
  let moved = 0;
  while (moved < speed && canOccupy(state, tank, tank.x + dx, tank.y + dy)) {
    tank.x += dx;
    tank.y += dy;
    moved++;
  }
  tank.moving = true;
  return moved;
}
