import { LEVELS } from '@ironclad/shared';
import { describe, expect, it } from 'vitest';
import { setup } from './fakes.ts';

function playing(opts: Parameters<typeof setup>[0] = {}) {
  const ctx = setup({ stageClearMs: 1000, ...opts });
  ctx.join('a', 'Roma');
  ctx.send('a', { type: 'configure', mode: 1, lives: 5 });
  ctx.transport.clear();
  return ctx;
}

describe('session: stages', () => {
  it('shows the tally, then loads the next stage keeping lives and score', () => {
    const { session, transport, clock } = playing();
    session.world!.players[0]!.score = 800;
    session.world!.players[0]!.lives = 4;
    session.world!.status = 'levelComplete';
    session.tick();

    session.broadcastSnapshot();
    expect(transport.lastOf('a', 'snapshot')?.hud).toMatchObject({ stage: 1, stageCleared: true });
    expect(session.phase).toBe('PLAYING');

    clock.advance(999);
    expect(session.world!.levelName).toBe('Crossroads');
    clock.advance(1);
    expect(session.world!.levelName).toBe('Waterworks');
    expect(session.world!.players[0]).toMatchObject({ score: 800, lives: 4 });

    session.broadcastSnapshot();
    expect(transport.lastOf('a', 'snapshot')?.hud).toMatchObject({ stage: 2, stageCleared: false });
    expect(transport.to('a').some((m) => m.type === 'gameOver')).toBe(false);
  });

  it('freezes the world during the tally', () => {
    const { session } = playing();
    session.world!.status = 'levelComplete';
    session.tick();
    const tick = session.world!.tick;
    session.tick();
    session.tick();
    expect(session.world!.tick).toBe(tick);
  });

  it('ends in victory after the last stage', () => {
    const { session, transport, clock } = playing({ levels: [LEVELS[0]!, LEVELS[1]!] });
    session.world!.status = 'levelComplete';
    session.tick();
    clock.advance(1000);
    session.world!.status = 'levelComplete';
    session.tick();
    expect(session.phase).toBe('GAME_OVER');
    expect(transport.lastOf('a', 'gameOver')?.victory).toBe(true);
  });

  it('restarts from stage 1 on play again', () => {
    const { session, send, clock } = playing();
    session.world!.status = 'levelComplete';
    session.tick();
    clock.advance(1000);
    session.world!.status = 'gameOver';
    session.tick();
    send('a', { type: 'playAgain' });
    send('a', { type: 'configure', mode: 1, lives: 3 });
    expect(session.world!.levelName).toBe('Crossroads');
  });

  it('cancels a pending stage change when the session resets', () => {
    const { session, clock } = playing({ rejoinTimeoutMs: 500 });
    session.world!.status = 'levelComplete';
    session.tick();
    session.disconnect('a');
    clock.advance(500); // rejoin timeout → reset
    expect(session.phase).toBe('EMPTY');
    expect(clock.pending).toBe(0);
  });

  it('refuses to run without levels', () => {
    expect(() => setup({ levels: [] })).toThrow(/at least one level/);
  });
});
