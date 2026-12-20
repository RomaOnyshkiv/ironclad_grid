import { describe, expect, it } from 'vitest';
import { LEVELS } from '../src/levels/index.ts';
import { Tile } from '../src/levels/loader.ts';
import { decodeTiles, encodeTiles } from '../src/protocol/tiles.ts';

describe('tile run-length encoding', () => {
  it('round-trips a real level', () => {
    const tiles = LEVELS[0]!.tiles;
    expect(decodeTiles(encodeTiles(tiles))).toEqual(tiles);
  });

  it('is much smaller than the raw grid for typical levels', () => {
    const tiles = LEVELS[0]!.tiles;
    expect(encodeTiles(tiles).length).toBeLessThan(tiles.length);
  });

  it('encodes runs as [tile, count] pairs', () => {
    expect(encodeTiles([Tile.EMPTY, Tile.EMPTY, Tile.BRICK])).toEqual([0, 2, 1, 1]);
    expect(encodeTiles([])).toEqual([]);
  });

  it('rejects malformed input when decoding', () => {
    expect(() => decodeTiles([1])).toThrow();
    expect(() => decodeTiles([9, 1])).toThrow();
    expect(() => decodeTiles([1, 0])).toThrow();
  });
});
