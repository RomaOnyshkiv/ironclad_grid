import type { RenderFrame } from '../net/snapshotBuffer.ts';
import type { Sfx } from './sfx.ts';

export type LoopName = 'playerEngine' | 'enemyEngine';

interface LoopSpec {
  /** Fundamental, sub-octave and wobble rates must complete whole cycles in `seconds`. */
  hz: number;
  wobbleHz: number;
  seconds: number;
  vol: number;
}

export const LOOPS: Record<LoopName, LoopSpec> = {
  playerEngine: { hz: 60, wobbleHz: 6, seconds: 0.5, vol: 0.16 },
  enemyEngine: { hz: 48, wobbleHz: 4, seconds: 0.5, vol: 0.07 },
};

/** Renders a seamlessly repeating engine rumble (whole cycles, no envelope). */
export function renderLoop(spec: LoopSpec, sampleRate: number): Float32Array {
  for (const rate of [spec.hz, spec.hz / 2, spec.wobbleHz]) {
    if (!Number.isInteger(rate * spec.seconds)) throw new Error(`${rate} Hz does not loop`);
  }
  const n = Math.round(spec.seconds * sampleRate);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sampleRate;
    const tri = 1 - 4 * Math.abs(((t * spec.hz) % 1) - 0.5);
    const sub = Math.sin(2 * Math.PI * (spec.hz / 2) * t);
    const wobble = 0.75 + 0.25 * Math.sin(2 * Math.PI * spec.wobbleHz * t);
    out[i] = (0.6 * tri + 0.4 * sub) * wobble;
  }
  return out;
}

/** Which engine sounds should be running for this frame. */
export function loopTargets(
  frame: RenderFrame | null,
  you: string | null,
): Record<LoopName, boolean> {
  if (!frame) return { playerEngine: false, enemyEngine: false };
  return {
    playerEngine: frame.tanks.some((t) => t.slot !== null && t.slot === you && t.moving),
    enemyEngine: frame.tanks.some((t) => t.side === 'enemy' && t.moving),
  };
}

const FADE_S = 0.03;

/** Keeps the engine loops running silently and fades them in/out as needed. */
export class EngineLoops {
  private readonly sfx: Sfx;
  private gains: Partial<Record<LoopName, GainNode>> = {};
  private active: Record<LoopName, boolean> = { playerEngine: false, enemyEngine: false };

  constructor(sfx: Sfx) {
    this.sfx = sfx;
  }

  update(targets: Record<LoopName, boolean>): void {
    const ctx = this.sfx.context;
    const output = this.sfx.output;
    if (!ctx || !output) return;
    for (const name of Object.keys(LOOPS) as LoopName[]) {
      let gain = this.gains[name];
      if (!gain) {
        gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(output);
        const source = ctx.createBufferSource();
        source.buffer = this.sfx.toBuffer(renderLoop(LOOPS[name], ctx.sampleRate));
        source.loop = true;
        source.connect(gain);
        source.start();
        this.gains[name] = gain;
      }
      if (targets[name] !== this.active[name]) {
        this.active[name] = targets[name];
        gain.gain.setTargetAtTime(targets[name] ? LOOPS[name].vol : 0, ctx.currentTime, FADE_S);
      }
    }
  }
}
