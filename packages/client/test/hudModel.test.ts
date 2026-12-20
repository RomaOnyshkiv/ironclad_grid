import type { SnapshotMessage } from '@ironclad/shared';
import { describe, expect, it } from 'vitest';
import { hudModel } from '../src/render/hudModel.ts';

const kills = { scout: 0, trooper: 0, gunner: 0, juggernaut: 0 };
const hud = (over: Partial<SnapshotMessage['hud']> = {}): SnapshotMessage['hud'] => ({
  stage: 2,
  levelName: 'Crossroads',
  players: [
    { slot: 'P1', lives: 3, score: 1200, present: true, alive: true, kills },
    { slot: 'P2', lives: null, score: 0, present: true, alive: true, kills },
  ],
  enemyReserve: 14,
  enemiesRemaining: 17,
  baseDestroyed: false,
  paused: false,
  ...over,
});

describe('hudModel', () => {
  it('formats stage, reserve, lives (∞ for unlimited) and scores', () => {
    const m = hudModel(hud(), 'P1');
    expect(m.stage).toBe('STAGE 2');
    expect(m.reserve).toBe(14);
    expect(m.players).toEqual([
      { slot: 'P1', lives: '3', score: '1200', you: true, away: false },
      { slot: 'P2', lives: '∞', score: '0', you: false, away: false },
    ]);
    expect(m.banner).toBeNull();
  });

  it('shows a waiting banner while a partner is away', () => {
    const away = hud();
    away.players[1] = { ...away.players[1]!, present: false };
    const m = hudModel(away, 'P1');
    expect(m.players[1]?.away).toBe(true);
    expect(m.banner).toBe('P2 away · waiting to rejoin');
  });

  it('caps reserve icons at 20', () => {
    expect(hudModel(hud({ enemyReserve: 99 }), null).reserve).toBe(20);
  });
});
