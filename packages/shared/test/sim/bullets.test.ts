import { describe, expect, it } from 'vitest';
import { BASE_CELL, CELL, TANK_SIZE } from '../../src/constants.ts';
import { Tile } from '../../src/levels/loader.ts';
import {
  BULLET_SIZE,
  ENEMY_BULLET_SPEED,
  FAST_BULLET_SPEED,
  PLAYER_BULLET_SPEED,
} from '../../src/sim/rules.ts';
import { step } from '../../src/sim/step.ts';
import type { SimEvent, WorldState } from '../../src/sim/types.ts';
import { addBullet, fire, getTile, p1, placePlayer, run, setTile, world } from './helpers.ts';

function runCollect(state: WorldState, ticks: number, inputs = {}) {
  let s = state;
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = step(s, inputs);
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

const types = (events: SimEvent[]) => events.map((e) => e.type);

describe('firing', () => {
  it('spawns a bullet at the barrel that moves in the facing direction', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    const { state, events } = runCollect(s, 1, fire());
    expect(state.bullets).toHaveLength(1);
    const b = state.bullets[0]!;
    expect(b).toMatchObject({ side: 'player', slot: 'P1', dir: 'up' });
    expect(b.x).toBe(10 * CELL + TANK_SIZE / 2 - BULLET_SIZE / 2);
    expect(b.y).toBe(10 * CELL - PLAYER_BULLET_SPEED);
    expect(events).toContainEqual({ type: 'fired', side: 'player' });
  });

  it.each([
    ['down', 0, 1],
    ['left', -1, 0],
    ['right', 1, 0],
  ] as const)('fires %s from the matching edge', (dir, sx, sy) => {
    const s = world();
    const tank = placePlayer(s, 'P1', 10, 10);
    tank.dir = dir;
    const b = runCollect(s, 1, { P1: { dir: null, fire: true } }).state.bullets[0]!;
    expect(b.dir).toBe(dir);
    const cx = b.x + BULLET_SIZE / 2 - (tank.x + TANK_SIZE / 2);
    const cy = b.y + BULLET_SIZE / 2 - (tank.y + TANK_SIZE / 2);
    expect(Math.sign(cx)).toBe(sx);
    expect(Math.sign(cy)).toBe(sy);
  });

  it('allows only one bullet in flight per tank', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 20);
    const { state, events } = runCollect(s, 5, fire());
    expect(state.bullets).toHaveLength(1);
    expect(types(events).filter((t) => t === 'fired')).toHaveLength(1);
  });

  it('can fire again once the previous bullet is gone', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 2);
    const { events } = runCollect(s, 30, fire());
    expect(types(events).filter((t) => t === 'fired').length).toBeGreaterThanOrEqual(2);
  });
});

