import { createWorld, decodeTiles, LEVELS } from '@ironclad/shared';
import { describe, expect, it } from 'vitest';
import { buildSnapshot } from '../src/snapshot.ts';

describe('buildSnapshot', () => {
  it('captures tanks, tiles and the HUD', () => {
    const world = createWorld(LEVELS[0]!, { mode: 2, lives: 'unlimited' }, 1);
    const snap = buildSnapshot(world, { stage: 1, paused: false, events: [{ type: 'gameOver' }] });
    expect(snap.type).toBe('snapshot');
    expect(decodeTiles(snap.tiles)).toEqual(world.tiles);
    expect(snap.tanks.map((t) => t.slot)).toEqual(['P1', 'P2']);
    expect(snap.tanks[0]).toMatchObject({ side: 'player', shielded: true, hp: 1 });
    expect(snap.hud).toMatchObject({
      stage: 1,
      levelName: 'Crossroads',
      enemyReserve: 20,
      enemiesRemaining: 20,
      baseDestroyed: false,
      paused: false,
    });
    expect(snap.hud.players[0]).toMatchObject({
      slot: 'P1',
      lives: null,
      alive: true,
      present: true,
    });
    expect(snap.events).toEqual([{ type: 'gameOver' }]);
  });

  it('includes spawn sparkles and omits absent tanks', () => {
    const world = createWorld(LEVELS[0]!, { mode: 2, lives: 3 }, 1);
    world.players[1]!.tank = null;
    world.pendingSpawns.push({ type: 'scout', spawnIndex: 2, ticksLeft: 10 });
    const snap = buildSnapshot(world, { stage: 1, paused: true, events: [] });
    expect(snap.tanks).toHaveLength(1);
    expect(snap.sparkles).toEqual([{ x: 24 * 32, y: 0 }]);
    expect(snap.hud.paused).toBe(true);
  });
});
