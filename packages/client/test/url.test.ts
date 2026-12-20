import { describe, expect, it } from 'vitest';
import { wsUrl } from '../src/net/url.ts';

describe('wsUrl', () => {
  it('uses ws for http pages', () => {
    expect(wsUrl({ protocol: 'http:', host: 'pi.local:8000' })).toBe('ws://pi.local:8000/ws');
  });

  it('uses wss for https pages', () => {
    expect(wsUrl({ protocol: 'https:', host: 'example' })).toBe('wss://example/ws');
  });
});
