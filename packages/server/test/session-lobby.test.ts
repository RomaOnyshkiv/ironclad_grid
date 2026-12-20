import { describe, expect, it } from 'vitest';
import { photos, setup } from './fakes.ts';

describe('session: joining and configuring', () => {
  it('makes the first player the host and enters the lobby', () => {
    const { session, transport, join } = setup();
    expect(session.phase).toBe('EMPTY');
    join('a', 'Roma');
    expect(session.phase).toBe('LOBBY');
    expect(transport.last('a')).toEqual({
      type: 'lobbyState',
      phase: 'LOBBY',
      you: 'P1',
      settings: null,
      players: [{ slot: 'P1', name: 'Roma', connected: true, skin: 'classic' }],
    });
  });

  it('starts a 1-player game as soon as the host configures it', () => {
    const { session, transport, join, send } = setup();
    join('a', 'Roma');
    send('a', { type: 'configure', mode: 1, lives: 5 });
    expect(session.phase).toBe('PLAYING');
    expect(transport.to('a')).toContainEqual({ type: 'gameStart' });
    expect(session.world?.players.map((p) => [p.slot, p.lives])).toEqual([['P1', 5]]);
  });

  it('waits for player 2 in 2-player mode, then starts for both', () => {
    const { session, transport, join, send } = setup();
    join('a', 'Roma');
    send('a', { type: 'configure', mode: 2, lives: 'unlimited' });
    expect(session.phase).toBe('WAITING_FOR_P2');
    expect(transport.lastOf('a', 'lobbyState')?.settings).toEqual({ mode: 2, lives: 'unlimited' });
    expect(transport.to('a')).not.toContainEqual({ type: 'gameStart' });

    join('b', 'Ann');
    expect(session.phase).toBe('PLAYING');
    for (const c of ['a', 'b']) expect(transport.to(c)).toContainEqual({ type: 'gameStart' });
    expect(transport.lastOf('b', 'lobbyState')).toMatchObject({
      you: 'P2',
      settings: { mode: 2, lives: 'unlimited' },
      players: [
        { slot: 'P1', name: 'Roma' },
        { slot: 'P2', name: 'Ann' },
      ],
    });
    expect(session.world?.players.map((p) => [p.slot, p.lives])).toEqual([
      ['P1', null],
      ['P2', null],
    ]);
  });

  it('only lets the host configure, and only in the lobby', () => {
    const { session, transport, join, send } = setup();
    send('x', { type: 'configure', mode: 1, lives: 3 });
    expect(transport.last('x')).toEqual({ type: 'rejected', reason: 'invalid' });

    join('a', 'Roma');
    send('a', { type: 'configure', mode: 2, lives: 3 });
    join('b', 'Ann');
    send('b', { type: 'configure', mode: 1, lives: 3 });
    expect(transport.last('b')).toEqual({ type: 'rejected', reason: 'invalid' });
    send('a', { type: 'configure', mode: 1, lives: 3 }); // already playing
    expect(transport.last('a')).toEqual({ type: 'rejected', reason: 'invalid' });
    expect(session.phase).toBe('PLAYING');
  });

  it.each([
    ['while the host is still configuring', 'LOBBY', 'full'],
    ['during a game', 'PLAYING', 'in_progress'],
  ] as const)('rejects new players %s', (_label, phase, reason) => {
    const { session, transport, join, send } = setup();
    join('a', 'Roma');
    if (phase === 'PLAYING') send('a', { type: 'configure', mode: 1, lives: 3 });
    join('c', 'Late');
    expect(session.phase).toBe(phase);
    expect(transport.last('c')).toEqual({ type: 'rejected', reason });
  });

  it('rejects a second player using the host name, case-insensitively', () => {
    const { session, transport, join, send } = setup();
    join('a', 'Roma');
    send('a', { type: 'configure', mode: 2, lives: 3 });
    join('b', 'roma');
    expect(transport.last('b')).toEqual({ type: 'rejected', reason: 'name_taken' });
    expect(session.phase).toBe('WAITING_FOR_P2');
  });

  it('rejects a client that joins twice', () => {
    const { transport, join } = setup();
    join('a', 'Roma');
    join('a', 'Again');
    expect(transport.last('a')).toEqual({ type: 'rejected', reason: 'invalid' });
  });

  it('rejects play messages from clients that never joined', () => {
    const { transport, send } = setup();
    send('x', { type: 'playAgain' });
    expect(transport.last('x')).toEqual({ type: 'rejected', reason: 'invalid' });
  });

  it('never sends a secret to any client', () => {
    const { transport, join, send } = setup();
    join('a', 'Roma', 'hunter2-secret');
    send('a', { type: 'configure', mode: 2, lives: 3 });
    join('b', 'Ann', 'another-secret');
    const wire = JSON.stringify(transport.sent);
    expect(wire).not.toContain('hunter2-secret');
    expect(wire).not.toContain('another-secret');
  });
});

