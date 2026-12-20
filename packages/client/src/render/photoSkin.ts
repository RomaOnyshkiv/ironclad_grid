import { isValidName } from '@ironclad/shared';

export function photoUrl(name: string): string {
  return `/user-photo/${encodeURIComponent(name)}`;
}

/** Asks the server whether a photo exists for `name` (HEAD, no body transferred). */
export async function photoExists(name: string): Promise<boolean> {
  const res = await fetch(photoUrl(name), { method: 'HEAD', cache: 'no-store' });
  return res.ok;
}

/** Largest centered square inside a w×h image. */
export function centerCrop(w: number, h: number): { sx: number; sy: number; size: number } {
  const size = Math.min(w, h);
  return { sx: Math.floor((w - size) / 2), sy: Math.floor((h - size) / 2), size };
}

/**
 * Debounced photo availability check for the Join form. Only the answer for the most
 * recent name is reported; errors count as "no photo".
 */
export class PhotoProbe {
  private readonly check: (name: string) => Promise<boolean>;
  private readonly onResult: (name: string, available: boolean) => void;
  private readonly delayMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private latest = 0;

  constructor(
    check: (name: string) => Promise<boolean>,
    onResult: (name: string, available: boolean) => void,
    delayMs = 300,
  ) {
    this.check = check;
    this.onResult = onResult;
    this.delayMs = delayMs;
  }

  update(name: string): void {
    if (this.timer !== null) clearTimeout(this.timer);
    const request = ++this.latest;
    if (!isValidName(name)) {
      this.onResult(name, false);
      return;
    }
    this.timer = setTimeout(() => {
      this.check(name)
        .catch(() => false)
        .then((available) => {
          if (request === this.latest) this.onResult(name, available);
        });
    }, this.delayMs);
  }
}
