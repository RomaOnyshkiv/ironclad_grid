import { createServer, type Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { GAME_TITLE } from '@ironclad/shared';
import { createHttpHandler } from './http.ts';
import type { ServerConfig } from './config.ts';

export const WS_PATH = '/ws';
const MAX_MESSAGE_BYTES = 1024;

export interface RunningApp {
  server: Server;
  port: number;
  close(): Promise<void>;
}

export async function startApp(config: ServerConfig): Promise<RunningApp> {
  const handler = createHttpHandler({ clientDir: config.clientDir, release: config.release });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  const wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: MAX_MESSAGE_BYTES });

  wss.on('connection', (socket) => {
    socket.send(JSON.stringify({ type: 'hello', title: GAME_TITLE, release: config.release }));
  });

  await new Promise<void>((resolve) => server.listen(config.port, resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : config.port;

  return {
    server,
    port,
    close: () =>
      new Promise((resolve, reject) => {
        for (const client of wss.clients) client.terminate();
        wss.close();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
