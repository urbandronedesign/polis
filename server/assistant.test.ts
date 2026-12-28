import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApi } from './api';
import { checkEntry, createAssistant } from './assistant';
import { createLab } from './lab';
import { KeyStore } from './secrets';
import { createSession } from './session';

const KEY = 'sk-ant-api03-TESTONLY-abc';
const got: { url?: string; method?: string; headers: http.IncomingHttpHeaders; body: string; closed: boolean }[] = [];
let mode = 'ok';
const upstream = http.createServer(async (q, r) => {
  const me = { url: q.url, method: q.method, headers: q.headers, body: '', closed: false };
  got.push(me);
  r.on('close', () => { me.closed = !r.writableFinished; });
  for await (const c of q) me.body += c;
  if (mode === 'redirect') return void r.writeHead(307, { Location: 'http://127.0.0.1:1/steal' }).end();
  if (mode === 'echo') return void r.writeHead(401, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { message: `bad key ${q.headers['x-api-key'] ?? q.headers.authorization}` } }));
  if (mode === 'slow') return void r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Set-Cookie': 'a=b' }).write('data: 1\n\n');
  r.writeHead(200, { 'Content-Type': 'application/json', 'Set-Cookie': 'a=b' }).end('{"data":[]}');
});
let up = '';
let app: http.Server;
let base = '';
let dir = '';
const SECRET = 's'.repeat(40);
const page: Record<string, string> = { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' };
/** Node's fetch does not let a program set Sec-Fetch-Site; http does. */
const ask = (method: string, url: string, body?: unknown, headers: object = page) => new Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
  const q = http.request(base + url, { method, headers: { ...headers } }, (r) => {
    let text = '';
    r.setEncoding('utf8').on('data', (d) => (text += d)).on('end', () => resolve({ status: r.statusCode!, text, headers: r.headers })).on('error', reject);
  });
  q.on('error', reject);
  q.end(body === undefined ? undefined : JSON.stringify(body));
});
const open = async (api: ReturnType<typeof createApi>) => {
  const s = http.createServer((q, r) => api(q, r, () => r.writeHead(404).end()));
  await new Promise<void>((d) => s.listen(0, '127.0.0.1', d));
  return s;
};

