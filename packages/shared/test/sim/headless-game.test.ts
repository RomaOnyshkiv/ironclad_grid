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
/**
 * Whole-stage simulations take seconds on slow hardware with coverage on (the Pi in
 * Jenkins), well past Vitest's 5 s default, so they get an explicit generous budget.
 */
const SIMULATION_TIMEOUT_MS = 60_000;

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

/**
 * Checked after every tick (thousands per game), so it uses plain comparisons and only
 * builds an error when something is actually wrong; `expect` per tick is far slower.
 */
function assertInvariants(state: WorldState): void {
  for (const tank of allTanks(state)) {
    const rect = tankRect(tank);
    if (!insideWorld(rect)) {
      throw new Error(`tick ${state.tick}: tank ${tank.id} outside the arena`);
    }
    for (const [cx, cy] of coveredCells(rect)) {
      if (TANK_BLOCKING_TILES.has(tileAt(state.tiles, cx, cy))) {
        throw new Error(`tick ${state.tick}: tank ${tank.id} inside a wall at (${cx},${cy})`);
      }
    }
  }
  const active = state.enemies.length + state.pendingSpawns.length;
  if (active > MAX_ACTIVE_ENEMIES) {
    throw new Error(`tick ${state.tick}: ${active} active enemies (max ${MAX_ACTIVE_ENEMIES})`);
  }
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
    if (now > remaining) throw new Error(`tick ${state.tick}: remaining enemies rose to ${now}`);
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
    SIMULATION_TIMEOUT_MS,
  );

  it.each([
    [1, 1],
    [2, 2],
  ] as const)(
    'open base, seed %s, %s player(s): ends cleanly',
    (seed, mode) => {
      const { state } = playStage(seed, mode, false);
      expect(['levelComplete', 'gameOver']).toContain(state.status);
      // Lives are unlimited, so a lost game can only mean the base fell.
      if (state.status === 'gameOver') expect(state.baseDestroyed).toBe(true);
    },
    SIMULATION_TIMEOUT_MS,
  );
});

describe('invariant checker', () => {
  const fresh = () => createWorld(LEVELS[0]!, { mode: 1, lives: 3 }, 1);

  it('accepts a valid world', () => {
    expect(() => assertInvariants(fresh())).not.toThrow();
  });

  it('catches a tank inside a wall, outside the arena, or too many enemies', () => {
    const inWall = fresh();
    inWall.players[0]!.tank!.x = 2 * CELL; // stage 1 has brick at cells (2..3, 2..3)
    inWall.players[0]!.tank!.y = 2 * CELL;
    expect(() => assertInvariants(inWall)).toThrow(/inside a wall/);

    const outside = fresh();
    outside.players[0]!.tank!.x = -1;
    expect(() => assertInvariants(outside)).toThrow(/outside the arena/);

    const crowded = fresh();
    for (let i = 0; i <= MAX_ACTIVE_ENEMIES; i++) {
      crowded.pendingSpawns.push({ type: 'trooper', spawnIndex: 0, ticksLeft: 10 });
    }
    expect(() => assertInvariants(crowded)).toThrow(/active enemies/);
  });
});
