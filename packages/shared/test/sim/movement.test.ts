import { describe, expect, it } from 'vitest';
import { CELL, WORLD_SIZE } from '../../src/constants.ts';
import { Tile } from '../../src/levels/loader.ts';
import { PLAYER_SPEED } from '../../src/sim/rules.ts';
import { p1, placePlayer, run, setTile, world } from './helpers.ts';

const go = (dir: 'up' | 'down' | 'left' | 'right' | null) => ({ P1: { dir, fire: false } });

describe('player movement', () => {
  it('moves by PLAYER_SPEED units per tick in the chosen direction', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    const after = run(s, 3, go('up'));
    expect(p1(after)).toMatchObject({ x: 10 * CELL, y: 10 * CELL - 3 * PLAYER_SPEED, dir: 'up' });
    expect(p1(after).moving).toBe(true);
  });

  it('stops when no direction is held', () => {
    let s = world();
    placePlayer(s, 'P1', 10, 10);
    s = run(s, 2, go('left'));
    const x = p1(s).x;
    s = run(s, 5, go(null));
    expect(p1(s).x).toBe(x);
    expect(p1(s).moving).toBe(false);
    expect(p1(s).dir).toBe('left');
  });

  it.each([
    ['brick', Tile.BRICK],
    ['steel', Tile.STEEL],
    ['water', Tile.WATER],
    ['base', Tile.BASE],
  ])('is blocked flush against %s', (_name, tile) => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    setTile(s, 10, 7, tile); // gap of one cell above the tank
    const after = run(s, 20, go('up'));
    expect(p1(after).y).toBe(8 * CELL);
  });

  it('is blocked when only part of the tank overlaps an obstacle column', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    setTile(s, 11, 8, Tile.STEEL); // right half of the tank's path
    expect(p1(run(s, 20, go('up'))).y).toBe(9 * CELL);
  });

  it('drives through bushes', () => {
    const s = world();
    placePlayer(s, 'P1', 10, 10);
    setTile(s, 10, 9, Tile.BUSH);
    setTile(s, 11, 9, Tile.BUSH);
    expect(p1(run(s, 20, go('up'))).y).toBeLessThan(8 * CELL);
  });

  it('cannot leave the arena', () => {
    const s = world();
    placePlayer(s, 'P1', 1, 1);
    expect(p1(run(s, 30, go('left'))).x).toBe(0);
    expect(p1(run(s, 30, go('up'))).y).toBe(0);
    placePlayer(s, 'P1', 20, 1);
    expect(p1(run(s, 100, go('right'))).x).toBe(WORLD_SIZE - 2 * CELL);
  });

  it.each([
    [40, 32],
    [47, 32],
    [48, 64],
    [60, 64],
  ])('snaps x=%s to the nearest cell lane (%s) when turning vertical', (x, snapped) => {
    const s = world();
    const tank = placePlayer(s, 'P1', 10, 10);
    tank.dir = 'right';
    tank.x = x;
    expect(p1(run(s, 1, go('up'))).x).toBe(snapped);
  });

  it('does not snap when reversing direction', () => {
    const s = world();
    const tank = placePlayer(s, 'P1', 10, 10);
    tank.dir = 'right';
    tank.x = 330;
    expect(p1(run(s, 1, go('left'))).x).toBe(330 - PLAYER_SPEED);
  });

  it('keeps its position when the snapped lane is blocked by a tank, but still turns', () => {
    // Snapping only ever shifts within cells the tank already covers, so walls can't
    // block it; another tank right beside it can.
    const s = world({ mode: 2 });
    const tank = placePlayer(s, 'P1', 10, 10);
    tank.dir = 'right';
    tank.x = 340; // would snap right to x=352
    const p2 = placePlayer(s, 'P2', 10, 10);
    p2.x = 405; // touching the snapped footprint [352, 416), not the current one [340, 404)
    const after = run(s, 1, go('up'));
    expect(p1(after).x).toBe(340);
    expect(p1(after).dir).toBe('up');
  });

  it('is blocked by another tank', () => {
    const s = world({ mode: 2 });
    placePlayer(s, 'P1', 10, 10);
    placePlayer(s, 'P2', 10, 6);
    const after = run(s, 20, { P1: { dir: 'up', fire: false } });
    expect(p1(after).y).toBe(8 * CELL);
  });

  it('can drive apart from a tank it already overlaps', () => {
    const s = world({ mode: 2 });
    placePlayer(s, 'P1', 10, 10);
    const p2 = placePlayer(s, 'P2', 10, 10);
    p2.y += CELL; // overlapping by one cell
    const after = run(s, 3, { P1: { dir: 'up', fire: false } });
    expect(p1(after).y).toBe(10 * CELL - 3 * PLAYER_SPEED);
  });
});
