import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { SERVICES } from './proxy';
import { KeyStore } from './secrets';
import { serve, type Serving } from './serve';
import { createSession } from './session';

let dir = '';
let polis: Serving;
let upstream: http.Server;
let gaveUp: () => void;
const abandoned = new Promise<void>((r) => (gaveUp = r));

/** Raw requests: fetch() would not let the tests choose Host or Sec-Fetch-Site, nor send « .. ». */
function ask(url: string, { headers = {}, method = 'GET', body = '' }: { headers?: http.OutgoingHttpHeaders; method?: string; body?: string } = {}) {
  const { port, host } = new URL(polis.url);
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((resolve, reject) => {
    http.request({ host: '127.0.0.1', port, path: url, method, headers: { host, ...headers } }, (r) => {
      let text = '';
      r.on('data', (c) => (text += c)).on('end', () => resolve({ status: r.statusCode!, headers: r.headers, text }));
    }).on('error', reject).end(body);
  });
}
const SECRET = 's'.repeat(40);
const page: http.OutgoingHttpHeaders = { 'sec-fetch-site': 'same-origin' };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-serve-'));
  const dist = path.join(dir, 'dist');
  mkdirSync(path.join(dist, 'assets'), { recursive: true });
  writeFileSync(path.join(dist, 'index.html'), '<title>Polis</title>');
  writeFileSync(path.join(dist, 'assets', 'a.js'), '1');
  writeFileSync(path.join(dir, 'secret.txt'), 'secret');
  upstream = http.createServer((q, r) => {
    if (q.url === '/slow') return void q.on('close', () => gaveUp());
    let body = '';
    q.on('data', (c) => (body += c)).on('end', () => {
      r.writeHead(q.url === '/teapot' ? 418 : 200, { 'Content-Type': 'application/json', 'Set-Cookie': 'track=1' });
      r.end(JSON.stringify({ url: q.url, method: q.method, headers: q.headers, body }));
    });
  });
  await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  const session = createSession({ secret: SECRET });
  const api = createApi({ '/api/one': at, '/api/one-fallback': at, '/api/dead': 'http://127.0.0.1:1' }, new KeyStore(path.join(dir, 'data')), undefined, { session });
  polis = await serve(dist, 0, session, api);
  Object.assign(page, session.pass(new URL(polis.url).host));
});
afterAll(() => {
  polis.close();
  upstream.close();
  upstream.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
});

describe('the built page', () => {
  it('is served with a policy that lets only its own scripts run', async () => {
    const r = await ask('/', { headers: { ...page, 'sec-fetch-site': 'none' } });
    expect(r.status).toBe(200);
    expect(r.text).toContain('Polis');
    expect(r.headers['content-security-policy']).toContain("script-src 'self'");
    for (const same of ['/INDEX.HTML', '/index%2ehtml', '/?x=1']) expect((await ask(same, { headers: page })).headers['content-security-policy']).toContain('frame-ancestors');
    expect((await ask('/assets/a.js')).headers['content-type']).toBe('text/javascript');
  });
  it.each(['/../secret.txt', '/%2e%2e/secret.txt', '/..%5csecret.txt', '/assets/..%2f..%2fsecret.txt', '/assets', '/none.js', '/%', '/%00'])('gives nothing for %s', async (url) => {
    const r = await ask(url);
    expect(r.status).toBe(404);
    expect(r.text).toBe('');
  });
  it('refuses another host name', async () => expect((await ask('/', { headers: { host: 'evil.example' } })).status).toBe(403));
  it('listens on this computer only, and does not move when the port is taken', async () => {
    expect(new URL(polis.url).hostname).toBe('127.0.0.1');
    await expect(serve(dir, Number(new URL(polis.url).port))).rejects.toMatchObject({ code: 'EADDRINUSE' });
  });
});

describe('/api', () => {
  it.each(['/api/one/x', '/api/secret/cesium', '/api/gpu-reglement', '/api', '/API/one/x', '/api/unknown'])('refuses %s to anyone but the page', async (url) => {
    for (const headers of [{}, { 'sec-fetch-site': 'cross-site' }, { ...page, host: 'evil.example' }, { ...page, origin: 'https://evil.example' }]) {
      expect((await ask(url, { headers })).status).toBe(403);
    }
  });
  it('passes a request on, without what identifies this computer', async () => {
    const r = await ask('/api/one/a/b?q=1%202', { method: 'POST', body: 'hello', headers: { ...page, cookie: `c=1; ${page.cookie}`, referer: 'http://localhost/', accept: 'text/x', 'content-length': 5 } });
    const got = JSON.parse(r.text) as { url: string; method: string; body: string; headers: http.IncomingHttpHeaders };
    expect(got).toMatchObject({ url: '/a/b?q=1%202', method: 'POST', body: 'hello' });
    expect(got.headers.accept).toBe('text/x');
    expect(got.headers.referer).toBe('http://localhost/'); // Overpass wants one
    for (const h of ['cookie', 'origin', 'sec-fetch-site']) expect(got.headers[h]).toBeUndefined();
    expect(r.headers['set-cookie']).toBeUndefined();
  });
  it('keeps the service’s status, tells two similar names apart, and says when one is down', async () => {
    expect((await ask('/api/one/teapot', { headers: page })).status).toBe(418);
    expect(JSON.parse((await ask('/api/one-fallback/x', { headers: page })).text).url).toBe('/x');
    expect((await ask('/api/dead/x', { headers: page })).status).toBe(502);
    expect((await ask('/api/unknown/x', { headers: page })).status).toBe(404);
  });
  it('stops the service’s work when the page gives up', async () => {
    const { port, host } = new URL(polis.url);
    const q = http.get({ host: '127.0.0.1', port, path: '/api/one/slow', headers: { host, ...page } }).on('error', () => {});
    setTimeout(() => q.destroy(), 200);
    await abandoned;
  });
  it('answers for its own routes', async () => {
    expect((await ask('/api/fetch?url=https://example.com/r.pdf', { headers: page })).status).toBe(404); // no route fetches an address the page names
    expect((await ask('/api/gpu-reglement?gpuDocId=x', { headers: page })).status).toBe(400);
    expect(JSON.parse((await ask('/api/secret/cesium', { headers: page })).text).key).toBeNull();
  });
  it('only knows public https services, and Ollama here', () => {
    for (const [name, to] of Object.entries(SERVICES)) expect(to).toMatch(name === '/api/ollama' ? /^http:\/\/127\.0\.0\.1:/ : /^https:\/\//);
  });
});
