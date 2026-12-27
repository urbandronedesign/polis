import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fromPolisPage } from './guard';
import { KeyStore, looksLikeKey } from './secrets';

describe('only the Polis page may use the local routes', () => {
  const ok = { host: 'localhost:5173', 'sec-fetch-site': 'same-origin' };
  it('accepts its own page', () => {
    expect(fromPolisPage(ok)).toBe(true);
    expect(fromPolisPage({ ...ok, origin: 'http://localhost:5173' })).toBe(true);
  });
  it.each([
    ['another site', { ...ok, 'sec-fetch-site': 'cross-site' }],
    ['another local port', { ...ok, 'sec-fetch-site': 'same-site' }],
    ['a typed address', { ...ok, 'sec-fetch-site': 'none' }],
    ['no browser header', { host: 'localhost:5173' }],
    ['a rebound name', { ...ok, host: 'evil.example:5173' }],
    ['a lookalike host', { ...ok, host: 'localhost.evil.example' }],
    ['a foreign origin', { ...ok, origin: 'https://evil.example' }],
  ])('refuses %s', (_, h) => expect(fromPolisPage(h)).toBe(false));
});

describe('Cesium key', () => {
  it('has the shape of a token', () => {
    expect(looksLikeKey('eyJhbGciOi.eyJqdGkiOi.abc-_1')).toBe(true);
    for (const x of ['', 'hello', 'eyJa.b', 'eyJa.b.c d', 3, null]) expect(looksLikeKey(x)).toBe(false);
  });
  it.runIf(process.platform === 'win32')('is unreadable on disk, and read back by the same account', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'polis-key-'));
    try {
      const key = 'eyJhbGciOi.eyJqdGkiOi.not-a-real-key';
      await new KeyStore(dir).set(key);
      const onDisk = readFileSync(path.join(dir, 'cesium-key.dpapi'));
      expect(onDisk.includes('eyJ')).toBe(false);
      expect(await new KeyStore(dir).get()).toBe(key);
      const s = new KeyStore(dir);
      await s.clear();
      expect(await s.get()).toBeNull();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
