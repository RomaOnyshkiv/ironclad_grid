import type { Direction, InputMessage } from '@ironclad/shared';

const KEY_DIRS: Record<string, Direction> = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
};
const FIRE_KEY = 'Space';

/**
 * Tracks held keys (by layout-independent `KeyboardEvent.code`) and produces an input
 * message only when the effective direction or fire state changes.
 */
export class InputState {
  private held: string[] = [];
  private fire = false;
  private seq = 0;
  private sent: { dir: Direction | null; fire: boolean } = { dir: null, fire: false };

  static handles(code: string): boolean {
    return code in KEY_DIRS || code === FIRE_KEY;
  }

  current(): { dir: Direction | null; fire: boolean } {
    const code = this.held.at(-1);
    return { dir: code ? (KEY_DIRS[code] ?? null) : null, fire: this.fire };
  }

  keyDown(code: string): InputMessage | null {
    if (code === FIRE_KEY) this.fire = true;
    else if (code in KEY_DIRS && !this.held.includes(code)) this.held.push(code);
    return this.changed();
  }

  keyUp(code: string): InputMessage | null {
    if (code === FIRE_KEY) this.fire = false;
    else this.held = this.held.filter((c) => c !== code);
    return this.changed();
  }

  /** E.g. on window blur, so a tank doesn't drive on forever. */
  releaseAll(): InputMessage | null {
    this.held = [];
    this.fire = false;
    return this.changed();
  }

  private changed(): InputMessage | null {
    const now = this.current();
    if (now.dir === this.sent.dir && now.fire === this.sent.fire) return null;
    this.sent = now;
    return { type: 'input', seq: ++this.seq, dir: now.dir, fire: now.fire };
  }
}

/** Wires window keyboard events to an InputState while `active()` is true. */
export function attachKeyboard(
  target: Window,
  active: () => boolean,
  send: (message: InputMessage) => void,
): InputState {
  const state = new InputState();
  target.addEventListener('keydown', (event) => {
    if (!active() || !InputState.handles(event.code)) return;
    event.preventDefault(); // keep arrows/space from scrolling the page
    const message = state.keyDown(event.code);
    if (message) send(message);
  });
  target.addEventListener('keyup', (event) => {
    const message = state.keyUp(event.code);
    if (message && active()) send(message);
  });
  target.addEventListener('blur', () => {
    const message = state.releaseAll();
    if (message && active()) send(message);
  });
  return state;
}
