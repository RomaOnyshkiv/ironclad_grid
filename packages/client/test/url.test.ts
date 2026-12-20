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

describe('parseServerMessage', () => {
  it('accepts JSON objects with a type and rejects anything else', async () => {
    const { parseServerMessage } = await import('../src/net/client.ts');
    expect(parseServerMessage('{"type":"gameStart"}')).toEqual({ type: 'gameStart' });
    expect(parseServerMessage('nope')).toBeNull();
    expect(parseServerMessage('{"x":1}')).toBeNull();
    expect(parseServerMessage('null')).toBeNull();
    expect(parseServerMessage(new ArrayBuffer(2))).toBeNull();
  });
});
