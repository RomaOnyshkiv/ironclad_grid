import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startApp, type RunningApp } from '../src/app.ts';
import { TestClient } from './wsClient.ts';

let app: RunningApp;
const clients: TestClient[] = [];

async function connect() {
  const c = await TestClient.connect(app.port);
  clients.push(c);
  return c;
}

beforeEach(async () => {
  app = await startApp({
    port: 0,
    clientDir: mkdtempSync(join(tmpdir(), 'ironclad-int-')),
    release: 'test',
    rejoinTimeoutMs: 180_000,
    userPhotoDir: mkdtempSync(join(tmpdir(), 'ironclad-photos-')),
  });
});

afterEach(async () => {
  for (const c of clients.splice(0)) c.close();
  await app.close();
});

describe('server integration (real WebSockets)', () => {
  it('greets with hello and runs a 1-player game that streams snapshots', async () => {
    const a = await connect();
    expect(a.messages[0]).toEqual({ type: 'hello', title: 'Ironclad Grid', release: 'test' });
    a.join('Roma');
    await a.next('lobbyState', (m) => m.phase === 'LOBBY');
    a.send({ type: 'configure', mode: 1, lives: 3 });
    await a.next('gameStart');
    const snap = await a.next('snapshot');
    expect(snap.tanks.some((t) => t.slot === 'P1')).toBe(true);
    expect(snap.hud.levelName).toBe('Crossroads');
  });

  it('moves the tank in response to input', async () => {
    const a = await connect();
    a.join('Roma');
    a.send({ type: 'configure', mode: 1, lives: 3 });
    const first = await a.next('snapshot');
    const startY = first.tanks.find((t) => t.slot === 'P1')!.y;
    a.send({ type: 'input', seq: 1, dir: 'up', fire: false });
    const moved = await a.next(
      'snapshot',
      (s) => (s.tanks.find((t) => t.slot === 'P1')?.y ?? startY) < startY,
    );
    expect(moved.tanks.find((t) => t.slot === 'P1')!.dir).toBe('up');
  });

  it('runs the 2-player lobby flow and shows both tanks to both players', async () => {
    const a = await connect();
    const b = await connect();
    a.join('Roma');
    a.send({ type: 'configure', mode: 2, lives: 5 });
    await a.next('lobbyState', (m) => m.phase === 'WAITING_FOR_P2');
    b.join('Ann');
    await Promise.all([a.next('gameStart'), b.next('gameStart')]);
    for (const c of [a, b]) {
      const snap = await c.next('snapshot');
      expect(snap.tanks.filter((t) => t.side === 'player').map((t) => t.slot)).toEqual([
        'P1',
        'P2',
      ]);
    }
  });

  it('keeps P1 playing when P2 drops, and lets P2 rejoin with name + secret', async () => {
    const a = await connect();
    const b = await connect();
    a.join('Roma', 'secret-a');
    a.send({ type: 'configure', mode: 2, lives: 3 });
    await a.next('lobbyState', (m) => m.phase === 'WAITING_FOR_P2');
    b.join('Ann', 'secret-b');
    await b.next('gameStart');

    const mark = a.mark();
    b.close();
    await a.next('lobbyState', (m) => m.players.some((p) => p.slot === 'P2' && !p.connected), mark);
    const during = await a.next('snapshot', () => true, a.mark());
    expect(during.hud.paused).toBe(false);

    const intruder = await connect();
    intruder.join('Ann', 'wrong-secret');
    expect(await intruder.next('rejected')).toEqual({
      type: 'rejected',
      reason: 'bad_credentials',
    });

    const back = await connect();
    back.join('Ann', 'secret-b');
    await back.next('gameStart');
    expect((await back.next('lobbyState')).you).toBe('P2');
  });

  it('drops malformed, unknown and binary messages without disturbing the connection', async () => {
    const a = await connect();
    a.send('{not json');
    a.send(JSON.stringify({ type: 'hack', payload: 1 }));
    a.send(
      JSON.stringify({ type: 'join', name: '../etc/passwd', secret: 'xxxx', skin: 'classic' }),
    );
    a.socket.send(Buffer.from([1, 2, 3]), { binary: true });
    a.join('Roma');
    const state = await a.next('lobbyState');
    expect(state.players).toEqual([{ slot: 'P1', name: 'Roma', connected: true, skin: 'classic' }]);
    expect(a.messages.filter((m) => m.type === 'rejected')).toEqual([]);
  });

  it('closes only the offending socket for oversized messages (1009)', async () => {
    const a = await connect();
    const b = await connect();
    a.send(JSON.stringify({ type: 'join', name: 'x', secret: 'y'.repeat(2000), skin: 'classic' }));
    expect(await a.closed()).toBe(1009);
    b.join('Ann');
    expect((await b.next('lobbyState')).you).toBe('P1');
    const health = await fetch(`http://localhost:${app.port}/health`);
    expect(health.status).toBe(200);
  });

  it('never puts a secret on the wire', async () => {
    const a = await connect();
    a.join('Roma', 'top-secret-a');
    a.send({ type: 'configure', mode: 1, lives: 3 });
    await a.next('snapshot');
    expect(JSON.stringify(a.messages)).not.toContain('top-secret-a');
  });
});
