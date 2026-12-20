import { describe, expect, it } from 'vitest';
import { GameLoop, SNAPSHOT_MS, type LoopTimers } from '../src/gameLoop.ts';

function fakeTimers() {
  let time = 0;
  let callback: (() => void) | null = null;
  const timers: LoopTimers = {
    now: () => time,
    setInterval: (cb) => {
      callback = cb;
      return 1;
    },
    clearInterval: () => {
      callback = null;
    },
  };
  return {
    timers,
    advance(ms: number, step = 5) {
      for (let t = 0; t < ms; t += step) {
        time += step;
        callback?.();
      }
    },
    get running() {
      return callback !== null;
    },
  };
}

function counter() {
  const c = { ticks: 0, snapshots: 0 };
  return {
    c,
    target: { tick: () => c.ticks++, broadcastSnapshot: () => c.snapshots++ },
  };
}

describe('GameLoop', () => {
  it('runs 30 ticks and 20 snapshots per second of real time', () => {
    const t = fakeTimers();
    const { c, target } = counter();
    const loop = new GameLoop(target, t.timers);
    loop.start();
    t.advance(1000);
    expect(c.ticks).toBe(30); // TICK_HZ
    expect(c.snapshots).toBe(1000 / SNAPSHOT_MS);
  });

  it('keeps game speed despite irregular pulses', () => {
    const t = fakeTimers();
    const { c, target } = counter();
    new GameLoop(target, t.timers).start();
    t.advance(1000, 37);
    expect(c.ticks).toBeGreaterThanOrEqual(29);
    expect(c.ticks).toBeLessThanOrEqual(31);
  });

  it('caps catch-up after a long stall', () => {
    const t = fakeTimers();
    const { c, target } = counter();
    new GameLoop(target, t.timers).start();
    t.advance(5000, 5000);
    expect(c.ticks).toBe(5);
  });

  it('stops pulsing after stop(), and start() is idempotent', () => {
    const t = fakeTimers();
    const { target } = counter();
    const loop = new GameLoop(target, t.timers);
    loop.start();
    loop.start();
    loop.stop();
    loop.stop();
    expect(t.running).toBe(false);
  });
});
