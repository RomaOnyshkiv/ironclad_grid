import { describe, expect, it } from 'vitest';
import { CELL, PLAYER_SPAWN_CELLS, TANK_SIZE } from '../../src/constants.ts';
import { setPlayerPresent } from '../../src/sim/lives.ts';
import {
  BULLET_SIZE,
  ENEMY_BULLET_SPEED,
  RESPAWN_DELAY_TICKS,
  SPAWN_SHIELD_TICKS,
} from '../../src/sim/rules.ts';
import { step } from '../../src/sim/step.ts';
import type { SimEvent, WorldState } from '../../src/sim/types.ts';
import type { Slot } from '../../src/types.ts';
import { addBullet, run, world } from './helpers.ts';

function player(state: WorldState, slot: Slot) {
  const p = state.players.find((x) => x.slot === slot);
  if (!p) throw new Error(`no ${slot}`);
  return p;
}

/** Fires an enemy bullet straight down onto the player's tank from just above it. */
function shootPlayer(state: WorldState, slot: Slot): { state: WorldState; events: SimEvent[] } {
  const tank = player(state, slot).tank!;
  tank.shieldTicks = 0;
  addBullet(state, {
    side: 'enemy',
    x: tank.x + TANK_SIZE / 2 - BULLET_SIZE / 2,
    y: tank.y - BULLET_SIZE - 1,
    dir: 'down',
    speed: ENEMY_BULLET_SPEED,
  });
  return step(state, {});
}

describe('spawn shield', () => {
  it('starts every player with a spawn shield that wears off', () => {
    const s = world();
    expect(player(s, 'P1').tank!.shieldTicks).toBe(SPAWN_SHIELD_TICKS);
    expect(player(run(s, SPAWN_SHIELD_TICKS), 'P1').tank!.shieldTicks).toBe(0);
  });

  it('absorbs enemy bullets while active', () => {
    const s = world();
    const tank = player(s, 'P1').tank!;
    addBullet(s, { side: 'enemy', x: tank.x + 28, y: tank.y - 9, dir: 'down', speed: 12 });
    const next = step(s, {}).state;
    expect(player(next, 'P1').tank).not.toBeNull();
    expect(player(next, 'P1').lives).toBe(3);
    expect(next.bullets).toHaveLength(0);
  });
});

describe('losing lives', () => {
  it('destroys an unshielded player hit by an enemy bullet and costs a life', () => {
    const { state, events } = shootPlayer(world(), 'P1');
    expect(player(state, 'P1').tank).toBeNull();
    expect(player(state, 'P1').lives).toBe(2);
    expect(events).toContainEqual(expect.objectContaining({ type: 'playerDestroyed', slot: 'P1' }));
    expect(state.status).toBe('playing');
  });

  it('respawns at the spawn point with a fresh shield after the delay', () => {
    const hit = shootPlayer(world(), 'P1').state;
    const before = run(hit, RESPAWN_DELAY_TICKS - 1);
    expect(player(before, 'P1').tank).toBeNull();
    const r = step(before, {});
    const tank = player(r.state, 'P1').tank!;
    expect(tank).toMatchObject({
      x: PLAYER_SPAWN_CELLS.P1.x * CELL,
      y: PLAYER_SPAWN_CELLS.P1.y * CELL,
      dir: 'up',
      shieldTicks: SPAWN_SHIELD_TICKS,
    });
    expect(r.events).toContainEqual({ type: 'playerSpawned', slot: 'P1' });
  });

  it('ends a 1-player game when the last life is lost', () => {
    const s = world();
    player(s, 'P1').lives = 1;
    const { state, events } = shootPlayer(s, 'P1');
    expect(player(state, 'P1').lives).toBe(0);
    expect(state.status).toBe('gameOver');
    expect(events).toContainEqual({ type: 'gameOver' });
    expect(player(run(state, RESPAWN_DELAY_TICKS * 2), 'P1').tank).toBeNull();
  });

  it('keeps a 2-player game going while one player still has lives', () => {
    const s = world({ mode: 2 });
    player(s, 'P1').lives = 1;
    let state = shootPlayer(s, 'P1').state;
    expect(state.status).toBe('playing');
    player(state, 'P2').lives = 1;
    state = shootPlayer(state, 'P2').state;
    expect(state.status).toBe('gameOver');
  });

  it('never runs out with unlimited lives', () => {
    let state = world({ lives: 'unlimited' });
    for (let i = 0; i < 10; i++) {
      state = shootPlayer(state, 'P1').state;
      state = run(state, RESPAWN_DELAY_TICKS);
    }
    expect(player(state, 'P1').lives).toBeNull();
    expect(player(state, 'P1').tank).not.toBeNull();
    expect(state.status).toBe('playing');
  });
});

describe('setPlayerPresent', () => {
  it('removes the tank of a departing player without costing a life', () => {
    const s = setPlayerPresent(world({ mode: 2 }), 'P2', false);
    expect(player(s, 'P2')).toMatchObject({ present: false, tank: null, lives: 3 });
    expect(player(run(s, RESPAWN_DELAY_TICKS * 3), 'P2').tank).toBeNull();
  });

  it('restores a returning player immediately, shielded, with the same lives and score', () => {
    let s = world({ mode: 2 });
    player(s, 'P2').score = 700;
    player(s, 'P2').lives = 2;
    s = setPlayerPresent(s, 'P2', false);
    const back = setPlayerPresent(run(s, 10), 'P2', true);
    expect(player(back, 'P2')).toMatchObject({ present: true, lives: 2, score: 700 });
    expect(player(back, 'P2').tank).toMatchObject({ shieldTicks: SPAWN_SHIELD_TICKS });
  });

  it('does not give a tank back to a player with no lives left', () => {
    let s = world({ mode: 2 });
    player(s, 'P2').lives = 0;
    player(s, 'P2').tank = null;
    s = setPlayerPresent(setPlayerPresent(s, 'P2', false), 'P2', true);
    expect(player(s, 'P2').tank).toBeNull();
  });

  it('does not end the game while an absent player still has lives', () => {
    let s = setPlayerPresent(world({ mode: 2 }), 'P2', false);
    player(s, 'P1').lives = 1;
    s = shootPlayer(s, 'P1').state;
    expect(s.status).toBe('playing');
  });

  it('is pure', () => {
    const s = world({ mode: 2 });
    const before = JSON.stringify(s);
    setPlayerPresent(s, 'P2', false);
    expect(JSON.stringify(s)).toBe(before);
  });
});
