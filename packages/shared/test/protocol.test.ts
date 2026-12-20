import { describe, expect, it } from 'vitest';
import { MAX_MESSAGE_CHARS, parseClientMessage } from '../src/protocol/guards.ts';

const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));

describe('parseClientMessage', () => {
  describe('join', () => {
    const valid = { type: 'join', name: 'Roma', secret: 'abcd', skin: 'classic' };

    it('accepts a valid join and returns only known fields', () => {
      expect(parse({ ...valid, extra: 'x', __proto__: { evil: 1 } })).toEqual(valid);
    });

    it('accepts names with spaces, underscores and dashes up to 16 chars', () => {
      expect(parse({ ...valid, name: 'Big_Tank-01 x' })).not.toBeNull();
      expect(parse({ ...valid, name: 'a'.repeat(16) })).not.toBeNull();
      expect(parse({ ...valid, skin: 'photo' })).not.toBeNull();
    });

    it.each([
      ['empty name', { name: '' }],
      ['too long name', { name: 'a'.repeat(17) }],
      ['path chars in name', { name: '../etc' }],
      ['slash in name', { name: 'a/b' }],
      ['leading space', { name: ' Roma' }],
      ['trailing space', { name: 'Roma ' }],
      ['non-string name', { name: 42 }],
      ['short secret', { secret: 'abc' }],
      ['long secret', { secret: 'a'.repeat(33) }],
      ['control char in secret', { secret: 'abc\u0000d' }],
      ['unknown skin', { skin: 'gold' }],
      ['missing skin', { skin: undefined }],
    ])('rejects %s', (_label, override) => {
      expect(parse({ ...valid, ...override })).toBeNull();
    });
  });

  describe('configure', () => {
    it.each([
      [1, 3],
      [2, 5],
      [2, 'unlimited'],
    ])('accepts mode %s with lives %s', (mode, lives) => {
      expect(parse({ type: 'configure', mode, lives })).toEqual({ type: 'configure', mode, lives });
    });

    it.each([
      [3, 3],
      [0, 3],
      ['1', 3],
      [1, 4],
      [1, 'infinite'],
      [1, null],
    ])('rejects mode %s with lives %s', (mode, lives) => {
      expect(parse({ type: 'configure', mode, lives })).toBeNull();
    });
  });

  describe('input', () => {
    it('accepts direction or null, and a fire flag', () => {
      expect(parse({ type: 'input', seq: 0, dir: 'up', fire: true })).toEqual({
        type: 'input',
        seq: 0,
        dir: 'up',
        fire: true,
      });
      expect(parse({ type: 'input', seq: 7, dir: null, fire: false })).not.toBeNull();
    });

    it.each([
      ['negative seq', { seq: -1 }],
      ['fractional seq', { seq: 1.5 }],
      ['huge seq', { seq: Number.MAX_SAFE_INTEGER + 2 }],
      ['bad dir', { dir: 'north' }],
      ['missing dir', { dir: undefined }],
      ['non-boolean fire', { fire: 1 }],
    ])('rejects %s', (_label, override) => {
      expect(parse({ type: 'input', seq: 1, dir: 'up', fire: false, ...override })).toBeNull();
    });
  });

  it('accepts playAgain', () => {
    expect(parse({ type: 'playAgain' })).toEqual({ type: 'playAgain' });
  });

  it.each([
    ['not JSON', '{nope'],
    ['JSON null', 'null'],
    ['JSON array', '[]'],
    ['JSON string', '"join"'],
    ['unknown type', JSON.stringify({ type: 'hack' })],
    ['missing type', JSON.stringify({ name: 'x' })],
    ['oversized', JSON.stringify({ type: 'playAgain', pad: 'x'.repeat(MAX_MESSAGE_CHARS) })],
  ])('rejects %s', (_label, raw) => {
    expect(parseClientMessage(raw)).toBeNull();
  });
});
