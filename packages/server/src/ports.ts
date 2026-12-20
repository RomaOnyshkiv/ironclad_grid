import type { ServerMessage } from '@ironclad/shared';

/** Opaque id the transport assigns to each connection. */
export type ClientId = string;

/** How the session talks to clients. The ws adapter implements it; tests fake it. */
export interface Transport {
  send(client: ClientId, message: ServerMessage): void;
}

/** Time source, injectable so timeouts are testable with fake timers. */
export interface Clock {
  now(): number;
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** Answers whether user_photo/ has a photo for a player name. */
export interface PhotoLookup {
  has(name: string): boolean;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
};

export const noPhotos: PhotoLookup = { has: () => false };