beforeAll(async () => {
  await new Promise<void>((d) => upstream.listen(0, '127.0.0.1', d));
  up = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}/v1`;
  dir = mkdtempSync(path.join(tmpdir(), 'polis-ai-'));
  app = await open(createApi({}, new KeyStore(null), undefined, { assistant: createAssistant(new KeyStore(dir, 'assistant'), { anthropic: up }), mcp: null, session: createSession({ secret: SECRET }) }));
  base = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
  Object.assign(page, createSession({ secret: SECRET }).pass(`127.0.0.1:${(app.address() as AddressInfo).port}`));
});
beforeEach(() => { mode = 'ok'; got.length = 0; });
afterAll(() => { for (const s of [app, upstream]) { s.close(); s.closeAllConnections(); } rmSync(dir, { recursive: true, force: true }); });

describe('keys and relay of the assistant', () => {
  it('stores a key encrypted, never gives it back, and adds it on the way out only', async () => {
    const put = await ask('PUT', '/api/assistant/anthropic', { key: KEY });
    expect(put.status).toBe(200);
    expect(put.text + (await ask('GET', '/api/assistant')).text).not.toContain(KEY);
    expect(JSON.parse(put.text).slots.anthropic).toMatchObject({ set: true, hasKey: true, where: 'internet' });
    if (process.platform === 'win32') for (const f of readdirSync(dir)) expect(readFileSync(path.join(dir, f)).toString('latin1')).not.toContain('sk-ant');

    const r = await ask('POST', '/api/assistant/anthropic/messages', { a: 1 }, { ...page, cookie: `c=1; ${page.cookie}`, Referer: 'http://x', Authorization: 'Bearer page' });
    expect(r.status).toBe(200);
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(got[0]).toMatchObject({ url: '/v1/messages', body: '{"a":1}', headers: { 'x-api-key': KEY, 'anthropic-version': '2026-10-21' } });
    for (const h of ['cookie', 'x-polis-page', 'referer', 'authorization', 'sec-fetch-site', 'origin']) expect(got[0].headers).not.toHaveProperty(h);
  }, 30_000);

  it('passes only the listed requests, and only from the page', async () => {
    for (const [m, u] of [['GET', '/messages'], ['POST', '/models?limit=100'], ['GET', '/models?limit=1&x'], ['POST', '/messages/batches'], ['DELETE', '/models'], ['GET', '/admin'], ['POST', '/files']]) {
      expect((await ask(m, `/api/assistant/anthropic${u}`)).status, `${m} ${u}`).toBe(403);
    }
    expect((await ask('POST', '/api/assistant/anthropic/messages', {}, {})).status).toBe(403);
    expect((await ask('POST', '/api/assistant/anthropic/messages', {}, { ...page, 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    // A local program can write the browser's headers, not the cookie.
    expect((await ask('POST', '/api/assistant/anthropic/messages', {}, { 'sec-fetch-site': 'same-origin' })).status).toBe(401);
    expect(got).toEqual([]);
  });

  it('lets joined files through, up to a limit', async () => {
    expect((await ask('POST', '/api/assistant/anthropic/messages', { data: 'x'.repeat(24_000_000) })).status).toBe(200);
    expect(got[0].body).toHaveLength(24_000_011);
    expect((await ask('POST', '/api/assistant/anthropic/messages', { data: 'x'.repeat(33_000_000) }).catch(() => ({ status: 413 }))).status).toBe(413);
    expect(got).toHaveLength(1);
  }, 30_000);

  it('takes the key out of an error, and follows no redirection', async () => {
    mode = 'echo';
    const r = await ask('POST', '/api/assistant/anthropic/messages', {});
    expect(r.status).toBe(401);
    expect(r.text).toContain('[clé]');
    expect(r.text).not.toContain(KEY);
    mode = 'redirect';
    const m = await ask('POST', '/api/assistant/anthropic/messages', {});
    expect(m).toMatchObject({ status: 502, headers: { 'x-polis-relay': 'unreachable' } });
    expect(m.headers.location).toBeUndefined();
  });

  it('stops the model when the page stops', async () => {
    mode = 'slow';
    await new Promise<void>((done) => {
      const q = http.request(`${base}/api/assistant/anthropic/messages`, { method: 'POST', headers: page }, (r) => r.once('data', () => { q.destroy(); done(); }));
      q.on('error', () => {});
      q.end('{}');
    });
    await vi.waitFor(() => expect(got[0].closed).toBe(true));
  });

  it('forgets the key when the address changes, and everything when erased', async () => {
    await ask('PUT', '/api/assistant/server', { url: up, key: 'secret1' });
    await ask('PUT', '/api/assistant/server', { url: up });
    await ask('GET', '/api/assistant/server/models');
    expect(got.at(-1)!.headers.authorization).toBe('Bearer secret1');
    const moved = await ask('PUT', '/api/assistant/server', { url: up.replace('127.0.0.1', 'localhost') });
    expect(JSON.parse(moved.text).slots.server).toMatchObject({ set: true, hasKey: false, where: 'here' });
    expect(JSON.parse((await ask('DELETE', '/api/assistant/server')).text).slots).toMatchObject({ server: { set: false }, anthropic: { set: true } });
    expect(await ask('GET', '/api/assistant/server/models')).toMatchObject({ status: 409, headers: { 'x-polis-relay': 'config' } });
  }, 30_000);

  it('sends nothing to another address than the page showed, and does not write it', async () => {
    await ask('PUT', '/api/assistant/server', { url: up });
    const old = { ...page, 'X-Polis-To': encodeURIComponent('http://127.0.0.1:1/v1') };
    for (const h of [old, page]) {
      const r = await ask('POST', '/api/assistant/server/chat/completions', { a: 1 }, h);
      expect(r).toMatchObject({ status: 409, headers: { 'x-polis-relay': 'moved' } });
      expect(r.text).not.toContain(up);
    }
    expect((await ask('GET', '/api/assistant/server/models', undefined, old)).status).toBe(409);
    expect(got).toEqual([]);
    expect((await ask('POST', '/api/assistant/server/chat/completions', { a: 1 }, { ...page, 'X-Polis-To': encodeURIComponent(up) })).status).toBe(200);
    expect(got).toHaveLength(1);
    expect(got[0].headers).not.toHaveProperty('x-polis-to');
  }, 30_000);

  it('says when a server does not answer', async () => {
    await ask('PUT', '/api/assistant/server', { url: 'http://127.0.0.1:1' });
    expect(await ask('GET', '/api/assistant/server/models')).toMatchObject({ status: 502, headers: { 'x-polis-relay': 'unreachable' } });
  }, 30_000);

  it.each([
    ['anthropic', { key: 'sk-ant-oat01-x' }, 'abonnement'], ['anthropic', { key: 'sk-ant-admin01-x' }, 'administration'], ['anthropic', { key: 'hello' }, 'sk-ant-api'], ['anthropic', {}, 'Collez'],
    ['cloud', { url: 'http://api.example.com' }, 'https'], ['cloud', { url: 'https://192.168.1.20' }, 'réseau'], ['server', { url: 'http://api.example.com' }, 'https'], ['server', { url: 'ftp://x' }, 'non valide'],
    ['server', { url: 'http://pc:8000', key: 'a\r\nX: y' }, 'inattendus'],
  ])('refuses %s %j', (slot, given, why) => expect(() => checkEntry(slot as 'server', given)).toThrow(why));

  it('a shared Polis keeps no key and opens no address given by a visitor', async () => {
    const lab = createLab({ address: '192.168.1.20', code: 'ABCD-EFGH' });
    const s = await open(createApi({}, new KeyStore(null), lab, { assistant: createAssistant(new KeyStore(null), { lab: true, anthropic: up }), mcp: null }));
    const before = base;
    base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    try {
      expect(JSON.parse((await ask('GET', '/api/assistant')).text).lab).toBe(true);
      expect((await ask('PUT', '/api/assistant/anthropic', { key: KEY })).status).toBe(403);
      expect((await ask('PUT', '/api/assistant/server', { url: up })).status).toBe(403);
      expect((await ask('POST', '/api/assistant/anthropic/messages', {})).status).toBe(403);
      expect((await ask('GET', '/api/mcp')).status).toBe(404);
      expect((await ask('POST', '/mcp/call', {}, {})).status).toBe(404);
      expect(got).toEqual([]);
    } finally {
      base = before;
      s.close();
    }
  });
});
