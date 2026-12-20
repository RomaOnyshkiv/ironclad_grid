import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { centerCrop, PhotoProbe, photoUrl } from '../src/render/photoSkin.ts';

describe('photoUrl', () => {
  it('encodes the name as one path segment', () => {
    expect(photoUrl('Big Tank')).toBe('/user-photo/Big%20Tank');
    expect(photoUrl('a/b')).toBe('/user-photo/a%2Fb');
  });
});

describe('centerCrop', () => {
  it('takes the largest centered square', () => {
    expect(centerCrop(400, 300)).toEqual({ sx: 50, sy: 0, size: 300 });
    expect(centerCrop(300, 500)).toEqual({ sx: 0, sy: 100, size: 300 });
    expect(centerCrop(64, 64)).toEqual({ sx: 0, sy: 0, size: 64 });
  });
});

describe('PhotoProbe', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('checks the server once typing pauses', async () => {
    const check = vi.fn(async () => true);
    const results: [string, boolean][] = [];
    const probe = new PhotoProbe(check, (n, ok) => results.push([n, ok]), 300);
    probe.update('R');
    probe.update('Ro');
    probe.update('Roma');
    await vi.advanceTimersByTimeAsync(299);
    expect(check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith('Roma');
    expect(results).toEqual([['Roma', true]]);
  });

  it('reports invalid names as unavailable without asking the server', async () => {
    const check = vi.fn(async () => true);
    const results: [string, boolean][] = [];
    new PhotoProbe(check, (n, ok) => results.push([n, ok]), 300).update('../x');
    await vi.advanceTimersByTimeAsync(500);
    expect(check).not.toHaveBeenCalled();
    expect(results).toEqual([['../x', false]]);
  });

  it('ignores a slow answer for a name that has since changed', async () => {
    let resolveFirst: (v: boolean) => void = () => {};
    const check = vi
      .fn<(name: string) => Promise<boolean>>()
      .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
      .mockImplementationOnce(async () => false);
    const results: [string, boolean][] = [];
    const probe = new PhotoProbe(check, (n, ok) => results.push([n, ok]), 300);
    probe.update('Roma');
    await vi.advanceTimersByTimeAsync(300);
    probe.update('Ann');
    await vi.advanceTimersByTimeAsync(300);
    resolveFirst(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(results).toEqual([['Ann', false]]);
  });

  it('treats network errors as "no photo"', async () => {
    const results: [string, boolean][] = [];
    const probe = new PhotoProbe(
      async () => {
        throw new Error('offline');
      },
      (n, ok) => results.push([n, ok]),
      300,
    );
    probe.update('Roma');
    await vi.advanceTimersByTimeAsync(300);
    expect(results).toEqual([['Roma', false]]);
  });
});