describe('bullets vs tiles', () => {
  it('chips a 2-cell strip of brick per hit, one row at a time', () => {
    let s = world();
    placePlayer(s, 'P1', 10, 10);
    for (const cx of [9, 10, 11, 12]) {
      setTile(s, cx, 5, Tile.BRICK);
      setTile(s, cx, 4, Tile.BRICK);
    }
    const first = runCollect(s, 12, { P1: { dir: null, fire: true } });
    s = first.state;
    expect(types(first.events)).toContain('brickHit');
    expect([9, 10, 11, 12].map((cx) => getTile(s, cx, 5))).toEqual([
      Tile.BRICK,
      Tile.EMPTY,
      Tile.EMPTY,
      Tile.BRICK,
    ]);
    expect(getTile(s, 10, 4)).toBe(Tile.BRICK);

    s = run(s, 12, fire());
    expect(getTile(s, 10, 4)).toBe(Tile.EMPTY);
    expect(getTile(s, 11, 4)).toBe(Tile.EMPTY);
  });

  it('is stopped by steel, which survives', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    setTile(s, 10, 5, Tile.STEEL);
    const { state, events } = runCollect(s, 12, { P1: { dir: null, fire: true } });
    expect(getTile(state, 10, 5)).toBe(Tile.STEEL);
    expect(types(events)).toContain('bulletBlocked');
  });

  it('flies over water and through bushes', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    setTile(s, 10, 8, Tile.WATER);
    setTile(s, 11, 7, Tile.BUSH);
    const { state, events } = runCollect(s, 8, { P1: { dir: null, fire: true } });
    expect(state.bullets).toHaveLength(1);
    expect(state.bullets[0]!.y).toBeLessThan(7 * CELL); // beyond both rows
    expect(types(events)).toEqual(['fired']);
  });

  it('is removed at the arena edge with a blocked event', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 1);
    const { state, events } = runCollect(s, 5, { P1: { dir: null, fire: false } });
    expect(state.bullets).toHaveLength(0);
    const shot = runCollect(s, 5, { P1: { dir: null, fire: true } });
    expect(types(shot.events)).toContain('bulletBlocked');
    expect(events).toEqual([]);
  });

  it('cannot tunnel through a single brick cell even at top speed', () => {
    const s = world();
    for (let cx = 0; cx < 26; cx++) setTile(s, cx, 3, Tile.BRICK);
    addBullet(s, { side: 'enemy', x: 100, y: 10 * CELL, dir: 'up', speed: FAST_BULLET_SPEED });
    const { state, events } = runCollect(s, 20);
    expect(state.bullets).toHaveLength(0);
    expect(types(events)).toEqual(['brickHit']); // stopped by the wall, never reached the edge
    expect(getTile(state, 3, 3)).toBe(Tile.EMPTY);
    expect(getTile(state, 10, 3)).toBe(Tile.BRICK);
  });

  it('destroys the base and ends the game', () => {
    const s = world();
    addBullet(s, {
      side: 'enemy',
      x: BASE_CELL.x * CELL + CELL - BULLET_SIZE / 2,
      y: 18 * CELL,
      dir: 'down',
      speed: ENEMY_BULLET_SPEED,
    });
    for (const cx of [11, 12, 13, 14]) setTile(s, cx, 23, Tile.EMPTY);
    const { state, events } = runCollect(s, 30);
    expect(types(events)).toEqual(expect.arrayContaining(['baseDestroyed', 'gameOver']));
    expect(state.baseDestroyed).toBe(true);
    expect(state.status).toBe('gameOver');
  });

  it('freezes the world after game over', () => {
    const s = world();
    s.status = 'gameOver';
    placePlayer(s, 'P1', 10, 10);
    const { state, events } = runCollect(s, 5, fire('up'));
    expect(p1(state).y).toBe(10 * CELL);
    expect(state.bullets).toHaveLength(0);
    expect(events).toEqual([]);
  });
});

describe('bullets vs bullets and tanks', () => {
  it('cancels a player bullet and an enemy bullet that meet head-on', () => {
    const s = world();
    addBullet(s, { side: 'player', x: 100, y: 400, dir: 'up', speed: PLAYER_BULLET_SPEED });
    addBullet(s, { side: 'enemy', x: 100, y: 200, dir: 'down', speed: FAST_BULLET_SPEED });
    const { state } = runCollect(s, 10);
    expect(state.bullets).toHaveLength(0);
  });

  it('lets two enemy bullets pass through each other', () => {
    const s = world();
    addBullet(s, { side: 'enemy', x: 100, y: 400, dir: 'up', speed: ENEMY_BULLET_SPEED });
    addBullet(s, { side: 'enemy', x: 100, y: 300, dir: 'down', speed: ENEMY_BULLET_SPEED });
    const { state } = runCollect(s, 6);
    expect(state.bullets).toHaveLength(2);
  });

  it('absorbs a player bullet that hits the partner tank, with no effect on it', () => {
    const s = world({ mode: 2 });
    placePlayer(s, 'P1', 10, 12);
    placePlayer(s, 'P2', 10, 6);
    const { state } = runCollect(s, 10, { P1: { dir: null, fire: true } });
    const p2 = state.players[1]!;
    expect(p2.tank).not.toBeNull();
    expect(p2.lives).toBe(3);
    expect(state.bullets.filter((b) => b.y < 6 * CELL)).toHaveLength(0);
  });
});
