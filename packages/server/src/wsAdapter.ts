import { GAME_TITLE, parseClientMessage, type ServerMessage } from '@ironclad/shared';
import { WebSocket, type RawData, type WebSocketServer } from 'ws';
import type { Logger } from './log.ts';
import type { ClientId, Transport } from './ports.ts';
import type { Session } from './session.ts';

/** Sends to sockets by client id; silently skips connections that are gone. */
export class WsTransport implements Transport {
  private readonly sockets = new Map<ClientId, WebSocket>();

  add(id: ClientId, socket: WebSocket): void {
    this.sockets.set(id, socket);
  }

  remove(id: ClientId): void {
    this.sockets.delete(id);
  }

  send(client: ClientId, message: ServerMessage): void {
    const socket = this.sockets.get(client);
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }
}

/**
 * Connects WebSocket traffic to the session. Every frame is validated by
 * parseClientMessage; invalid frames are dropped and logged without their content.
 * Frames over the server's maxPayload are rejected by `ws` itself (close code 1009).
 */
export function attachSession(
  wss: WebSocketServer,
  session: Session,
  transport: WsTransport,
  opts: { release: string; log: Logger },
): void {
  let nextId = 1;
  wss.on('connection', (socket) => {
    const id: ClientId = `c${nextId++}`;
    transport.add(id, socket);
    opts.log.debug(`${id} connected`);
    transport.send(id, { type: 'hello', title: GAME_TITLE, release: opts.release });

    socket.on('message', (data: RawData, isBinary: boolean) => {
      const message = isBinary ? null : parseClientMessage(rawToString(data));
      if (!message) {
        opts.log.warn(`${id} sent an invalid message; dropped`);
        return;
      }
      session.handleMessage(id, message);
    });

    socket.on('close', (code) => {
      opts.log.debug(`${id} disconnected (${code})`);
      transport.remove(id);
      session.disconnect(id);
    });

    socket.on('error', (err) => opts.log.warn(`${id} socket error: ${err.message}`));
  });
}

function rawToString(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  return data.toString('utf8');
}
