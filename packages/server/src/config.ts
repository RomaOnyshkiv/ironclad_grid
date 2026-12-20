import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface ServerConfig {
  port: number;
  clientDir: string;
  release: string;
  rejoinTimeoutMs: number;
  /** Folder with player photos `<name>.png` (see user_photo/README.md). */
  userPhotoDir: string;
}

const DEFAULT_PORT = 8000;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePort(env.PORT),
    clientDir: env.CLIENT_DIR ?? fileURLToPath(new URL('../../client/dist', import.meta.url)),
    release: env.RELEASE_NAME ?? readBuiltRelease() ?? 'dev',
    rejoinTimeoutMs: parseRejoinTimeout(env.REJOIN_TIMEOUT),
    // packages/server/{src,dist}/config.* → <install root>/user_photo
    userPhotoDir:
      env.USER_PHOTO_DIR ?? fileURLToPath(new URL('../../../user_photo', import.meta.url)),
  };
}

export function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid PORT: ${raw}`);
  }
  return port;
}

const DEFAULT_REJOIN_TIMEOUT_S = 180;

/** REJOIN_TIMEOUT is given in whole seconds. */
export function parseRejoinTimeout(raw: string | undefined): number {
  if (raw === undefined || raw === '') return DEFAULT_REJOIN_TIMEOUT_S * 1000;
  const seconds = Number(raw);
  if (!Number.isInteger(seconds) || seconds <= 0) {
    throw new Error(`Invalid REJOIN_TIMEOUT (whole seconds > 0): ${raw}`);
  }
  return seconds * 1000;
}

function readBuiltRelease(): string | undefined {
  try {
    const raw: unknown = JSON.parse(
      readFileSync(new URL('./release.json', import.meta.url), 'utf8'),
    );
    if (typeof raw === 'object' && raw !== null && 'release' in raw) {
      return typeof raw.release === 'string' ? raw.release : undefined;
    }
  } catch {
    // No release.json when running from source: fall back to 'dev'.
  }
  return undefined;
}
