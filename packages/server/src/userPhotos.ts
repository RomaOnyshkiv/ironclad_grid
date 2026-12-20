import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { isValidName } from '@ironclad/shared';
import type { PhotoLookup } from './ports.ts';

export const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export interface PhotoStore extends PhotoLookup {
  /** Absolute path of the player's photo, or null if there is no acceptable one. */
  find(name: string): string | null;
}

/**
 * Looks up `user_photo/<name>.png`. The name is never joined into a path: the folder is
 * listed and file names are compared, exact match first, then case-insensitive. Only
 * regular files (not symlinks) with a PNG signature and at most 2 MB are accepted.
 * The folder is read on every lookup, so added or replaced photos apply immediately.
 */
export function createPhotoStore(dir: string): PhotoStore {
  const find = (name: string): string | null => {
    if (!isValidName(name)) return null;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return null; // folder missing or unreadable: no photos
    }
    const wanted = `${name}.png`;
    const match =
      entries.find((f) => f === wanted) ??
      entries.find((f) => f.toLowerCase() === wanted.toLowerCase());
    if (!match) return null;
    const path = join(dir, match);
    return isAcceptablePng(path) ? path : null;
  };
  return { find, has: (name) => find(name) !== null };
}

function isAcceptablePng(path: string): boolean {
  try {
    const info = lstatSync(path);
    if (!info.isFile() || info.size > MAX_PHOTO_BYTES || info.size < PNG_SIGNATURE.length) {
      return false;
    }
    const fd = openSync(path, 'r');
    try {
      const head = Buffer.alloc(PNG_SIGNATURE.length);
      readSync(fd, head, 0, head.length, 0);
      return head.equals(PNG_SIGNATURE);
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}
