/** A tiny offline synthesizer: renders recipes to mono sample arrays. Pure and deterministic. */

export type Wave = 'square' | 'triangle' | 'sine' | 'saw' | 'noise';

export interface Segment {
  wave: Wave;
  /** Start offset and length, seconds. */
  start: number;
  dur: number;
  /** Frequency sweep, Hz (ignored for noise). */
  f0: number;
  f1: number;
  vol: number;
  /** One-pole low-pass amount 0..1 (1 = unfiltered). Useful to soften noise. */
  lowpass?: number;
}

export type Recipe = Segment[];

const ATTACK_S = 0.003;

export function render(recipe: Recipe, sampleRate: number, seed = 1): Float32Array {
  const seconds = Math.max(...recipe.map((s) => s.start + s.dur));
  // The epsilon absorbs float error, e.g. (0.1 + 0.2) × 22050 = 6615.000…1.
  const length = Math.ceil(seconds * sampleRate - 1e-6);
  const out = new Float32Array(length);
  let rng = seed >>> 0;
  const noise = () => {
    // xorshift32: deterministic noise so renders are reproducible.
    rng ^= rng << 13;
    rng ^= rng >>> 17;
    rng ^= rng << 5;
    return ((rng >>> 0) / 4294967296) * 2 - 1;
  };

  for (const seg of recipe) {
    const first = Math.floor(seg.start * sampleRate);
    const count = Math.floor(seg.dur * sampleRate);
    let phase = 0;
    let filtered = 0;
    const alpha = seg.lowpass ?? 1;
    for (let i = 0; i < count && first + i < length; i++) {
      const t = i / sampleRate;
      const progress = i / count;
      const freq = seg.f0 + (seg.f1 - seg.f0) * progress;
      phase = (phase + freq / sampleRate) % 1;
      let v: number;
      switch (seg.wave) {
        case 'square':
          v = phase < 0.5 ? 1 : -1;
          break;
        case 'triangle':
          v = 1 - 4 * Math.abs(phase - 0.5);
          break;
        case 'sine':
          v = Math.sin(phase * 2 * Math.PI);
          break;
        case 'saw':
          v = 2 * phase - 1;
          break;
        case 'noise':
          v = noise();
          break;
      }
      filtered += alpha * (v - filtered);
      // Short linear attack, then a quadratic decay that reaches exactly 0: no clicks.
      const env = Math.min(1, t / ATTACK_S) * (1 - progress) ** 2;
      out[first + i] = (out[first + i] ?? 0) + filtered * seg.vol * env;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i] ?? 0));
  return out;
}