describe('session: photo skin resolution', () => {
  it('grants the photo skin when a photo exists for the name', () => {
    const { session, transport, join } = setup({ photos: photos('Roma') });
    join('a', 'Roma', 'pass', 'photo');
    expect(transport.lastOf('a', 'lobbyState')?.players[0]?.skin).toBe('photo');
    expect(transport.lastOf('a', 'lobbyState')?.notice).toBeUndefined();
    expect(session.phase).toBe('LOBBY');
  });

  it('falls back to classic with a notice when no photo exists', () => {
    const { transport, join } = setup({ photos: photos('Someone') });
    join('a', 'Roma', 'pass', 'photo');
    const state = transport.lastOf('a', 'lobbyState');
    expect(state?.players[0]?.skin).toBe('classic');
    expect(state?.notice).toMatch(/no photo/i);
  });
});

describe('session: leaving the lobby', () => {
  it('resets to EMPTY when the host leaves the lobby', () => {
    const { session, transport, join } = setup();
    join('a', 'Roma');
    session.disconnect('a');
    expect(session.phase).toBe('EMPTY');
    join('b', 'Ann');
    expect(transport.lastOf('b', 'lobbyState')?.you).toBe('P1');
  });

  it('resets to EMPTY when the host leaves while waiting for player 2', () => {
    const { session, join, send } = setup();
    join('a', 'Roma');
    send('a', { type: 'configure', mode: 2, lives: 3 });
    session.disconnect('a');
    expect(session.phase).toBe('EMPTY');
  });

  it('ignores disconnects from clients that never joined', () => {
    const { session, join } = setup();
    join('a', 'Roma');
    session.disconnect('stranger');
    expect(session.phase).toBe('LOBBY');
  });
});

describe('session: game over and play again', () => {
  function playing2P() {
    const ctx = setup();
    ctx.join('a', 'Roma');
    ctx.send('a', { type: 'configure', mode: 2, lives: 3 });
    ctx.join('b', 'Ann');
    return ctx;
  }

  it('moves to GAME_OVER and reports per-player scores when the world ends', () => {
    const { session, transport } = playing2P();
    session.world!.players[0]!.score = 300;
    session.world!.status = 'gameOver';
    session.tick();
    expect(session.phase).toBe('GAME_OVER');
    for (const c of ['a', 'b']) {
      expect(transport.lastOf(c, 'gameOver')).toEqual({
        type: 'gameOver',
        scores: { P1: 300, P2: 0 },
        victory: false,
      });
    }
  });

  it('lets either player return everyone to the lobby, with the host keeping its role', () => {
    const { session, transport, send } = playing2P();
    session.world!.status = 'gameOver';
    session.tick();
    send('b', { type: 'playAgain' });
    expect(session.phase).toBe('LOBBY');
    expect(session.world).toBeNull();
    expect(transport.lastOf('a', 'lobbyState')).toMatchObject({ you: 'P1', settings: null });
    expect(transport.lastOf('b', 'lobbyState')).toMatchObject({ you: 'P2', phase: 'LOBBY' });
  });

  it('rejects playAgain outside GAME_OVER', () => {
    const { transport, send } = playing2P();
    send('a', { type: 'playAgain' });
    expect(transport.last('a')).toEqual({ type: 'rejected', reason: 'invalid' });
  });

  function backInLobby() {
    const ctx = playing2P();
    ctx.session.world!.status = 'gameOver';
    ctx.session.tick();
    ctx.send('a', { type: 'playAgain' });
    return ctx;
  }

  it('starts at once when the host picks 2 players again and player 2 is still here', () => {
    const { session, send } = backInLobby();
    send('a', { type: 'configure', mode: 2, lives: 3 });
    expect(session.phase).toBe('PLAYING');
    expect(session.world?.players).toHaveLength(2);
  });

  it('releases player 2 when the host picks 1 player', () => {
    const { session, transport, send } = backInLobby();
    send('a', { type: 'configure', mode: 1, lives: 3 });
    expect(session.phase).toBe('PLAYING');
    expect(session.world?.players).toHaveLength(1);
    expect(transport.last('b')).toEqual({ type: 'sessionReset', reason: 'released' });
  });

  it('tells player 2 and resets when the host leaves the post-game lobby', () => {
    const { session, transport } = backInLobby();
    session.disconnect('a');
    expect(session.phase).toBe('EMPTY');
    expect(transport.last('b')).toEqual({ type: 'sessionReset', reason: 'host_left' });
  });

  it('drops player 2 from the lobby when they leave', () => {
    const { session, transport } = backInLobby();
    session.disconnect('b');
    expect(session.phase).toBe('LOBBY');
    expect(transport.lastOf('a', 'lobbyState')?.players).toHaveLength(1);
  });

  it('treats clearing the final stage as a victory', () => {
    const { session, transport, clock } = playing2P();
    for (let stage = 1; stage < 3; stage++) {
      session.world!.status = 'levelComplete';
      session.tick();
      clock.advance(4000);
    }
    session.world!.status = 'levelComplete';
    session.tick();
    expect(session.phase).toBe('GAME_OVER');
    expect(transport.lastOf('a', 'gameOver')?.victory).toBe(true);
  });
});
