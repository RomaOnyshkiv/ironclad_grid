import { describe, expect, it } from 'vitest';
import { GRID_CELLS } from '../src/constants.ts';
import { LEVELS } from '../src/levels/index.ts';
import { LevelValidationError, parseLevel, Tile, tileAt } from '../src/levels/loader.ts';

/** A minimal valid level: empty arena with the base in place. */
function blankRaw(): { name: string; rows: string[]; waves: string[] } {
  const rows = Array.from({ length: GRID_CELLS }, () => '.'.repeat(GRID_CELLS));
  const put = (x: number, y: number, ch: string) => {
    const row = rows[y]!;
    rows[y] = row.slice(0, x) + ch + row.slice(x + 1);
  };
  put(12, 24, 'H');
  put(13, 24, 'H');
  put(12, 25, 'H');
  put(13, 25, 'H');
  return { name: 'Test', rows, waves: Array.from({ length: 20 }, () => 'trooper') };
}

function withCell(x: number, y: number, ch: string) {
  const raw = blankRaw();
  const row = raw.rows[y]!;
  raw.rows[y] = row.slice(0, x) + ch + row.slice(x + 1);
  return raw;
}

function problemsOf(raw: unknown): string[] {
  try {
    parseLevel(raw);
  } catch (err) {
    if (err instanceof LevelValidationError) return err.problems;
    throw err;
  }
  return [];
}

describe('parseLevel', () => {
  it('parses a valid level into a flat tile array', () => {
    const raw = withCell(3, 5, '#');
    raw.rows[6] = '@~%' + raw.rows[6]!.slice(3);
    const level = parseLevel(raw);
    expect(level.name).toBe('Test');
    expect(level.tiles).toHaveLength(GRID_CELLS * GRID_CELLS);
    expect(tileAt(level.tiles, 3, 5)).toBe(Tile.BRICK);
    expect(tileAt(level.tiles, 0, 6)).toBe(Tile.STEEL);
    expect(tileAt(level.tiles, 1, 6)).toBe(Tile.WATER);
    expect(tileAt(level.tiles, 2, 6)).toBe(Tile.BUSH);
    expect(tileAt(level.tiles, 12, 24)).toBe(Tile.BASE);
    expect(tileAt(level.tiles, 0, 0)).toBe(Tile.EMPTY);
    expect(level.waves).toHaveLength(20);
  });

  it('treats out-of-range cells as steel', () => {
    const level = parseLevel(blankRaw());
    expect(tileAt(level.tiles, -1, 0)).toBe(Tile.STEEL);
    expect(tileAt(level.tiles, 0, GRID_CELLS)).toBe(Tile.STEEL);
  });

  it.each([
    ['not an object', null, /object/],
    ['missing name', { ...blankRaw(), name: '' }, /name/],
    ['wrong row count', { ...blankRaw(), rows: blankRaw().rows.slice(1) }, /26 rows/],
    ['wrong row width', { ...blankRaw(), rows: ['.', ...blankRaw().rows.slice(1)] }, /row 0/],
    ['unknown char', withCell(5, 5, 'X'), /unknown tile 'X'/],
    ['base cell missing', withCell(12, 24, '.'), /base/],
    ['extra base cell', withCell(0, 10, 'H'), /base/],
    ['blocked enemy spawn', withCell(12, 1, '#'), /enemy spawn 2/],
    ['blocked P1 spawn', withCell(9, 25, '@'), /P1 spawn/],
    ['blocked P2 spawn', withCell(16, 24, '~'), /P2 spawn/],
    ['short wave list', { ...blankRaw(), waves: ['trooper'] }, /20 enemies/],
    ['unknown enemy', { ...blankRaw(), waves: [...blankRaw().waves.slice(1), 'dragon'] }, /dragon/],
  ])('rejects %s', (_label, raw, pattern) => {
    const problems = problemsOf(raw);
    expect(problems.join('\n')).toMatch(pattern);
  });

  it('allows bushes on spawn areas', () => {
    expect(problemsOf(withCell(0, 0, '%'))).toEqual([]);
  });
});

describe('bundled levels', () => {
  it('has at least one level and all of them validate', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(1);
    for (const level of LEVELS) {
      expect(level.tiles).toHaveLength(GRID_CELLS * GRID_CELLS);
    }
  });

  it('rings the base with bricks in every level', () => {
    for (const level of LEVELS) {
      for (const [x, y] of [
        [11, 23],
        [12, 23],
        [13, 23],
        [14, 23],
        [11, 24],
        [14, 24],
        [11, 25],
        [14, 25],
      ] as const) {
        expect(tileAt(level.tiles, x, y), `${level.name} (${x},${y})`).toBe(Tile.BRICK);
      }
    }
  });
});

describe('stage design', () => {
  it('ships three stages with distinct names', () => {
    expect(LEVELS.map((l) => l.name)).toEqual(['Crossroads', 'Waterworks', 'Iron Maze']);
  });

  it('gets harder: later stages bring more gunners and juggernauts', () => {
    const heavy = LEVELS.map(
      (l) => l.waves.filter((w) => w === 'gunner' || w === 'juggernaut').length,
    );
    expect(heavy[1]!).toBeGreaterThan(heavy[0]!);
    expect(heavy[2]!).toBeGreaterThan(heavy[1]!);
  });

  /**
   * Breadth-first search over cell-aligned tank positions (2×2 cells). Brick counts as
   * passable because it can be shot away; steel and water cannot.
   */
  function reachable(level: (typeof LEVELS)[number], from: [number, number]): Set<string> {
    const solid = (x: number, y: number) => {
      const t = tileAt(level.tiles, x, y);
      return t === Tile.STEEL || t === Tile.WATER;
    };
    const fits = (x: number, y: number) =>
      x >= 0 &&
      y >= 0 &&
      x <= GRID_CELLS - 2 &&
      y <= GRID_CELLS - 2 &&
      !solid(x, y) &&
      !solid(x + 1, y) &&
      !solid(x, y + 1) &&
      !solid(x + 1, y + 1);
    const seen = new Set([from.join(',')]);
    const queue = [from];
    while (queue.length > 0) {
      const [x, y] = queue.shift()!;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as [number, number][]) {
        const key = `${nx},${ny}`;
        if (!seen.has(key) && fits(nx, ny)) {
          seen.add(key);
          queue.push([nx, ny]);
        }
      }
    }
    return seen;
  }

  it.each(LEVELS.map((l) => [l.name, l] as const))(
    '%s: every enemy spawn can reach the base, and players can leave their spawns',
    (_name, level) => {
      // Directly above the base ring: a tank here can shoot straight down into the base.
      const nearBase = '12,21';
      for (const spawn of [
        [0, 0],
        [12, 0],
        [24, 0],
      ] as [number, number][]) {
        expect(reachable(level, spawn).has(nearBase), `enemy spawn ${spawn}`).toBe(true);
      }
      for (const spawn of [
        [8, 24],
        [16, 24],
      ] as [number, number][]) {
        expect(reachable(level, spawn).size, `player spawn ${spawn}`).toBeGreaterThan(50);
      }
    },
  );
});
