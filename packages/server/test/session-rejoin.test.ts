import { describe, expect, it } from 'vitest';
import { setup } from './fakes.ts';

function playing(mode: 1 | 2 = 2, opts: Parameters<typeof setup>[0] = {}) {
  const ctx = setup(opts);
  ctx.join('a', 'Roma', 'secret-a');
  ctx.send('a', { type: 'configure', mode, lives: 3 });
  if (mode === 2) ctx.join('b', 'Ann', 'secret-b');
  ctx.transport.clear();
  return ctx;
}

const playerOf = (ctx: ReturnType<typeof setup>, slot: 'P1' | 'P2') =>
  ctx.session.world!.players.find((p) => p.slot === slot)!;

describe('session: disconnect during a game', () => {
  it('reserves the seat, removes the tank and keeps the game running for the other player', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    expect(ctx.session.phase).toBe('PLAYING');
    expect(playerOf(ctx, 'P2')).toMatchObject({ tank: null, lives: 3, present: false });
    expect(ctx.transport.lastOf('a', 'lobbyState')?.players).toContainEqual(
      expect.objectContaining({ slot: 'P2', connected: false }),
    );
    const tick = ctx.session.world!.tick;
    ctx.session.tick();
    expect(ctx.session.world!.tick).toBe(tick + 1);
  });

  it('ignores input from nobody once a seat is empty', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.send('b', { type: 'input', seq: 1, dir: 'up', fire: true });
    expect(ctx.transport.last('b')).toBeUndefined();
  });
});

describe('session: rejoin', () => {
  it('restores the seat with score and lives when name and secret match', () => {
    const ctx = playing();
    playerOf(ctx, 'P2').score = 500;
    playerOf(ctx, 'P2').lives = 2;
    ctx.session.disconnect('b');
    ctx.join('b2', 'Ann', 'secret-b');

    expect(ctx.transport.to('b2')).toContainEqual({ type: 'gameStart' });
    expect(ctx.transport.lastOf('b2', 'lobbyState')).toMatchObject({ phase: 'PLAYING', you: 'P2' });
    expect(playerOf(ctx, 'P2')).toMatchObject({ present: true, score: 500, lives: 2 });
    expect(playerOf(ctx, 'P2').tank).not.toBeNull();
    expect(ctx.transport.lastOf('a', 'lobbyState')?.players).toContainEqual(
      expect.objectContaining({ slot: 'P2', connected: true }),
    );
  });

  it('matches the name case-insensitively', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.join('b2', 'ANN', 'secret-b');
    expect(ctx.transport.lastOf('b2', 'lobbyState')?.you).toBe('P2');
  });

  it('rejects a wrong secret and keeps the seat reserved', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.join('x', 'Ann', 'guess');
    expect(ctx.transport.last('x')).toEqual({ type: 'rejected', reason: 'bad_credentials' });
    ctx.join('b2', 'Ann', 'secret-b');
    expect(ctx.transport.lastOf('b2', 'lobbyState')?.you).toBe('P2');
  });

  it('rejects the name of a player who is still connected', () => {
    const ctx = playing();
    ctx.join('x', 'Roma', 'secret-a');
    expect(ctx.transport.last('x')).toEqual({ type: 'rejected', reason: 'name_taken' });
  });

  it('rejects unknown names during a game', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.join('x', 'Stranger', 'whatever');
    expect(ctx.transport.last('x')).toEqual({ type: 'rejected', reason: 'in_progress' });
  });
});

describe('session: everyone disconnected', () => {
  it('pauses the world and resumes when someone rejoins in time', () => {
    const ctx = playing();
    ctx.session.disconnect('a');
    ctx.session.disconnect('b');
    const tick = ctx.session.world!.tick;
    ctx.session.tick();
    ctx.session.tick();
    expect(ctx.session.world!.tick).toBe(tick);
    expect(ctx.session.paused).toBe(true);

    ctx.clock.advance(179_000);
    ctx.join('a2', 'Roma', 'secret-a');
    expect(ctx.session.paused).toBe(false);
    expect(ctx.clock.pending).toBe(0);
    ctx.session.tick();
    expect(ctx.session.world!.tick).toBe(tick + 1);
  });

  it('resets to EMPTY after the rejoin timeout (3 minutes by default)', () => {
    const ctx = playing();
    ctx.session.disconnect('a');
    ctx.session.disconnect('b');
    ctx.clock.advance(179_999);
    expect(ctx.session.phase).toBe('PLAYING');
    ctx.clock.advance(1);
    expect(ctx.session.phase).toBe('EMPTY');
    expect(ctx.session.world).toBeNull();
    ctx.join('c', 'Newcomer');
    expect(ctx.transport.lastOf('c', 'lobbyState')?.you).toBe('P1');
  });

  it('applies to 1-player games too, and honours a custom timeout', () => {
    const ctx = playing(1, { rejoinTimeoutMs: 10_000 });
    ctx.session.disconnect('a');
    expect(ctx.session.paused).toBe(true);
    ctx.clock.advance(9_000);
    ctx.join('a2', 'Roma', 'secret-a');
    expect(ctx.session.phase).toBe('PLAYING');
    expect(playerOf(ctx, 'P1').tank).not.toBeNull();

    ctx.session.disconnect('a2');
    ctx.clock.advance(10_000);
    expect(ctx.session.phase).toBe('EMPTY');
  });
});

describe('session: game ends while someone is away', () => {
  it('drops the absent player from the post-game lobby', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.session.world!.status = 'gameOver';
    ctx.session.tick();
    expect(ctx.session.phase).toBe('GAME_OVER');
    expect(ctx.transport.lastOf('a', 'lobbyState')?.players.map((p) => p.slot)).toEqual(['P1']);
    expect(ctx.transport.lastOf('a', 'gameOver')?.scores).toEqual({ P1: 0, P2: 0 });
  });

  it('promotes player 2 to host when the host is the one away', () => {
    const ctx = playing();
    ctx.session.disconnect('a');
    ctx.session.world!.status = 'gameOver';
    ctx.session.tick();
    expect(ctx.transport.lastOf('b', 'lobbyState')).toMatchObject({ you: 'P1' });
    ctx.send('b', { type: 'playAgain' });
    ctx.send('b', { type: 'configure', mode: 1, lives: 3 });
    expect(ctx.session.phase).toBe('PLAYING');
  });

  it('never leaks secrets in any message', () => {
    const ctx = playing();
    ctx.session.disconnect('b');
    ctx.join('x', 'Ann', 'nope-wrong');
    ctx.join('b2', 'Ann', 'secret-b');
    const wire = JSON.stringify(ctx.transport.sent);
    for (const secret of ['secret-a', 'secret-b', 'nope-wrong']) expect(wire).not.toContain(secret);
  });
});

describe('session: dispose', () => {
  it('cancels the rejoin timer so a shut-down server leaves nothing pending', () => {
    const ctx = playing();
    ctx.session.disconnect('a');
    ctx.session.disconnect('b');
    expect(ctx.clock.pending).toBe(1);
    ctx.session.dispose();
    expect(ctx.clock.pending).toBe(0);
  });

  it('ignores socket events that arrive after shutdown', () => {
    const ctx = playing();
    ctx.session.dispose();
    ctx.session.disconnect('a');
    ctx.session.disconnect('b'); // would normally pause and start the rejoin timer
    expect(ctx.clock.pending).toBe(0);
    ctx.join('x', 'Late');
    expect(ctx.transport.last('x')).toBeUndefined();
    const tick = ctx.session.world!.tick;
    ctx.session.tick();
    expect(ctx.session.world!.tick).toBe(tick);
  });
});
