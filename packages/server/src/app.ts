import { createServer, type Server } from 'node:http';
import { WebSocketServer } from 'ws';
import type { ServerConfig } from './config.ts';
import { GameLoop } from './gameLoop.ts';
import { createHttpHandler } from './http.ts';
import { silentLogger, type Logger } from './log.ts';
import { systemClock } from './ports.ts';
import { Session } from './session.ts';
import { createPhotoStore, type PhotoStore } from './userPhotos.ts';
import { attachSession, WsTransport } from './wsAdapter.ts';

export const WS_PATH = '/ws';
export const MAX_MESSAGE_BYTES = 1024;

export interface AppDeps {
  log?: Logger;
  photos?: PhotoStore;
}

export interface RunningApp {
  server: Server;
  port: number;
  session: Session;
  close(): Promise<void>;
}

export async function startApp(config: ServerConfig, deps: AppDeps = {}): Promise<RunningApp> {
  const log = deps.log ?? silentLogger;
  const transport = new WsTransport();
  const photos = deps.photos ?? createPhotoStore(config.userPhotoDir);
  const session = new Session({
    transport,
    clock: systemClock,
    photos,
    rejoinTimeoutMs: config.rejoinTimeoutMs,
  });

  const handler = createHttpHandler({
    clientDir: config.clientDir,
    release: config.release,
    status: () => ({ phase: session.phase }),
    photos,
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  const wss = new WebSocketServer({ server, path: WS_PATH, maxPayload: MAX_MESSAGE_BYTES });
  attachSession(wss, session, transport, { release: config.release, log });

  const loop = new GameLoop(session);
  loop.start();

  await new Promise<void>((resolve) => server.listen(config.port, resolve));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : config.port;

  return {
    server,
    port,
    session,
    close: () =>
      new Promise((resolve, reject) => {
        loop.stop();
        session.dispose();
        for (const client of wss.clients) client.terminate();
        wss.close();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}
