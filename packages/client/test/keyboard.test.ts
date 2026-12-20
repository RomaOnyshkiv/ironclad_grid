import { describe, expect, it } from 'vitest';
import { InputState } from '../src/input/keyboard.ts';

describe('InputState', () => {
  it('maps arrows and WASD to directions and sends only on change', () => {
    const s = new InputState();
    expect(s.keyDown('ArrowUp')).toEqual({ type: 'input', seq: 1, dir: 'up', fire: false });
    expect(s.keyDown('ArrowUp')).toBeNull(); // auto-repeat
    expect(s.keyUp('ArrowUp')).toEqual({ type: 'input', seq: 2, dir: null, fire: false });
    expect(s.keyDown('KeyD')?.dir).toBe('right');
    expect(s.keyDown('KeyA')?.dir).toBe('left');
    expect(s.keyDown('KeyS')?.dir).toBe('down');
    expect(s.keyDown('KeyW')?.dir).toBe('up');
  });

  it('uses the most recently pressed held direction', () => {
    const s = new InputState();
    s.keyDown('ArrowUp');
    expect(s.keyDown('ArrowRight')?.dir).toBe('right');
    expect(s.keyUp('ArrowRight')?.dir).toBe('up');
    expect(s.keyUp('ArrowUp')?.dir).toBeNull();
  });

  it('releasing an older key keeps the current direction without sending', () => {
    const s = new InputState();
    s.keyDown('ArrowUp');
    s.keyDown('ArrowLeft');
    expect(s.keyUp('ArrowUp')).toBeNull();
    expect(s.current()).toEqual({ dir: 'left', fire: false });
  });

  it('fires while Space is held', () => {
    const s = new InputState();
    expect(s.keyDown('Space')).toMatchObject({ dir: null, fire: true });
    expect(s.keyDown('Space')).toBeNull();
    expect(s.keyUp('Space')).toMatchObject({ fire: false });
  });

  it('ignores unrelated keys', () => {
    const s = new InputState();
    expect(s.keyDown('KeyM')).toBeNull();
    expect(s.keyUp('Enter')).toBeNull();
    expect(InputState.handles('KeyQ')).toBe(false);
    expect(InputState.handles('Space')).toBe(true);
  });

  it('releaseAll stops everything once', () => {
    const s = new InputState();
    s.keyDown('ArrowUp');
    s.keyDown('Space');
    expect(s.releaseAll()).toMatchObject({ dir: null, fire: false });
    expect(s.releaseAll()).toBeNull();
  });
});
