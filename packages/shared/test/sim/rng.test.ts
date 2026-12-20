import { describe, expect, it } from 'vitest';
import { random, randomInt } from '../../src/sim/rng.ts';

describe('seeded PRNG', () => {
  it('is deterministic for a seed and advances the state', () => {
    const a = { rng: 123 };
    const b = { rng: 123 };
    const seqA = Array.from({ length: 5 }, () => random(a));
    const seqB = Array.from({ length: 5 }, () => random(b));
    expect(seqA).toEqual(seqB);
    expect(new Set(seqA).size).toBe(5);
    expect(a.rng).not.toBe(123);
  });

  it('produces values in [0, 1) and differs across seeds', () => {
    const s = { rng: 1 };
    for (let i = 0; i < 1000; i++) {
      const v = random(s);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(random({ rng: 1 })).not.toBe(random({ rng: 2 }));
  });

  it('randomInt covers the inclusive range', () => {
    const s = { rng: 9 };
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) seen.add(randomInt(s, 3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });
});
