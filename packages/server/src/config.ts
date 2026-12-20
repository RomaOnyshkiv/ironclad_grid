import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface ServerConfig {
  port: number;
  clientDir: string;
  release: string;
}

const DEFAULT_PORT = 8000;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    port: parsePort(env.PORT),
    clientDir: env.CLIENT_DIR ?? fileURLToPath(new URL('../../client/dist', import.meta.url)),
    release: env.RELEASE_NAME ?? readBuiltRelease() ?? 'dev',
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
