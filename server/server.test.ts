import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fetchDocument, isPublicAddress, Refused } from './documentFetch';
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

describe('document fetch', () => {
  it.each(['127.0.0.1', '10.0.0.5', '192.168.1.1', '172.20.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::7f00:1', '2002:7f00:1::', 'x'])(
    'treats %s as not public', (ip) => expect(isPublicAddress(ip)).toBe(false));
  it.each(['8.8.8.8', '172.32.0.1', '2a01:e0a::1', '2001:4860:4860::8888'])('treats %s as public', (ip) => expect(isPublicAddress(ip)).toBe(true));
  it.each(['http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://localhost/', 'file:///c:/x', 'http://a:b@example.com/', 'http://example.com:8080/', 'nonsense'])(
    'refuses %s', async (u) => { await expect(fetchDocument(u)).rejects.toBeInstanceOf(Refused); });

  let srv: http.Server;
  let base = '';
  const open = () => ({ allowed: (ip: string) => ip === '127.0.0.1' || ip === '::1', ports: [String((srv.address() as AddressInfo).port)] });
  beforeAll(async () => {
    srv = http.createServer((q, r) => {
      if (q.url === '/pdf') { r.setHeader('Content-Type', 'application/octet-stream'); r.end('%PDF-1.7 x'); }
      else if (q.url === '/to-pdf') { r.statusCode = 302; r.setHeader('Location', '/pdf'); r.end(); }
      else if (q.url === '/to-private') { r.statusCode = 302; r.setHeader('Location', 'http://192.168.1.1/'); r.end(); }
      else if (q.url === '/loop') { r.statusCode = 302; r.setHeader('Location', '/loop'); r.end(); }
      else if (q.url === '/json') { r.setHeader('Content-Type', 'application/json'); r.end('{}'); }
      else if (q.url === '/big') { r.setHeader('Content-Type', 'text/plain'); r.end('x'.repeat(5000)); }
      else { r.statusCode = 404; r.end(); }
    });
    await new Promise<void>((done) => srv.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  });
  afterAll(() => { srv.close(); });
  it('reads a PDF, also through a redirect', async () => {
    expect((await fetchDocument(`${base}/pdf`, open())).type).toBe('application/pdf');
    expect((await fetchDocument(`${base}/to-pdf`, open())).body.toString()).toContain('%PDF-');
  });
  it('checks every redirect, the type and the size', async () => {
    for (const p of ['to-private', 'loop', 'json']) await expect(fetchDocument(`${base}/${p}`, open())).rejects.toBeInstanceOf(Refused);
    await expect(fetchDocument(`${base}/big`, { ...open(), maxBytes: 1000 })).rejects.toBeInstanceOf(Refused);
    await expect(fetchDocument(`${base}/none`, open())).rejects.toThrow('404');
  });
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
