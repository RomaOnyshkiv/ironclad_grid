import type { SnapshotTank } from '@ironclad/shared';
import { describe, expect, it, vi } from 'vitest';
import { jinglesFor } from '../src/audio/events.ts';
import { JINGLES, noteHz } from '../src/audio/jingles.ts';
import { EngineLoops, LOOPS, loopTargets, renderLoop } from '../src/audio/loops.ts';
import { Sfx, type AudioLike } from '../src/audio/sfx.ts';
import { render } from '../src/audio/synth.ts';
import type { RenderFrame } from '../src/net/snapshotBuffer.ts';

const RATE = 22050;

describe('engine loops', () => {
  it.each(Object.entries(LOOPS))(
    '%s repeats seamlessly (no jump at the loop point)',
    (_n, spec) => {
      const out = renderLoop(spec, RATE);
      let maxStep = 0;
      for (let i = 1; i < out.length; i++)
        maxStep = Math.max(maxStep, Math.abs(out[i]! - out[i - 1]!));
      const boundary = Math.abs(out[0]! - out[out.length - 1]!);
      expect(boundary).toBeLessThanOrEqual(maxStep * 1.5);
    },
  );

  it('refuses specs that cannot loop cleanly', () => {
    expect(() => renderLoop({ hz: 61, wobbleHz: 6, seconds: 0.5, vol: 0.1 }, RATE)).toThrow(/loop/);
  });

  const tank = (over: Partial<SnapshotTank>): SnapshotTank => ({
    id: 1,
    side: 'player',
    slot: 'P1',
    enemyType: null,
    x: 0,
    y: 0,
    dir: 'up',
    moving: false,
    shielded: false,
    hp: 1,
    ...over,
  });
  const frame = (tanks: SnapshotTank[]) => ({ tanks }) as unknown as RenderFrame;

  it('runs the player engine only while your own tank moves', () => {
    expect(loopTargets(null, 'P1')).toEqual({ playerEngine: false, enemyEngine: false });
    expect(loopTargets(frame([tank({ moving: true })]), 'P1').playerEngine).toBe(true);
    expect(loopTargets(frame([tank({ moving: true })]), 'P2').playerEngine).toBe(false);
    expect(loopTargets(frame([tank({ moving: false })]), 'P1').playerEngine).toBe(false);
  });

  it('runs the enemy engine while any enemy moves', () => {
    const enemy = tank({ side: 'enemy', slot: null, enemyType: 'scout', moving: true });
    expect(loopTargets(frame([enemy]), 'P1')).toEqual({ playerEngine: false, enemyEngine: true });
  });

  it('fades loops in and out only when their state changes', () => {
    const gains: { setTargetAtTime: ReturnType<typeof vi.fn> }[] = [];
    const ctx = {
      sampleRate: RATE,
      currentTime: 5,
      state: 'running',
      destination: {} as AudioNode,
      resume: async () => {},
      createBuffer: (_c: number, length: number) =>
        ({ getChannelData: () => new Float32Array(length) }) as unknown as AudioBuffer,
      createBufferSource: () =>
        ({
          connect: vi.fn(),
          start: vi.fn(),
          loop: false,
          buffer: null,
        }) as unknown as AudioBufferSourceNode,
      createGain: () => {
        const g = { gain: { value: 1, setTargetAtTime: vi.fn() }, connect: vi.fn() };
        gains.push(g.gain);
        return g as unknown as GainNode;
      },
    } satisfies AudioLike;
    const sfx = new Sfx(() => ctx, { getItem: () => null, setItem: () => {} });
    const loops = new EngineLoops(sfx);
    loops.update({ playerEngine: true, enemyEngine: false }); // not unlocked: no-op
    expect(gains).toHaveLength(0);

    sfx.unlock();
    loops.update({ playerEngine: true, enemyEngine: false });
    const [, player, enemy] = gains; // [master, playerEngine, enemyEngine]
    expect(player!.setTargetAtTime).toHaveBeenCalledWith(LOOPS.playerEngine.vol, 5, 0.03);
    expect(enemy!.setTargetAtTime).not.toHaveBeenCalled();

    loops.update({ playerEngine: true, enemyEngine: false });
    expect(player!.setTargetAtTime).toHaveBeenCalledTimes(1);
    loops.update({ playerEngine: false, enemyEngine: false });
    expect(player!.setTargetAtTime).toHaveBeenLastCalledWith(0, 5, 0.03);
  });
});

describe('jingles', () => {
  it('converts note names to frequencies', () => {
    expect(noteHz('A4')).toBeCloseTo(440);
    expect(noteHz('C5')).toBeCloseTo(523.25, 1);
    expect(noteHz('A#3')).toBeCloseTo(233.08, 1);
    expect(() => noteHz('H2')).toThrow();
  });

  it.each(Object.keys(JINGLES))('%s renders to a short, audible tune', (name) => {
    const out = render(JINGLES[name as keyof typeof JINGLES], RATE);
    expect(out.length / RATE).toBeGreaterThan(0.4);
    expect(out.length / RATE).toBeLessThan(2.5);
    expect(Math.max(...out.map(Math.abs))).toBeGreaterThan(0.05);
  });

  it('plays the stage-clear tune when a level completes', () => {
    expect(jinglesFor([{ type: 'levelComplete' }])).toEqual(['stageClear']);
    expect(jinglesFor([{ type: 'gameOver' }])).toEqual([]);
  });
});
