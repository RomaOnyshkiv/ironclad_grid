/**
 * mulberry32: a tiny, fast, well-distributed 32-bit PRNG. The state lives in the world
 * (as `rng`) so the simulation is reproducible from its seed.
 */
export function random(holder: { rng: number }): number {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Uniform integer in [min, max]. */
export function randomInt(holder: { rng: number }, min: number, max: number): number {
  return min + Math.floor(random(holder) * (max - min + 1));
}

export function pick<T>(holder: { rng: number }, items: readonly T[]): T {
  const item = items[Math.floor(random(holder) * items.length)];
  if (item === undefined) throw new Error('pick from empty list');
  return item;
}
