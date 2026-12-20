import { encodeTiles, Tile, type SnapshotMessage, type SnapshotTank } from '@ironclad/shared';
import { describe, expect, it } from 'vitest';
import { SnapshotBuffer } from '../src/net/snapshotBuffer.ts';

const tank = (id: number, x: number, y = 0): SnapshotTank => ({
  id,
  side: 'player',
  slot: 'P1',
  enemyType: null,
  x,
  y,
  dir: 'up',
  moving: true,
  shielded: false,
  hp: 1,
});

function snap(tick: number, tanks: SnapshotTank[], events: SnapshotMessage['events'] = []) {
  return {
    type: 'snapshot',
    tick,
    tiles: encodeTiles(Array(676).fill(Tile.EMPTY)),
    tanks,
    bullets: [],
    sparkles: [],
    hud: {
      stage: 1,
      levelName: 'T',
      players: [],
      enemyReserve: 0,
      enemiesRemaining: 0,
      baseDestroyed: false,
      paused: false,
      stageCleared: false,
    },
    events,
  } satisfies SnapshotMessage;
}

describe('SnapshotBuffer', () => {
  it('returns nothing before the first snapshot', () => {
    expect(new SnapshotBuffer().sample(1000)).toBeNull();
  });

  it('interpolates tank positions between the two surrounding snapshots', () => {
    const b = new SnapshotBuffer();
    b.push(snap(1, [tank(7, 100)]), 1000);
    b.push(snap(2, [tank(7, 200)]), 1050);
    expect(b.sample(1025)?.tanks[0]?.x).toBe(150);
    expect(b.sample(1010)?.tanks[0]?.x).toBe(120);
  });

  it('clamps to the oldest and newest snapshot', () => {
    const b = new SnapshotBuffer();
    b.push(snap(1, [tank(7, 100)]), 1000);
    b.push(snap(2, [tank(7, 200)]), 1050);
    expect(b.sample(900)?.tanks[0]?.x).toBe(100);
    expect(b.sample(2000)?.tanks[0]?.x).toBe(200);
  });

  it('shows newly appeared tanks as-is and does not smooth teleports (respawns)', () => {
    const b = new SnapshotBuffer();
    b.push(snap(1, [tank(7, 0)]), 1000);
    b.push(snap(2, [tank(7, 600), tank(8, 50)]), 1050);
    const frame = b.sample(1025)!;
    expect(frame.tanks.find((t) => t.id === 7)?.x).toBe(600);
    expect(frame.tanks.find((t) => t.id === 8)?.x).toBe(50);
  });

  it('decodes tiles and exposes the HUD of the sampled snapshot', () => {
    const b = new SnapshotBuffer();
    b.push(snap(1, []), 1000);
    const frame = b.sample(1000)!;
    expect(frame.tiles).toHaveLength(676);
    expect(frame.hud.levelName).toBe('T');
    expect(frame.tick).toBe(1);
  });

  it('releases each snapshot’s events once, when render time reaches it', () => {
    const b = new SnapshotBuffer();
    b.push(snap(1, [], [{ type: 'gameOver' }]), 1000);
    b.push(snap(2, [], [{ type: 'levelComplete' }]), 1050);
    expect(b.takeEvents(999)).toEqual([]);
    expect(b.takeEvents(1000)).toEqual([{ type: 'gameOver' }]);
    expect(b.takeEvents(1040)).toEqual([]);
    expect(b.takeEvents(5000)).toEqual([{ type: 'levelComplete' }]);
    expect(b.takeEvents(9000)).toEqual([]);
  });

  it('keeps a bounded history and can be cleared', () => {
    const b = new SnapshotBuffer();
    for (let i = 0; i < 100; i++) b.push(snap(i, []), i * 50);
    expect(b.size).toBeLessThanOrEqual(30);
    b.clear();
    expect(b.sample(0)).toBeNull();
    expect(b.latest).toBeNull();
  });
});
