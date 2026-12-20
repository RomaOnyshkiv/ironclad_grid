import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { createPhotoStore, MAX_PHOTO_BYTES, PNG_SIGNATURE } from '../src/userPhotos.ts';

export const fakePng = (size = 64) => Buffer.concat([PNG_SIGNATURE, Buffer.alloc(size)]);

let dir: string;
let outside: string;

beforeAll(() => {
  const root = mkdtempSync(join(tmpdir(), 'ironclad-photos-'));
  dir = join(root, 'user_photo');
  mkdirSync(dir);
  outside = join(root, 'outside.png');
  writeFileSync(outside, fakePng());
  writeFileSync(join(dir, 'Roma.png'), fakePng());
  writeFileSync(join(dir, 'ann.PNG'), fakePng());
  writeFileSync(join(dir, 'Big Tank.png'), fakePng());
  writeFileSync(join(dir, 'Fake.png'), Buffer.from('GIF89a not a png'));
  writeFileSync(join(dir, 'Huge.png'), fakePng(MAX_PHOTO_BYTES));
  writeFileSync(join(dir, 'Notes.txt'), 'hello');
  mkdirSync(join(dir, 'Folder.png'));
  symlinkSync(outside, join(dir, 'Sneaky.png'));
});

describe('photo store', () => {
  it('finds <name>.png exactly', () => {
    const store = createPhotoStore(dir);
    expect(store.has('Roma')).toBe(true);
    expect(store.find('Roma')).toBe(join(dir, 'Roma.png'));
    expect(store.find('Big Tank')).toBe(join(dir, 'Big Tank.png'));
  });

  it('falls back to a case-insensitive match', () => {
    const store = createPhotoStore(dir);
    expect(store.find('ROMA')).toBe(join(dir, 'Roma.png'));
    expect(store.find('Ann')).toBe(join(dir, 'ann.PNG'));
  });

  it.each([
    ['missing photo', 'Nobody'],
    ['not a PNG', 'Fake'],
    ['over 2 MB', 'Huge'],
    ['a directory', 'Folder'],
    ['a symlink (could point outside the folder)', 'Sneaky'],
    ['another extension', 'Notes'],
    ['an invalid name', '../outside'],
    ['an absolute path', '/etc/passwd'],
    ['an empty name', ''],
  ])('ignores %s', (_label, name) => {
    expect(createPhotoStore(dir).find(name)).toBeNull();
  });

  it('treats a missing folder as empty', () => {
    expect(createPhotoStore(join(dir, 'nope')).has('Roma')).toBe(false);
  });
});
