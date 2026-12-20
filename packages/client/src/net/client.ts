import type { ClientMessage, ServerMessage } from '@ironclad/shared';
import { wsUrl } from './url.ts';

export type NetEvent = ServerMessage | { type: 'socketOpen' } | { type: 'socketClosed' };

/**
 * One WebSocket connection to the game server. No automatic reconnect: after a drop the
 * player reconnects explicitly and rejoins with their name and secret.
 */
export class NetClient {
  private socket: WebSocket | null = null;
  private readonly listener: (event: NetEvent) => void;

  constructor(listener: (event: NetEvent) => void) {
    this.listener = listener;
  }

  connect(location: Pick<Location, 'protocol' | 'host'> = window.location): void {
    this.socket?.close();
    const socket = new WebSocket(wsUrl(location));
    this.socket = socket;
    socket.addEventListener('open', () => this.listener({ type: 'socketOpen' }));
    socket.addEventListener('close', () => {
      if (this.socket === socket) this.listener({ type: 'socketClosed' });
    });
    socket.addEventListener('message', (event: MessageEvent<unknown>) => {
      const message = parseServerMessage(event.data);
      if (message) this.listener(message);
    });
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }
}

/** The server is trusted, but frames are still checked to be JSON objects with a type. */
export function parseServerMessage(data: unknown): ServerMessage | null {
  if (typeof data !== 'string') return null;
  try {
    const value: unknown = JSON.parse(data);
    if (typeof value === 'object' && value !== null && 'type' in value) {
      return value as ServerMessage;
    }
  } catch {
    // ignore malformed frames
  }
  return null;
}
