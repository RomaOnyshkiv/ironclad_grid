import type { LobbyStateMessage } from '@ironclad/shared';
import { describe, expect, it } from 'vitest';
import { initialState, reduce, rejectionText, screenOf } from '../src/state/clientState.ts';

const lobby = (over: Partial<LobbyStateMessage> = {}): LobbyStateMessage => ({
  type: 'lobbyState',
  phase: 'LOBBY',
  you: 'P1',
  settings: null,
  players: [{ slot: 'P1', name: 'Roma', connected: true, skin: 'classic' }],
  ...over,
});

const open = reduce(initialState(), { type: 'socketOpen' });

describe('client state → screen', () => {
  it('shows connecting until the socket opens, then the join form', () => {
    expect(screenOf(initialState())).toEqual({ kind: 'connecting' });
    expect(screenOf(open)).toEqual({ kind: 'join', error: null });
  });

  it('shows host setup to P1 in the lobby', () => {
    const s = reduce(open, lobby());
    expect(screenOf(s)).toMatchObject({ kind: 'hostSetup', notice: null });
  });

  it('shows the waiting screen with the chosen settings', () => {
    const s = reduce(open, lobby({ phase: 'WAITING_FOR_P2', settings: { mode: 2, lives: 5 } }));
    expect(screenOf(s)).toEqual({ kind: 'waitingForP2', settings: { mode: 2, lives: 5 } });
  });

  it('shows P2 a read-only lobby while the host decides', () => {
    const s = reduce(
      open,
      lobby({
        you: 'P2',
        players: [
          { slot: 'P1', name: 'Roma', connected: true, skin: 'classic' },
          { slot: 'P2', name: 'Ann', connected: true, skin: 'classic' },
        ],
      }),
    );
    expect(screenOf(s)).toEqual({ kind: 'guestLobby', hostName: 'Roma', settings: null });
  });

  it('switches to playing on gameStart and on a PLAYING lobby state', () => {
    expect(screenOf(reduce(reduce(open, lobby()), { type: 'gameStart' }))).toEqual({
      kind: 'playing',
    });
    expect(screenOf(reduce(open, lobby({ phase: 'PLAYING' })))).toEqual({ kind: 'playing' });
  });

  it('shows the game over screen with names, scores and victory', () => {
    let s = reduce(open, lobby({ phase: 'PLAYING' }));
    s = reduce(s, { type: 'gameOver', scores: { P1: 300 }, victory: true });
    s = reduce(s, lobby({ phase: 'GAME_OVER' }));
    expect(screenOf(s)).toEqual({
      kind: 'gameOver',
      results: [{ slot: 'P1', name: 'Roma', score: 300 }],
      victory: true,
      you: 'P1',
    });
  });

  it('falls back to the slot name for a player no longer in the lobby', () => {
    let s = reduce(open, lobby({ phase: 'PLAYING' }));
    s = reduce(s, { type: 'gameOver', scores: { P1: 0, P2: 50 }, victory: false });
    s = reduce(s, lobby({ phase: 'GAME_OVER' }));
    const screen = screenOf(s);
    expect(screen.kind === 'gameOver' && screen.results[1]).toEqual({
      slot: 'P2',
      name: 'P2',
      score: 50,
    });
  });

  it('returns to the join form with an explanation when rejected', () => {
    const s = reduce(open, { type: 'rejected', reason: 'bad_credentials' });
    expect(screenOf(s)).toEqual({ kind: 'join', error: rejectionText('bad_credentials') });
  });

  it('returns to the join form when the session is reset', () => {
    let s = reduce(open, lobby({ you: 'P2' }));
    s = reduce(s, { type: 'sessionReset', reason: 'host_left' });
    expect(screenOf(s)).toEqual({ kind: 'join', error: expect.stringMatching(/host left/i) });
  });

  it('clears a previous error once joined, and passes notices through', () => {
    let s = reduce(open, { type: 'rejected', reason: 'name_taken' });
    s = reduce(s, lobby({ notice: 'No photo found for Roma; using the classic tank.' }));
    expect(screenOf(s)).toMatchObject({
      kind: 'hostSetup',
      notice: expect.stringMatching(/photo/),
    });
  });

  it('shows disconnected when the socket closes', () => {
    const s = reduce(reduce(open, lobby()), { type: 'socketClosed' });
    expect(screenOf(s)).toEqual({ kind: 'disconnected' });
  });

  it('has readable text for every rejection reason', () => {
    for (const reason of [
      'full',
      'in_progress',
      'bad_credentials',
      'name_taken',
      'invalid',
    ] as const) {
      expect(rejectionText(reason).length).toBeGreaterThan(10);
    }
  });

  it('ignores snapshots and hello for screen purposes', () => {
    const s = reduce(open, { type: 'hello', title: 'Ironclad Grid', release: 'dev' });
    expect(screenOf(s)).toEqual({ kind: 'join', error: null });
  });
});
