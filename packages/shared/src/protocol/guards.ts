import { DIRECTIONS, LIVES_OPTIONS, type Direction, type Lives, type Mode } from '../types.ts';
import type { ClientMessage, ConfigureMessage, InputMessage, JoinMessage } from './messages.ts';

/** Defense in depth: the ws server also caps payloads at 1 KB. */
export const MAX_MESSAGE_CHARS = 1024;

const NAME_PATTERN = /^[A-Za-z0-9 _-]{1,16}$/;
const SECRET_MIN = 4;
const SECRET_MAX = 32;

type Obj = Record<string, unknown>;

/**
 * Parses and validates a raw WebSocket text frame from a client.
 * Returns a freshly built message containing only known fields, or null if invalid.
 */
export function parseClientMessage(raw: string): ClientMessage | null {
  if (raw.length > MAX_MESSAGE_CHARS) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;

  switch (value.type) {
    case 'join':
      return parseJoin(value);
    case 'configure':
      return parseConfigure(value);
    case 'input':
      return parseInput(value);
    case 'playAgain':
      return { type: 'playAgain' };
    default:
      return null;
  }
}

export function isValidName(name: unknown): name is string {
  return typeof name === 'string' && NAME_PATTERN.test(name) && name.trim() === name;
}

export function isValidSecret(secret: unknown): secret is string {
  if (typeof secret !== 'string') return false;
  if (secret.length < SECRET_MIN || secret.length > SECRET_MAX) return false;
  // No control characters (C0 range and DEL).
  for (let i = 0; i < secret.length; i++) {
    const code = secret.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

function parseJoin(v: Obj): JoinMessage | null {
  const { name, secret, skin } = v;
  if (!isValidName(name) || !isValidSecret(secret)) return null;
  if (skin !== 'classic' && skin !== 'photo') return null;
  return { type: 'join', name, secret, skin };
}

function parseConfigure(v: Obj): ConfigureMessage | null {
  const { mode, lives } = v;
  if (!isMode(mode) || !isLives(lives)) return null;
  return { type: 'configure', mode, lives };
}

function parseInput(v: Obj): InputMessage | null {
  const { seq, dir, fire } = v;
  if (typeof seq !== 'number' || !Number.isSafeInteger(seq) || seq < 0) return null;
  if (dir !== null && !isDirection(dir)) return null;
  if (typeof fire !== 'boolean') return null;
  return { type: 'input', seq, dir, fire };
}

function isObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isMode(v: unknown): v is Mode {
  return v === 1 || v === 2;
}

function isLives(v: unknown): v is Lives {
  return LIVES_OPTIONS.includes(v as Lives);
}

function isDirection(v: unknown): v is Direction {
  return DIRECTIONS.includes(v as Direction);
}
