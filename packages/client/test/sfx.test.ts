import { describe, expect, it, vi } from 'vitest';
import { presenceSounds, soundsFor } from '../src/audio/events.ts';
import { Sfx, type AudioLike } from '../src/audio/sfx.ts';
import { ONE_SHOTS } from '../src/audio/sounds.ts';
import { render } from '../src/audio/synth.ts';

const RATE = 22050;

describe('synth', () => {
  it('renders the requested length within [-1, 1]', () => {
    const out = render([{ wave: 'square', start: 0.1, dur: 0.2, f0: 440, f1: 440, vol: 2 }], RATE);
    expect(out.length).toBe(Math.ceil(0.3 * RATE));
    expect(Math.max(...out)).toBeLessThanOrEqual(1);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(-1);
  });

  it('is deterministic, including noise', () => {
    const recipe = ONE_SHOTS.brick;
    expect(render(recipe, RATE)).toEqual(render(recipe, RATE));
  });

  it.each(Object.keys(ONE_SHOTS))('%s is audible and fades out without a click', (name) => {
    const out = render(ONE_SHOTS[name as keyof typeof ONE_SHOTS], RATE);
    const peak = Math.max(...out.map(Math.abs));
    expect(peak).toBeGreaterThan(0.02);
    const tail = out.slice(-Math.floor(RATE * 0.005));
    expect(Math.max(...tail.map(Math.abs))).toBeLessThan(0.02);
    expect(out.length / RATE).toBeLessThan(1.5);
  });
});

describe('event → sound mapping', () => {
  it('maps simulation events to sounds, once each per batch', () => {
    expect(
      soundsFor([
        { type: 'fired', side: 'player' },
        { type: 'fired', side: 'enemy' },
        { type: 'brickHit', x: 0, y: 0 },
        { type: 'brickHit', x: 1, y: 1 },
        { type: 'bulletBlocked', x: 0, y: 0 },
        { type: 'armorHit', x: 0, y: 0 },
        { type: 'enemyDestroyed', enemyType: 'scout', slot: 'P1', x: 0, y: 0 },
        { type: 'playerDestroyed', slot: 'P2', x: 0, y: 0 },
        { type: 'baseDestroyed' },
        { type: 'enemySpawning', x: 0, y: 0 },
        { type: 'playerSpawned', slot: 'P1' },
        { type: 'gameOver' },
      ]),
    ).toEqual([
      'fire',
      'brick',
      'clank',
      'armor',
      'enemyBoom',
      'playerBoom',
      'baseBoom',
      'sparkle',
      'spawn',
    ]);
  });

  it('does not play a firing sound for enemy shots alone', () => {
    expect(soundsFor([{ type: 'fired', side: 'enemy' }])).toEqual([]);
  });

  it('alerts when a partner drops and chimes when they return', () => {
    const kills = { scout: 0, trooper: 0, gunner: 0, juggernaut: 0 };
    const p = (slot: 'P1' | 'P2', present: boolean) => ({
      slot,
      present,
      lives: 3,
      score: 0,
      alive: present,
      kills,
    });
    expect(presenceSounds(null, [p('P1', true)])).toEqual([]);
    expect(presenceSounds([p('P1', true), p('P2', true)], [p('P1', true), p('P2', false)])).toEqual(
      ['alert'],
    );
    expect(presenceSounds([p('P2', false)], [p('P2', true)])).toEqual(['chime']);
  });
});

function fakeAudio() {
  const started: AudioBuffer[] = [];
  const gain = { gain: { value: 1 }, connect: vi.fn() };
  const ctx = {
    sampleRate: RATE,
    currentTime: 0,
    state: 'suspended',
    destination: {} as AudioNode,
    resume: vi.fn(async () => {}),
    createBuffer: (_c: number, length: number) => {
      const data = new Float32Array(length);
      return { length, getChannelData: () => data } as unknown as AudioBuffer;
    },
    createBufferSource: () => {
      const src = {
        buffer: null as AudioBuffer | null,
        connect: vi.fn(),
        start: () => started.push(src.buffer!),
      };
      return src as unknown as AudioBufferSourceNode;
    },
    createGain: () => gain as unknown as GainNode,
  } satisfies AudioLike;
  return { ctx, started, gain };
}

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => (data[k] = v),
    data,
  };
}

describe('Sfx', () => {
  it('stays silent until unlocked by a user gesture', () => {
    const audio = fakeAudio();
    const sfx = new Sfx(() => audio.ctx, memoryStore());
    sfx.play('fire');
    expect(audio.started).toHaveLength(0);
    sfx.unlock();
    expect(audio.ctx.resume).toHaveBeenCalled();
    sfx.play('fire');
    expect(audio.started).toHaveLength(1);
  });

  it('toggles mute, persists it, and plays nothing while muted', () => {
    const audio = fakeAudio();
    const store = memoryStore();
    const sfx = new Sfx(() => audio.ctx, store);
    sfx.unlock();
    expect(sfx.toggleMute()).toBe(true);
    expect(store.data['ironclad.muted']).toBe('1');
    expect(audio.gain.gain.value).toBe(0);
    sfx.play('fire');
    expect(audio.started).toHaveLength(0);
    expect(new Sfx(() => audio.ctx, store).muted).toBe(true);
  });
});
