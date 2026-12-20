import { JINGLES, type Jingle } from './jingles.ts';
import { ONE_SHOTS, type OneShot } from './sounds.ts';
import { render } from './synth.ts';

export interface AudioLike {
  readonly sampleRate: number;
  readonly currentTime: number;
  readonly state: string;
  readonly destination: AudioNode;
  resume(): Promise<void>;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): AudioBufferSourceNode;
  createGain(): GainNode;
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const MUTE_KEY = 'ironclad.muted';

/**
 * Plays synthesized sounds through Web Audio. Browsers only allow audio after a user
 * gesture, so buffers are built on the first `unlock()` (called on key press / click).
 */
export class Sfx {
  private ctx: AudioLike | null = null;
  private master: GainNode | null = null;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly createContext: () => AudioLike;
  private readonly store: KeyValueStore;
  private mutedValue: boolean;

  constructor(createContext: () => AudioLike, store: KeyValueStore) {
    this.createContext = createContext;
    this.store = store;
    this.mutedValue = store.getItem(MUTE_KEY) === '1';
  }

  get muted(): boolean {
    return this.mutedValue;
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  /** The audio context (after unlock), for loops and jingles. */
  get context(): AudioLike | null {
    return this.ctx;
  }

  get output(): GainNode | null {
    return this.master;
  }

  unlock(): void {
    if (!this.ctx) {
      const ctx = this.createContext();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.mutedValue ? 0 : 1;
      this.master.connect(ctx.destination);
      for (const [name, recipe] of Object.entries({ ...ONE_SHOTS, ...JINGLES })) {
        this.buffers.set(name, this.toBuffer(render(recipe, ctx.sampleRate)));
      }
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toBuffer(samples: Float32Array): AudioBuffer {
    if (!this.ctx) throw new Error('audio not unlocked');
    const buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  }

  play(name: OneShot | Jingle): void {
    if (this.mutedValue || !this.ctx || !this.master) return;
    const buffer = this.buffers.get(name);
    if (!buffer) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.start();
  }

  toggleMute(): boolean {
    this.mutedValue = !this.mutedValue;
    this.store.setItem(MUTE_KEY, this.mutedValue ? '1' : '0');
    if (this.master) this.master.gain.value = this.mutedValue ? 0 : 1;
    return this.mutedValue;
  }
}
