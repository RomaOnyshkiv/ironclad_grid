import { CELL, TANK_SIZE, WORLD_SIZE } from '../constants.ts';
import type { Direction } from '../types.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const DELTAS: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

export function isVertical(dir: Direction): boolean {
  return dir === 'up' || dir === 'down';
}

export function tankRect(t: { x: number; y: number }): Rect {
  return { x: t.x, y: t.y, w: TANK_SIZE, h: TANK_SIZE };
}

/** Half-open rectangles: touching edges do not overlap. */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function insideWorld(r: Rect): boolean {
  return r.x >= 0 && r.y >= 0 && r.x + r.w <= WORLD_SIZE && r.y + r.h <= WORLD_SIZE;
}

/** Cells (cx, cy) covered by a rectangle. */
export function coveredCells(r: Rect): [number, number][] {
  const cells: [number, number][] = [];
  const x0 = Math.floor(r.x / CELL);
  const x1 = Math.floor((r.x + r.w - 1) / CELL);
  const y0 = Math.floor(r.y / CELL);
  const y1 = Math.floor((r.y + r.h - 1) / CELL);
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) cells.push([cx, cy]);
  }
  return cells;
}

export function snapToCell(v: number): number {
  return Math.round(v / CELL) * CELL;
}
