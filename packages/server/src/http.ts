import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { PhotoStore } from './userPhotos.ts';

const PHOTO_PREFIX = '/user-photo/';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
};

export interface HttpHandlerOptions {
  clientDir: string;
  release: string;
  /** Extra non-sensitive status fields for /health (e.g. the session phase). */
  status?: () => Record<string, string>;
  photos?: PhotoStore;
}

export function createHttpHandler(opts: HttpHandlerOptions) {
  const root = normalize(opts.clientDir + sep);

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'text/plain; charset=utf-8', 'Method Not Allowed');
      return;
    }
    const pathname = safePathname(req.url);
    if (pathname === null) {
      send(res, 400, 'text/plain; charset=utf-8', 'Bad Request');
      return;
    }
    if (pathname === '/health') {
      const body = { ...health(opts.release), ...opts.status?.() };
      send(res, 200, 'application/json; charset=utf-8', JSON.stringify(body));
      return;
    }
    if (pathname.startsWith(PHOTO_PREFIX)) {
      await servePhoto(opts.photos, pathname.slice(PHOTO_PREFIX.length), req, res);
      return;
    }
    await serveStatic(root, pathname, req, res);
  };
}

export function health(release: string) {
  return { status: 'ok', release } as const;
}

/** Decodes the URL path; returns null for malformed encodings or NUL bytes. */
export function safePathname(url: string | undefined): string | null {
  try {
    const pathname = decodeURIComponent(new URL(url ?? '/', 'http://localhost').pathname);
    return pathname.includes('\0') ? null : pathname;
  } catch {
    return null;
  }
}

/** Resolves a request path inside root, or null if it would escape it. */
export function resolveInside(root: string, pathname: string): string | null {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const full = normalize(join(root, relative));
  return full.startsWith(root) ? full : null;
}

/** Serves a player's photo; the store validates the name and the file. */
async function servePhoto(
  photos: PhotoStore | undefined,
  name: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const file = photos?.find(name) ?? null;
  if (file === null) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
    return;
  }
  await serveFile(file, 'image/png', req, res, { 'Cache-Control': 'no-cache' });
}

async function serveStatic(
  root: string,
  pathname: string,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const file = resolveInside(root, pathname);
  if (file === null) {
    send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
    return;
  }
  await serveFile(file, CONTENT_TYPES[extname(file)] ?? 'application/octet-stream', req, res);
}

async function serveFile(
  file: string,
  contentType: string,
  req: IncomingMessage,
  res: ServerResponse,
  headers: Record<string, string> = {},
): Promise<void> {
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
  } catch {
    send(res, 404, 'text/plain; charset=utf-8', 'Not Found');
  }
}

function send(res: ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
  res.end(body);
}
