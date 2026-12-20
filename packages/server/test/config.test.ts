import { describe, expect, it } from 'vitest';
import { loadConfig, parsePort } from '../src/config.ts';

describe('config', () => {
  it('defaults the port to 8000 and parses valid ports', () => {
    expect(parsePort(undefined)).toBe(8000);
    expect(parsePort('')).toBe(8000);
    expect(parsePort('8099')).toBe(8099);
  });

  it.each(['abc', '-1', '70000', '80.5'])('rejects invalid port %s', (raw) => {
    expect(() => parsePort(raw)).toThrow(/Invalid PORT/);
  });

  it('reads release and client dir from env', () => {
    const config = loadConfig({ PORT: '1234', RELEASE_NAME: 'R-01-02-3', CLIENT_DIR: '/x' });
    expect(config).toEqual({ port: 1234, clientDir: '/x', release: 'R-01-02-3' });
  });

  it('falls back to dev when no release is known', () => {
    expect(loadConfig({}).release).toBe('dev');
  });
});
