import { Tile } from '../levels/loader.ts';

const VALID_TILES = new Set<number>(Object.values(Tile));

/** Run-length encodes tiles as a flat [tile, count, tile, count, …] array. */
export function encodeTiles(tiles: readonly Tile[]): number[] {
  const out: number[] = [];
  let i = 0;
  while (i < tiles.length) {
    const tile = tiles[i] as Tile;
    let count = 1;
    while (tiles[i + count] === tile) count++;
    out.push(tile, count);
    i += count;
  }
  return out;
}

export function decodeTiles(encoded: readonly number[]): Tile[] {
  if (encoded.length % 2 !== 0) throw new Error('tile runs must come in pairs');
  const tiles: Tile[] = [];
  for (let i = 0; i < encoded.length; i += 2) {
    const tile = encoded[i] as number;
    const count = encoded[i + 1] as number;
    if (!VALID_TILES.has(tile)) throw new Error(`unknown tile ${tile}`);
    if (!Number.isInteger(count) || count < 1) throw new Error(`bad run length ${count}`);
    for (let n = 0; n < count; n++) tiles.push(tile as Tile);
  }
  return tiles;
}
