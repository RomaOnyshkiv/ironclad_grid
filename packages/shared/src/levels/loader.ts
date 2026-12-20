import {
  BASE_CELL,
  ENEMIES_PER_STAGE,
  ENEMY_SPAWN_CELLS,
  GRID_CELLS,
  PLAYER_SPAWN_CELLS,
  type CellPos,
} from '../constants.ts';
import { ENEMY_TYPES, type EnemyType } from '../types.ts';

export const Tile = {
  EMPTY: 0,
  BRICK: 1,
  STEEL: 2,
  WATER: 3,
  BUSH: 4,
  BASE: 5,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

/** Character legend used in level JSON rows. */
const LEGEND: Record<string, Tile> = {
  '.': Tile.EMPTY,
  '#': Tile.BRICK,
  '@': Tile.STEEL,
  '~': Tile.WATER,
  '%': Tile.BUSH,
  H: Tile.BASE,
};

export interface Level {
  name: string;
  /** Row-major GRID_CELLS × GRID_CELLS tiles. */
  tiles: Tile[];
  /** Enemy types in spawn order. */
  waves: EnemyType[];
}

export class LevelValidationError extends Error {
  readonly problems: string[];

  constructor(problems: string[]) {
    super(`Invalid level:\n- ${problems.join('\n- ')}`);
    this.name = 'LevelValidationError';
    this.problems = problems;
  }
}

/** Reads a tile; anything outside the arena counts as indestructible steel. */
export function tileAt(tiles: readonly Tile[], x: number, y: number): Tile {
  if (x < 0 || y < 0 || x >= GRID_CELLS || y >= GRID_CELLS) return Tile.STEEL;
  return tiles[y * GRID_CELLS + x] ?? Tile.STEEL;
}

/** Validates raw level JSON and converts it to a Level, or throws LevelValidationError. */
export function parseLevel(raw: unknown): Level {
  if (typeof raw !== 'object' || raw === null) {
    throw new LevelValidationError(['level must be an object']);
  }
  const { name, rows, waves } = raw as Record<string, unknown>;
  const problems: string[] = [];

  if (typeof name !== 'string' || name.trim() === '')
    problems.push('name must be a non-empty string');

  const tiles = parseRows(rows, problems);
  if (tiles) checkLayout(tiles, problems);

  const parsedWaves = parseWaves(waves, problems);

  if (problems.length > 0 || !tiles || !parsedWaves) throw new LevelValidationError(problems);
  return { name: name as string, tiles, waves: parsedWaves };
}

function parseRows(rows: unknown, problems: string[]): Tile[] | null {
  if (!Array.isArray(rows) || rows.length !== GRID_CELLS) {
    problems.push(`rows must be an array of ${GRID_CELLS} rows`);
    return null;
  }
  const tiles: Tile[] = [];
  rows.forEach((row: unknown, y) => {
    if (typeof row !== 'string' || row.length !== GRID_CELLS) {
      problems.push(`row ${y} must be a string of ${GRID_CELLS} characters`);
      return;
    }
    for (const [x, ch] of [...row].entries()) {
      const tile = LEGEND[ch];
      if (tile === undefined) {
        problems.push(`unknown tile '${ch}' at (${x},${y})`);
        tiles.push(Tile.EMPTY);
      } else {
        tiles.push(tile);
      }
    }
  });
  return tiles.length === GRID_CELLS * GRID_CELLS ? tiles : null;
}

function checkLayout(tiles: Tile[], problems: string[]): void {
  const baseCells = new Set(areaCells(BASE_CELL).map(([x, y]) => y * GRID_CELLS + x));
  tiles.forEach((tile, i) => {
    const isBaseArea = baseCells.has(i);
    if (isBaseArea && tile !== Tile.BASE) {
      problems.push(`base must occupy cells (${BASE_CELL.x},${BASE_CELL.y}) to (+1,+1)`);
    } else if (!isBaseArea && tile === Tile.BASE) {
      problems.push(`base tile outside the base area at index ${i}`);
    }
  });

  ENEMY_SPAWN_CELLS.forEach((spawn, i) =>
    checkSpawn(tiles, spawn, `enemy spawn ${i + 1}`, problems),
  );
  for (const [slot, spawn] of Object.entries(PLAYER_SPAWN_CELLS)) {
    checkSpawn(tiles, spawn, `${slot} spawn`, problems);
  }
}

function checkSpawn(tiles: Tile[], spawn: CellPos, label: string, problems: string[]): void {
  const blocked = areaCells(spawn).some(([x, y]) => {
    const tile = tileAt(tiles, x, y);
    return tile !== Tile.EMPTY && tile !== Tile.BUSH;
  });
  if (blocked) problems.push(`${label} at (${spawn.x},${spawn.y}) must be empty or bush`);
}

function parseWaves(waves: unknown, problems: string[]): EnemyType[] | null {
  if (!Array.isArray(waves) || waves.length !== ENEMIES_PER_STAGE) {
    problems.push(`waves must list exactly ${ENEMIES_PER_STAGE} enemies`);
    return null;
  }
  const unknown = waves.filter((w) => !ENEMY_TYPES.includes(w as EnemyType));
  if (unknown.length > 0) {
    problems.push(`unknown enemy types in waves: ${unknown.map(String).join(', ')}`);
    return null;
  }
  return waves as EnemyType[];
}

function areaCells(pos: CellPos): [number, number][] {
  return [
    [pos.x, pos.y],
    [pos.x + 1, pos.y],
    [pos.x, pos.y + 1],
    [pos.x + 1, pos.y + 1],
  ];
}
