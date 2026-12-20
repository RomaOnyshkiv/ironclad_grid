import type { Recipe } from './synth.ts';

/** All one-shot sound effects. Original, synthesized recipes. */
export const ONE_SHOTS = {
  fire: [
    { wave: 'square', start: 0, dur: 0.09, f0: 880, f1: 220, vol: 0.22 },
    { wave: 'noise', start: 0, dur: 0.04, f0: 0, f1: 0, vol: 0.15, lowpass: 0.5 },
  ],
  clank: [
    { wave: 'square', start: 0, dur: 0.06, f0: 1250, f1: 1050, vol: 0.12 },
    { wave: 'triangle', start: 0, dur: 0.05, f0: 2500, f1: 2400, vol: 0.12 },
  ],
  brick: [
    { wave: 'noise', start: 0, dur: 0.14, f0: 0, f1: 0, vol: 0.35, lowpass: 0.25 },
    { wave: 'square', start: 0, dur: 0.08, f0: 140, f1: 60, vol: 0.12 },
  ],
  armor: [
    { wave: 'triangle', start: 0, dur: 0.1, f0: 620, f1: 480, vol: 0.3 },
    { wave: 'square', start: 0.02, dur: 0.06, f0: 310, f1: 300, vol: 0.1 },
  ],
  enemyBoom: [
    { wave: 'noise', start: 0, dur: 0.4, f0: 0, f1: 0, vol: 0.5, lowpass: 0.18 },
    { wave: 'sine', start: 0, dur: 0.3, f0: 110, f1: 40, vol: 0.4 },
  ],
  playerBoom: [
    { wave: 'noise', start: 0, dur: 0.7, f0: 0, f1: 0, vol: 0.55, lowpass: 0.12 },
    { wave: 'saw', start: 0, dur: 0.55, f0: 220, f1: 40, vol: 0.18 },
  ],
  baseBoom: [
    { wave: 'noise', start: 0, dur: 1.3, f0: 0, f1: 0, vol: 0.7, lowpass: 0.08 },
    { wave: 'sine', start: 0, dur: 1.1, f0: 70, f1: 28, vol: 0.6 },
    { wave: 'saw', start: 0.1, dur: 0.6, f0: 160, f1: 50, vol: 0.12 },
  ],
  sparkle: [
    { wave: 'sine', start: 0, dur: 0.18, f0: 1200, f1: 2600, vol: 0.1 },
    { wave: 'sine', start: 0.06, dur: 0.14, f0: 1800, f1: 3000, vol: 0.06 },
  ],
  spawn: [
    { wave: 'triangle', start: 0, dur: 0.07, f0: 440, f1: 440, vol: 0.25 },
    { wave: 'triangle', start: 0.06, dur: 0.07, f0: 660, f1: 660, vol: 0.25 },
    { wave: 'triangle', start: 0.12, dur: 0.1, f0: 880, f1: 880, vol: 0.25 },
  ],
  chime: [
    { wave: 'sine', start: 0, dur: 0.18, f0: 660, f1: 660, vol: 0.3 },
    { wave: 'sine', start: 0.12, dur: 0.3, f0: 990, f1: 990, vol: 0.3 },
  ],
  alert: [
    { wave: 'square', start: 0, dur: 0.12, f0: 440, f1: 440, vol: 0.14 },
    { wave: 'square', start: 0.15, dur: 0.12, f0: 330, f1: 330, vol: 0.14 },
    { wave: 'square', start: 0.3, dur: 0.12, f0: 440, f1: 440, vol: 0.14 },
    { wave: 'square', start: 0.45, dur: 0.16, f0: 330, f1: 330, vol: 0.14 },
  ],
  menuMove: [{ wave: 'square', start: 0, dur: 0.035, f0: 660, f1: 660, vol: 0.08 }],
  menuConfirm: [{ wave: 'square', start: 0, dur: 0.1, f0: 660, f1: 1000, vol: 0.12 }],
} satisfies Record<string, Recipe>;

export type OneShot = keyof typeof ONE_SHOTS;
