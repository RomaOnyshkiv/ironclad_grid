import { describe, expect, it } from 'vitest';
import { CELL, PLAYER_SPAWN_CELLS } from '../../src/constants.ts';
import { LEVELS } from '../../src/levels/index.ts';
import { setPlayerPresent } from '../../src/sim/lives.ts';
import { SPAWN_SHIELD_TICKS } from '../../src/sim/rules.ts';
import { createWorld, nextStage } from '../../src/sim/world.ts';

describe('nextStage', () => {
  function clearedStage1() {
    const s = createWorld(LEVELS[0]!, { mode: 2, lives: 5 }, 9);
    s.players[0]!.score = 1500;
    s.players[0]!.lives = 2;
    s.players[0]!.kills.gunner = 3;
    s.players[0]!.tank!.x = 100;
    s.players[1]!.tank = null; // destroyed, waiting to respawn
    s.players[1]!.respawnTicks = 20;
    s.status = 'levelComplete';
    s.bullets.push({
      id: 99,
      ownerId: 1,
      side: 'player',
      slot: 'P1',
      x: 0,
      y: 0,
      dir: 'up',
      speed: 16,
    });
    return s;
  }

  it('loads the next layout and wave, keeping lives and score', () => {
    const next = nextStage(clearedStage1(), LEVELS[1]!);
    expect(next.levelName).toBe('Waterworks');
    expect(next.tiles).toEqual(LEVELS[1]!.tiles);
    expect(next.waveQueue).toEqual(LEVELS[1]!.waves);
    expect(next.status).toBe('playing');
    expect(next.players[0]).toMatchObject({ slot: 'P1', score: 1500, lives: 2 });
    expect(next.bullets).toEqual([]);
    expect(next.enemies).toEqual([]);
  });

  it('resets per-stage kill tallies', () => {
    const next = nextStage(clearedStage1(), LEVELS[1]!);
    expect(next.players[0]!.kills).toEqual({ scout: 0, trooper: 0, gunner: 0, juggernaut: 0 });
  });

  it('puts every present player with lives back at their spawn, shielded', () => {
    const next = nextStage(clearedStage1(), LEVELS[1]!);
    for (const p of next.players) {
      expect(p.tank).toMatchObject({
        x: PLAYER_SPAWN_CELLS[p.slot].x * CELL,
        y: PLAYER_SPAWN_CELLS[p.slot].y * CELL,
        shieldTicks: SPAWN_SHIELD_TICKS,
      });
      expect(p.respawnTicks).toBe(0);
    }
  });

  it('keeps absent players absent and out-of-lives players tankless', () => {
    let s = clearedStage1();
    s = setPlayerPresent(s, 'P2', false);
    s.status = 'levelComplete';
    s.players[0]!.lives = 0;
    s.players[0]!.tank = null;
    const next = nextStage(s, LEVELS[1]!);
    expect(next.players[0]!.tank).toBeNull();
    expect(next.players[1]).toMatchObject({ present: false, tank: null });
  });

  it('is pure', () => {
    const s = clearedStage1();
    const before = JSON.stringify(s);
    nextStage(s, LEVELS[1]!);
    expect(JSON.stringify(s)).toBe(before);
  });
});
