import { describe, expect, it } from 'vitest';
import { CELL, TICK_HZ } from '../../src/constants.ts';
import { LEVELS } from '../../src/levels/index.ts';
import { tileAt } from '../../src/levels/loader.ts';
import { enemiesRemaining } from '../../src/sim/enemies.ts';
import { coveredCells, insideWorld, tankRect } from '../../src/sim/geometry.ts';
import { allTanks } from '../../src/sim/movement.ts';
import { random } from '../../src/sim/rng.ts';
import { MAX_ACTIVE_ENEMIES, TANK_BLOCKING_TILES } from '../../src/sim/rules.ts';
import { step } from '../../src/sim/step.ts';
import type { PlayerInputs, WorldState } from '../../src/sim/types.ts';
import { createWorld } from '../../src/sim/world.ts';
import { DIRECTIONS, type Direction, type Slot } from '../../src/types.ts';
import { fortifyBase } from './helpers.ts';

const MAX_TICKS = 20 * 60 * TICK_HZ; // 20 minutes of game time

/** Holds fire when the shot could head toward its own base (down, or sideways near it). */
function safeToFire(state: WorldState, slot: Slot, dir: Direction): boolean {
  const tank = state.players.find((p) => p.slot === slot)?.tank;
  if (!tank || dir === 'down') return false;
  return !((dir === 'left' || dir === 'right') && tank.y >= 20 * CELL);
}

/** A simple bot: random heading every 1.5 s, fires whenever it's safe. Seeded separately. */
function botInputs(state: WorldState, bot: { rng: number; dir: Direction }): PlayerInputs {
  if (state.tick % 45 === 0) bot.dir = DIRECTIONS[Math.floor(random(bot) * DIRECTIONS.length)]!;
  return {
    P1: { dir: bot.dir, fire: safeToFire(state, 'P1', bot.dir) },
    P2: { dir: bot.dir, fire: safeToFire(state, 'P2', bot.dir) },
  };
}

function assertInvariants(state: WorldState) {
  for (const tank of allTanks(state)) {
    const rect = tankRect(tank);
    expect(insideWorld(rect), `tank ${tank.id} outside the arena`).toBe(true);
    for (const [cx, cy] of coveredCells(rect)) {
      expect(
        TANK_BLOCKING_TILES.has(tileAt(state.tiles, cx, cy)),
        `tank ${tank.id} inside a wall at (${cx},${cy}) on tick ${state.tick}`,
      ).toBe(false);
    }
  }
  expect(state.enemies.length + state.pendingSpawns.length).toBeLessThanOrEqual(MAX_ACTIVE_ENEMIES);
}

function playStage(seed: number, mode: 1 | 2, fortified: boolean) {
  let state = createWorld(LEVELS[0]!, { mode, lives: 'unlimited' }, seed);
  if (fortified) state = fortifyBase(state);
  const bot = { rng: seed * 7919, dir: 'up' as Direction };
  let remaining = enemiesRemaining(state);
  let destroyed = 0;
  while (state.status === 'playing' && state.tick < MAX_TICKS) {
    const result = step(state, botInputs(state, bot));
    state = result.state;
    destroyed += result.events.filter((e) => e.type === 'enemyDestroyed').length;
    assertInvariants(state);
    const now = enemiesRemaining(state);
    expect(now).toBeLessThanOrEqual(remaining);
    remaining = now;
  }
  return { state, destroyed };
}

describe('headless game on stage 1', () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 1],
    [4, 2],
  ] as const)(
    'fortified base, seed %s, %s player(s): clears all 20 enemies with invariants intact',
    (seed, mode) => {
      const { state, destroyed } = playStage(seed, mode, true);
      expect(state.status).toBe('levelComplete');
      expect(destroyed).toBe(20);
      expect(enemiesRemaining(state)).toBe(0);
    },
  );

  it.each([
    [1, 1],
    [2, 2],
  ] as const)('open base, seed %s, %s player(s): ends cleanly', (seed, mode) => {
    const { state } = playStage(seed, mode, false);
    expect(['levelComplete', 'gameOver']).toContain(state.status);
    // Lives are unlimited, so a lost game can only mean the base fell.
    if (state.status === 'gameOver') expect(state.baseDestroyed).toBe(true);
  });
});
