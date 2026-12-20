import { describe, expect, it } from 'vitest';
import { GAME_TITLE } from '../src/index.ts';

describe('shared package', () => {
  it('exposes the game title', () => {
    expect(GAME_TITLE).toBe('Ironclad Grid');
  });
});
