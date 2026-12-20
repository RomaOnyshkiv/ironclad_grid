import type { ClientMessage, ServerMessage } from '@ironclad/shared';
import type { ClientId, Clock, PhotoLookup, Transport } from '../src/ports.ts';
import { Session, type SessionOptions } from '../src/session.ts';

export class FakeTransport implements Transport {
  readonly sent: { client: ClientId; message: ServerMessage }[] = [];

  send(client: ClientId, message: ServerMessage): void {
    this.sent.push({ client, message });
  }

  to(client: ClientId): ServerMessage[] {
    return this.sent.filter((s) => s.client === client).map((s) => s.message);
  }

  last(client: ClientId): ServerMessage | undefined {
    return this.to(client).at(-1);
  }

  lastOf<T extends ServerMessage['type']>(
    client: ClientId,
    type: T,
  ): Extract<ServerMessage, { type: T }> | undefined {
    return this.to(client)
      .filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type)
      .at(-1);
  }

  clear(): void {
    this.sent.length = 0;
  }
}

/** A manual clock: timers fire only when advanced. */
export class FakeClock implements Clock {
  private time = 1_000_000;
  private timers = new Map<number, { at: number; callback: () => void }>();
  private nextHandle = 1;

  now(): number {
    return this.time;
  }

  setTimeout(callback: () => void, ms: number): unknown {
    const handle = this.nextHandle++;
    this.timers.set(handle, { at: this.time + ms, callback });
    return handle;
  }

  clearTimeout(handle: unknown): void {
    this.timers.delete(handle as number);
  }

  advance(ms: number): void {
    this.time += ms;
    for (const [handle, timer] of [...this.timers]) {
      if (timer.at <= this.time) {
        this.timers.delete(handle);
        timer.callback();
      }
    }
  }

  get pending(): number {
    return this.timers.size;
  }
}

export function photos(...names: string[]): PhotoLookup {
  return { has: (name) => names.includes(name) };
}

export function setup(opts: Partial<SessionOptions> = {}) {
  const transport = new FakeTransport();
  const clock = new FakeClock();
  const session = new Session({ transport, clock, ...opts });
  const send = (client: ClientId, message: ClientMessage) => session.handleMessage(client, message);
  const join = (
    client: ClientId,
    name: string,
    secret = 'pass',
    skin: 'classic' | 'photo' = 'classic',
  ) => send(client, { type: 'join', name, secret, skin });
  return { session, transport, clock, send, join };
}
