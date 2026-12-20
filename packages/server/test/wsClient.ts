import type { ClientMessage, ServerMessage } from '@ironclad/shared';
import { WebSocket } from 'ws';

type Of<T extends ServerMessage['type']> = Extract<ServerMessage, { type: T }>;

/** A real WebSocket client that records messages and can await specific ones. */
export class TestClient {
  readonly messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  closeCode: number | null = null;
  readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.on('message', (data) => {
      this.messages.push(JSON.parse(String(data)) as ServerMessage);
      for (const w of this.waiters) w();
    });
    socket.on('close', (code) => {
      this.closeCode = code;
      for (const w of this.waiters) w();
    });
  }

  static async connect(port: number): Promise<TestClient> {
    const socket = new WebSocket(`ws://localhost:${port}/ws`);
    const client = new TestClient(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('open', () => resolve());
      socket.once('error', reject);
    });
    await client.next('hello');
    return client;
  }

  send(message: ClientMessage | string): void {
    this.socket.send(typeof message === 'string' ? message : JSON.stringify(message));
  }

  join(name: string, secret = 'pass', skin: 'classic' | 'photo' = 'classic'): void {
    this.send({ type: 'join', name, secret, skin });
  }

  /** Resolves with the first message (seen after `from`) of a type that satisfies `match`. */
  async next<T extends ServerMessage['type']>(
    type: T,
    match: (m: Of<T>) => boolean = () => true,
    from = 0,
    timeoutMs = 3000,
  ): Promise<Of<T>> {
    const find = () =>
      this.messages.slice(from).find((m): m is Of<T> => m.type === type && match(m as Of<T>));
    const found = find();
    if (found) return found;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out waiting for ${type}`)), timeoutMs);
      const check = () => {
        const m = find();
        if (m) {
          clearTimeout(timer);
          this.waiters = this.waiters.filter((w) => w !== check);
          resolve(m);
        }
      };
      this.waiters.push(check);
    });
  }

  /** Index to pass as `from` to only consider messages arriving after this point. */
  mark(): number {
    return this.messages.length;
  }

  async closed(timeoutMs = 3000): Promise<number> {
    if (this.closeCode !== null) return this.closeCode;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for close')), timeoutMs);
      this.waiters.push(() => {
        if (this.closeCode !== null) {
          clearTimeout(timer);
          resolve(this.closeCode);
        }
      });
    });
  }

  close(): void {
    this.socket.close();
  }
}
