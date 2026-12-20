import { describe, expect, it } from 'vitest';
import { CELL, ENEMY_SPAWN_CELLS, TANK_SIZE } from '../../src/constants.ts';
import { enemiesRemaining } from '../../src/sim/enemies.ts';
import {
  BULLET_SIZE,
  ENEMY_STATS,
  FAST_BULLET_SPEED,
  MAX_ACTIVE_ENEMIES,
  PLAYER_BULLET_SPEED,
  SPAWN_SPARKLE_TICKS,
} from '../../src/sim/rules.ts';
import { step } from '../../src/sim/step.ts';
import type { SimEvent, WorldState } from '../../src/sim/types.ts';
import type { EnemyType } from '../../src/types.ts';
import { addBullet, addEnemy, fortifyBase, noMoreSpawns, run, world } from './helpers.ts';

function collect(state: WorldState, ticks: number) {
  let s = state;
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const r = step(s, {});
    s = r.state;
    events.push(...r.events);
  }
  return { state: s, events };
}

/** Shoots a player bullet straight up into the enemy at (cx, cy) from just below it. */
function shootEnemy(state: WorldState, cx: number, cy: number) {
  addBullet(state, {
    side: 'player',
    x: cx * CELL + TANK_SIZE / 2 - BULLET_SIZE / 2,
    y: cy * CELL + TANK_SIZE + 1,
    dir: 'up',
    speed: PLAYER_BULLET_SPEED,
  });
  state.bullets[state.bullets.length - 1]!.slot = 'P1';
  return step(state, {});
}

describe('enemy spawning', () => {
  it('announces the first enemy at the center spawn, then materialises it facing down', () => {
    const first = step(world({}, 1, { enemies: true }), {});
    expect(first.events).toContainEqual(
      expect.objectContaining({ type: 'enemySpawning', x: ENEMY_SPAWN_CELLS[1]!.x * CELL }),
    );
    expect(first.state.enemies).toHaveLength(0);
    expect(first.state.pendingSpawns).toHaveLength(1);

    const { state, events } = collect(first.state, SPAWN_SPARKLE_TICKS);
    expect(events).toContainEqual(expect.objectContaining({ type: 'enemySpawned' }));
    expect(state.enemies).toHaveLength(1);
    expect(state.enemies[0]).toMatchObject({ side: 'enemy', enemyType: 'trooper', hp: 1 });
    expect(state.waveQueue).toHaveLength(19);
  });

  it('rotates spawns center → right → left', () => {
    const { events } = collect(
      fortifyBase(world({ lives: 'unlimited' }, 1, { enemies: true })),
      400,
    );
    const xs = events
      .filter((e) => e.type === 'enemySpawning')
      .slice(0, 4)
      .map((e) => (e as { x: number }).x / CELL);
    expect(xs).toEqual([12, 24, 0, 12]);
  });

  it('never has more than MAX_ACTIVE_ENEMIES alive or materialising', () => {
    let s = fortifyBase(world({ lives: 'unlimited' }, 1, { enemies: true }));
    let peak = 0;
    for (let i = 0; i < 1500 && s.status === 'playing'; i++) {
      s = step(s, {}).state;
      const active = s.enemies.length + s.pendingSpawns.length;
      peak = Math.max(peak, active);
      expect(active).toBeLessThanOrEqual(MAX_ACTIVE_ENEMIES);
    }
    expect(peak).toBe(MAX_ACTIVE_ENEMIES);
  });

  it('counts remaining enemies across queue, pending and field', () => {
    const s = run(world({}, 1, { enemies: true }), 1);
    expect(enemiesRemaining(s)).toBe(20);
  });
});

