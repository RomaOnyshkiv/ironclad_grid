import { CELL, GRID_CELLS, TANK_SIZE } from '../constants.ts';
import { Tile, tileAt } from '../levels/loader.ts';
import {
  coveredCells,
  DELTAS,
  insideWorld,
  isVertical,
  overlaps,
  tankRect,
  type Rect,
} from './geometry.ts';
import { hitEnemyTank } from './enemies.ts';
import { hitPlayerTank } from './lives.ts';
import { allTanks } from './movement.ts';
import { BULLET_BLOCKING_TILES, BULLET_SIZE, BULLET_SUBSTEPS } from './rules.ts';
import type { Bullet, SimEvent, Tank, WorldState } from './types.ts';

export function hasBulletInFlight(state: WorldState, tank: Tank): boolean {
  return state.bullets.some((b) => b.ownerId === tank.id);
}

/** Spawns a bullet at the tank's barrel if it has none in flight. */
export function tryFire(state: WorldState, tank: Tank, speed: number, events: SimEvent[]): void {
  if (hasBulletInFlight(state, tank)) return;
  const center = TANK_SIZE / 2 - BULLET_SIZE / 2;
  const far = TANK_SIZE - BULLET_SIZE;
  const offset = {
    up: { x: center, y: 0 },
    down: { x: center, y: far },
    left: { x: 0, y: center },
    right: { x: far, y: center },
  }[tank.dir];
  state.bullets.push({
    id: state.nextId++,
    ownerId: tank.id,
    side: tank.side,
    slot: tank.slot,
    x: tank.x + offset.x,
    y: tank.y + offset.y,
    dir: tank.dir,
    speed,
  });
  events.push({ type: 'fired', side: tank.side });
}

/** Moves all bullets for one tick in sub-steps, resolving every collision along the way. */
export function advanceBullets(state: WorldState, events: SimEvent[]): void {
  for (let sub = 0; sub < BULLET_SUBSTEPS; sub++) {
    for (const bullet of [...state.bullets]) {
      if (!state.bullets.includes(bullet)) continue; // removed earlier in this sub-step
      const dist = substepDistance(bullet.speed, sub);
      const { dx, dy } = DELTAS[bullet.dir];
      bullet.x += dx * dist;
      bullet.y += dy * dist;
      if (hitEdge(state, bullet, events) || hitTiles(state, bullet, events)) continue;
      hitTank(state, bullet, events);
    }
    cancelOpposingBullets(state);
  }
}

/** Integer distance for this sub-step; the sub-steps sum exactly to `speed`. */
function substepDistance(speed: number, sub: number): number {
  return (
    Math.floor((speed * (sub + 1)) / BULLET_SUBSTEPS) - Math.floor((speed * sub) / BULLET_SUBSTEPS)
  );
}

function bulletRect(b: Bullet): Rect {
  return { x: b.x, y: b.y, w: BULLET_SIZE, h: BULLET_SIZE };
}

function removeBullet(state: WorldState, bullet: Bullet): void {
  state.bullets = state.bullets.filter((b) => b !== bullet);
}

function hitEdge(state: WorldState, bullet: Bullet, events: SimEvent[]): boolean {
  if (insideWorld(bulletRect(bullet))) return false;
  removeBullet(state, bullet);
  events.push({ type: 'bulletBlocked', x: bullet.x, y: bullet.y });
  return true;
}

function hitTiles(state: WorldState, bullet: Bullet, events: SimEvent[]): boolean {
  const touched = coveredCells(bulletRect(bullet));
  if (!touched.some(([cx, cy]) => BULLET_BLOCKING_TILES.has(tileAt(state.tiles, cx, cy)))) {
    return false;
  }
  removeBullet(state, bullet);

  let brick = false;
  let base = false;
  for (const [cx, cy] of impactCells(bullet)) {
    const tile = tileAt(state.tiles, cx, cy);
    if (tile === Tile.BRICK) {
      state.tiles[cy * GRID_CELLS + cx] = Tile.EMPTY;
      brick = true;
    } else if (tile === Tile.BASE) {
      base = true;
    }
  }

  if (base && !state.baseDestroyed) {
    state.baseDestroyed = true;
    state.status = 'gameOver';
    events.push({ type: 'baseDestroyed' }, { type: 'gameOver' });
  } else if (brick) {
    events.push({ type: 'brickHit', x: bullet.x, y: bullet.y });
  } else {
    events.push({ type: 'bulletBlocked', x: bullet.x, y: bullet.y });
  }
  return true;
}

/**
 * The strip of cells a hit affects: the row (or column) at the bullet's leading edge,
 * one tank-width wide and centered on the bullet. This chips "half a block" per hit.
 */
function impactCells(bullet: Bullet): [number, number][] {
  const r = bulletRect(bullet);
  const half = TANK_SIZE / 2;
  if (isVertical(bullet.dir)) {
    const cy = Math.floor((bullet.dir === 'up' ? r.y : r.y + r.h - 1) / CELL);
    const center = r.x + r.w / 2;
    return range(Math.floor((center - half) / CELL), Math.floor((center + half - 1) / CELL)).map(
      (cx) => [cx, cy],
    );
  }
  const cx = Math.floor((bullet.dir === 'left' ? r.x : r.x + r.w - 1) / CELL);
  const center = r.y + r.h / 2;
  return range(Math.floor((center - half) / CELL), Math.floor((center + half - 1) / CELL)).map(
    (cy) => [cx, cy],
  );
}

function hitTank(state: WorldState, bullet: Bullet, events: SimEvent[]): boolean {
  const rect = bulletRect(bullet);
  for (const tank of allTanks(state)) {
    if (tank.id === bullet.ownerId || !overlaps(rect, tankRect(tank))) continue;
    if (bullet.side === 'enemy' && tank.side === 'enemy') continue; // enemy fire passes through allies
    removeBullet(state, bullet);
    if (bullet.side === 'enemy' && tank.side === 'player') hitPlayerTank(state, tank, events);
    if (bullet.side === 'player' && tank.side === 'enemy')
      hitEnemyTank(state, tank, bullet, events);
    // Player bullets hitting a partner are absorbed without effect (no friendly fire).
    return true;
  }
  return false;
}

/** Player and enemy bullets that touch destroy each other. */
function cancelOpposingBullets(state: WorldState): void {
  const doomed = new Set<Bullet>();
  for (const a of state.bullets) {
    if (a.side !== 'player') continue;
    for (const b of state.bullets) {
      if (b.side === 'enemy' && overlaps(bulletRect(a), bulletRect(b))) {
        doomed.add(a);
        doomed.add(b);
      }
    }
  }
  if (doomed.size > 0) state.bullets = state.bullets.filter((b) => !doomed.has(b));
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let i = from; i <= to; i++) out.push(i);
  return out;
}
