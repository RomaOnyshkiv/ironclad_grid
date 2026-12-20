/**
 * Soak test: runs the real server with two bot players over WebSockets for a while and
 * samples memory (RSS). Bots keep playing; after each game over they start a new one.
 *
 *   npm run soak                   # default 2 minutes
 *   SOAK_MINUTES=30 npm run soak   # SPEC success criterion on the Pi
 *
 * Exits non-zero if RSS ever exceeds 150 MB.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DIRECTIONS, type ServerMessage } from '@ironclad/shared';
import { WebSocket } from 'ws';
import { startApp } from '../../src/app.ts';

const MINUTES = Number(process.env.SOAK_MINUTES ?? 2);
const LIMIT_MB = 150;
const mb = (bytes: number) => +(bytes / 1024 / 1024).toFixed(1);

const app = await startApp({
  port: 0,
  clientDir: mkdtempSync(join(tmpdir(), 'ironclad-soak-')),
  release: 'soak',
  rejoinTimeoutMs: 180_000,
  userPhotoDir: mkdtempSync(join(tmpdir(), 'ironclad-soak-photos-')),
});

let games = 0;
let snapshots = 0;

function bot(name: string, host: boolean): { ws: WebSocket; stop: () => void } {
  const ws = new WebSocket(`ws://localhost:${app.port}/ws`);
  const send = (m: object) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(m));
  let seq = 0;
  ws.on('message', (data) => {
    const m = JSON.parse(String(data)) as ServerMessage;
    if (m.type === 'hello') send({ type: 'join', name, secret: 'soak-secret', skin: 'classic' });
    if (m.type === 'lobbyState' && host && m.phase === 'LOBBY') {
      send({ type: 'configure', mode: 2, lives: 'unlimited' });
    }
    if (m.type === 'snapshot') snapshots++;
    if (m.type === 'gameOver') {
      if (host) games++;
      setTimeout(() => send({ type: 'playAgain' }), 200);
    }
  });
  const timer = setInterval(() => {
    const dir = DIRECTIONS[Math.floor(Math.random() * 4)]!;
    send({ type: 'input', seq: ++seq, dir, fire: Math.random() < 0.7 });
  }, 300);
  return {
    ws,
    stop: () => {
      clearInterval(timer);
      ws.close();
    },
  };
}

const host = bot('SoakHost', true);
await new Promise((r) => setTimeout(r, 300));
const guest = bot('SoakGuest', false);

const samples: number[] = [];
const sample = () => {
  const rss = process.memoryUsage().rss;
  samples.push(rss);
  console.log(
    `${new Date().toISOString()} rss=${mb(rss)} MB games=${games} snapshots=${snapshots}`,
  );
};
sample();
const sampler = setInterval(sample, 10_000);
await new Promise((r) => setTimeout(r, MINUTES * 60_000));
clearInterval(sampler);
sample();

host.stop();
guest.stop();
await app.close();

const peak = Math.max(...samples);
console.log(
  JSON.stringify(
    {
      minutes: MINUTES,
      peakRssMb: mb(peak),
      finalRssMb: mb(samples.at(-1)!),
      games,
      snapshots,
      limitMb: LIMIT_MB,
    },
    null,
    2,
  ),
);
if (snapshots === 0) {
  console.error('FAIL: no snapshots received; the bots never played');
  process.exit(1);
}
if (mb(peak) > LIMIT_MB) {
  console.error(`FAIL: peak RSS ${mb(peak)} MB exceeds ${LIMIT_MB} MB`);
  process.exit(1);
}