describe('enemy roles', () => {
  it.each(['scout', 'trooper', 'gunner', 'juggernaut'] as EnemyType[])(
    '%s moves at its own speed',
    (type) => {
      const s = world();
      addEnemy(s, type, 6, 10, 'left');
      const after = step(s, {}).state.enemies[0]!;
      expect(6 * CELL - after.x).toBe(ENEMY_STATS[type].speed);
    },
  );

  it('ranks speeds: scout > trooper = gunner > juggernaut', () => {
    const v = (t: EnemyType) => ENEMY_STATS[t].speed;
    expect(v('scout')).toBeGreaterThan(v('trooper'));
    expect(v('trooper')).toBe(v('gunner'));
    expect(v('juggernaut')).toBeLessThan(v('trooper'));
  });

  it('gunners fire fast bullets', () => {
    let s = world();
    s.players[0]!.tank!.x = 0; // out of the line of fire
    addEnemy(s, 'gunner', 12, 8, 'down');
    s.enemies[0]!.aiTurnTicks = 1_000_000;
    for (let i = 0; i < 600 && s.bullets.length === 0; i++) s = step(s, {}).state;
    expect(s.bullets[0]?.speed).toBe(FAST_BULLET_SPEED);
  });

  it('turns when blocked', () => {
    const s = world();
    addEnemy(s, 'trooper', 6, 0, 'up'); // against the top edge
    const after = run(s, 10);
    expect(after.enemies[0]!.dir).not.toBe('up');
  });
});

describe('destroying enemies', () => {
  it.each([
    ['trooper', 100],
    ['scout', 200],
    ['gunner', 300],
  ] as const)('one hit destroys a %s for %s points', (type, points) => {
    const s = world();
    addEnemy(s, type, 6, 10, 'up').aiTurnTicks = 1_000_000;
    s.enemies[0]!.dir = 'up';
    const { state, events } = shootEnemy(s, 6, 10);
    expect(state.enemies).toHaveLength(0);
    expect(state.players[0]!.score).toBe(points);
    expect(state.players[0]!.kills[type]).toBe(1);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'enemyDestroyed', enemyType: type, slot: 'P1' }),
    );
  });

  it('a juggernaut takes 4 hits and scores 400', () => {
    let s = world();
    const all: SimEvent[] = [];
    addEnemy(s, 'juggernaut', 6, 10);
    for (let i = 0; i < 4; i++) {
      const e = s.enemies[0]!;
      e.x = 6 * CELL;
      e.y = 10 * CELL;
      const r = shootEnemy(s, 6, 10);
      s = r.state;
      all.push(...r.events);
    }
    expect(all.filter((e) => e.type === 'armorHit')).toHaveLength(3);
    expect(all.filter((e) => e.type === 'enemyDestroyed')).toHaveLength(1);
    expect(s.players[0]!.score).toBe(400);
  });

  it('completes the level when the last enemy falls', () => {
    const s = noMoreSpawns(world());
    addEnemy(s, 'trooper', 6, 10, 'up');
    const { state, events } = shootEnemy(s, 6, 10);
    expect(state.status).toBe('levelComplete');
    expect(events).toContainEqual({ type: 'levelComplete' });
  });

  it('does not complete the level while enemies are still materialising', () => {
    const s = noMoreSpawns(world());
    s.pendingSpawns.push({ type: 'trooper', spawnIndex: 0, ticksLeft: 5 });
    expect(step(s, {}).state.status).toBe('playing');
  });
});

describe('determinism', () => {
  const inputsAt = (t: number) => ({
    P1: {
      dir: (['up', 'left', 'down', 'right'] as const)[Math.floor(t / 40) % 4]!,
      fire: t % 3 === 0,
    },
  });

  function play(seed: number, ticks: number) {
    let s = world({ lives: 'unlimited' }, seed, { enemies: true });
    for (let t = 0; t < ticks; t++) s = step(s, inputsAt(t)).state;
    return s;
  }

  it('same seed and inputs give identical worlds', () => {
    expect(play(42, 1500)).toEqual(play(42, 1500));
  });

  it('different seeds diverge', () => {
    expect(play(1, 1500)).not.toEqual(play(2, 1500));
  });
});
