import { describe, expect, it } from 'vitest';
import { CELL, PLAYER_SPAWN_CELLS } from '../../src/constants.ts';
import { Tile } from '../../src/levels/loader.ts';
import { createWorld } from '../../src/sim/world.ts';
import { step } from '../../src/sim/step.ts';
import { blankLevel } from './helpers.ts';

describe('createWorld', () => {
  it('creates only P1 in 1-player mode, at its spawn, facing up', () => {
    const state = createWorld(blankLevel(), { mode: 1, lives: 3 }, 42);
    expect(state.players.map((p) => p.slot)).toEqual(['P1']);
    const tank = state.players[0]!.tank!;
    expect(tank).toMatchObject({
      x: PLAYER_SPAWN_CELLS.P1.x * CELL,
      y: PLAYER_SPAWN_CELLS.P1.y * CELL,
      dir: 'up',
      side: 'player',
      slot: 'P1',
    });
    expect(state.tick).toBe(0);
    expect(state.status).toBe('playing');
  });

  it('creates both players in 2-player mode with distinct tank ids', () => {
    const state = createWorld(blankLevel(), { mode: 2, lives: 5 }, 42);
    expect(state.players.map((p) => p.slot)).toEqual(['P1', 'P2']);
    expect(state.players[1]!.tank!.x).toBe(PLAYER_SPAWN_CELLS.P2.x * CELL);
    expect(state.players[0]!.tank!.id).not.toBe(state.players[1]!.tank!.id);
  });

  it.each([
    [3, 3],
    [5, 5],
    ['unlimited', null],
  ] as const)('sets lives %s → %s', (lives, expected) => {
    const state = createWorld(blankLevel(), { mode: 1, lives }, 1);
    expect(state.players[0]!.lives).toBe(expected);
  });

  it('copies tiles so the level is never mutated', () => {
    const level = blankLevel();
    const state = createWorld(level, { mode: 1, lives: 3 }, 1);
    state.tiles[0] = Tile.STEEL;
    expect(level.tiles[0]).toBe(Tile.EMPTY);
  });
});

describe('step', () => {
  it('is pure: the input state is not modified', () => {
    const state = createWorld(blankLevel(), { mode: 1, lives: 3 }, 1);
    const before = JSON.stringify(state);
    const next = step(state, { P1: { dir: 'up', fire: false } }).state;
    expect(JSON.stringify(state)).toBe(before);
    expect(next.tick).toBe(1);
  });
});
