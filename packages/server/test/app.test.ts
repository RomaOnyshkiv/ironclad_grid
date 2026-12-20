import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { startApp, WS_PATH, type RunningApp } from '../src/app.ts';

let app: RunningApp;
let base: string;

beforeAll(async () => {
  const root = mkdtempSync(join(tmpdir(), 'ironclad-http-'));
  const clientDir = join(root, 'client');
  mkdirSync(clientDir);
  writeFileSync(join(clientDir, 'index.html'), '<!doctype html><title>t</title>');
  writeFileSync(join(clientDir, 'app.js'), 'console.log(1)');
  writeFileSync(join(root, 'secret.txt'), 'top secret');
  app = await startApp({ port: 0, clientDir, release: 'R-12-19-0', rejoinTimeoutMs: 180_000 });
  base = `http://localhost:${app.port}`;
});

afterAll(async () => {
  await app.close();
});

describe('http', () => {
  it('reports health with the release name', async () => {
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', release: 'R-12-19-0', phase: 'EMPTY' });
  });

  it('serves index.html at / and static files with content types', async () => {
    const index = await fetch(`${base}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-type')).toContain('text/html');
    const js = await fetch(`${base}/app.js`);
    expect(js.headers.get('content-type')).toContain('text/javascript');
    expect(await js.text()).toBe('console.log(1)');
  });

  it('returns 404 for missing files', async () => {
    expect((await fetch(`${base}/nope.js`)).status).toBe(404);
  });

  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%2e%2e%2fsecret.txt'])(
    'does not escape the client dir: %s',
    async (path) => {
      const res = await fetch(`${base}${path}`);
      expect(res.status).not.toBe(200);
      expect(await res.text()).not.toContain('top secret');
    },
  );

  it('rejects malformed encodings and unsupported methods', async () => {
    expect((await fetch(`${base}/%E0%A4%A`)).status).toBe(400);
    expect((await fetch(`${base}/`, { method: 'POST' })).status).toBe(405);
  });
});

describe('websocket', () => {
  it('greets a new connection with hello', async () => {
    const socket = new WebSocket(`ws://localhost:${app.port}${WS_PATH}`);
    const message = await new Promise<unknown>((resolve, reject) => {
      socket.once('message', (data) => resolve(JSON.parse(String(data))));
      socket.once('error', reject);
    });
    socket.close();
    expect(message).toEqual({ type: 'hello', title: 'Ironclad Grid', release: 'R-12-19-0' });
  });
});
