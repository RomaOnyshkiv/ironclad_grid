import level1 from './level1.json' with { type: 'json' };
import { parseLevel, type Level } from './loader.ts';

/** All stages in play order, validated at load time. */
export const LEVELS: readonly Level[] = [level1].map((raw) => parseLevel(raw));

export { LevelValidationError, parseLevel, Tile, tileAt, type Level } from './loader.ts';
