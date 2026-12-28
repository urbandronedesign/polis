import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { connectorsRoute } from './connectors';
import { KeyStore } from './secrets';
import { createSession } from './session';

const SECRET = 's'.repeat(40);
const PK = 'pk.eyJTESTONLY.abc-DEF';
const got: { url: string; headers: http.IncomingHttpHeaders }[] = [];
let mode = 'ok';
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const upstream = http.createServer((q, r) => {
  got.push({ url: q.url!, headers: q.headers });
  if (mode === 'redirect') return void r.writeHead(302, { Location: 'http://127.0.0.1:1/steal' }).end();
  if (mode === 'html') return void r.writeHead(200, { 'Content-Type': 'text/html' }).end('<script>1</script>');
  if (mode === 'svg') return void r.writeHead(200, { 'Content-Type': 'image/svg+xml' }).end('<svg/>');
  if (mode === 'no') return void r.writeHead(401).end(`bad ${q.url}`);
  if (mode === 'cut') { r.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': 100 }); r.write(PNG); return void setTimeout(() => r.destroy(), 30); }
  if (mode === 'big') return void r.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.alloc(8_000_001));
  if (/GetCapabilities/.test(q.url!)) return void r.writeHead(200, { 'Content-Type': 'text/xml' }).end('<WMS_Capabilities/>');
  r.writeHead(200, { 'Content-Type': 'image/png', 'Set-Cookie': 'a=b' }).end(PNG);
});
let own = '';
let base = '';
let dir = '';
let app: http.Server;
const page: Record<string, string> = { 'sec-fetch-site': 'same-origin', 'Content-Type': 'application/json' };
const ask = (method: string, url: string, body?: unknown, headers: object = page) => new Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
  const q = http.request(base + url, { method, headers: { ...headers } }, (r) => {
    let text = '';
    r.setEncoding('latin1').on('data', (d) => (text += d)).on('end', () => resolve({ status: r.statusCode!, text: Buffer.from(text, 'latin1').toString(), headers: r.headers })).on('error', reject);
  });
  q.on('error', reject);
  q.end(body === undefined ? undefined : JSON.stringify(body));
});
const listen = async (s: http.Server) => { await new Promise<void>((d) => s.listen(0, '127.0.0.1', d)); return `http://127.0.0.1:${(s.address() as AddressInfo).port}`; };
const xyz = (more: object = {}) => ({ kind: 'xyz', name: 'École', url: `${own}/t/{z}/{x}/{y}.png`, auth: 'none', ...more });

beforeAll(async () => {
  own = await listen(upstream);
  dir = mkdtempSync(path.join(tmpdir(), 'polis-cx-'));
  const session = createSession({ secret: SECRET });
  app = http.createServer((q, r) => createdApi(q, r, () => r.writeHead(404).end()));
  const createdApi = createApi({}, new KeyStore(null), undefined, { mcp: null, session, connectors: connectorsRoute(new KeyStore(dir, 'connectors')) });
  base = await listen(app);
  const { createHash } = await import('node:crypto');
  page.cookie = `polis-${new URL(base).port}=${SECRET}`;
  page['X-Polis-Page'] = createHash('sha256').update(`${SECRET} key`).digest().toString('base64url');
});
afterAll(() => { app.close(); upstream.close(); rmSync(dir, { recursive: true, force: true }); });
beforeEach(() => { got.length = 0; mode = 'ok'; });

describe('connectors', () => {
  it('keeps a provider’s key, tells only that it is there, and gives it when asked', async () => {
    const saved = await ask('PUT', '/api/connectors/mapbox', { key: PK });
    expect(saved.status).toBe(200);
    expect(saved.text).not.toContain(PK);
    expect(JSON.parse(saved.text).list).toEqual([{ id: 'mapbox', kind: 'service', hasKey: true }]);
    expect(JSON.parse((await ask('GET', '/api/connectors/mapbox/key')).text)).toEqual({ key: PK });
    for (const f of readdirSync(dir)) expect(readFileSync(path.join(dir, f), 'latin1')).not.toContain(PK);
  }, 30_000);

  it('refuses a secret Mapbox token, and says why', async () => {
    const r = await ask('PUT', '/api/connectors/mapbox', { key: 'sk.eyJTESTONLY.abc' });
    expect(r.status).toBe(400);
    expect(r.text).toContain('jeton secret');
    expect(r.text).not.toContain('eyJTESTONLY');
  });

  it('answers nobody but the page', async () => {
    expect((await ask('GET', '/api/connectors/mapbox/key', undefined, {})).status).toBeGreaterThanOrEqual(400);
    expect((await ask('GET', '/api/connectors/mapbox/key', undefined, { ...page, 'X-Polis-Page': 'wrong' })).status).toBeGreaterThanOrEqual(400);
  });

  it.each([
    ['query', 'apikey', (g: typeof got) => g[0].url === '/t/3/2/1.png?apikey=s3cret'],
    ['header', 'X-Key', (g: typeof got) => g[0].headers['x-key'] === 's3cret'],
    ['bearer', '', (g: typeof got) => g[0].headers.authorization === 'Bearer s3cret'],
    ['basic', 'élève', (g: typeof got) => g[0].headers.authorization === `Basic ${Buffer.from('élève:s3cret').toString('base64')}`],
  ] as const)('signs a request to the person’s server: %s', async (auth, field, right) => {
    const saved = await ask('PUT', '/api/connectors/own-test1', xyz({ auth, field, secret: 's3cret' }));
    expect(saved.status, saved.text).toBe(200);
    expect(saved.text).not.toContain('s3cret');
    const r = await ask('GET', '/api/connectors/own-test1/tile/3/2/1');
    expect(r.status).toBe(200);
    expect(r.headers['set-cookie']).toBeUndefined();
    expect(r.headers['cache-control']).toBe('no-store');
    expect(right(got)).toBe(true);
    expect(got[0].headers.cookie).toBeUndefined();
    expect(got[0].headers['x-polis-page']).toBeUndefined();
    expect((await ask('GET', '/api/connectors/own-test1/key')).status).toBe(404);
  }, 30_000);

  it('does not carry a secret to another server', async () => {
    await ask('PUT', '/api/connectors/own-test2', xyz({ auth: 'bearer', secret: 's3cret' }));
    expect((await ask('PUT', '/api/connectors/own-test2', xyz({ auth: 'bearer', name: 'Autre nom' }))).status).toBe(200);
    expect((await ask('PUT', '/api/connectors/own-test2', xyz({ auth: 'bearer', url: 'https://other.example/{z}/{x}/{y}' }))).status).toBe(400);
  }, 30_000);

  it('follows no redirection, and passes on only plain images', async () => {
    await ask('PUT', '/api/connectors/own-test3', xyz());
    for (const m of ['redirect', 'html', 'svg', 'big', 'cut']) {
      mode = m;
      expect((await ask('GET', '/api/connectors/own-test3/tile/3/2/1')).status, m).toBe(502);
    }
    mode = 'no';
    const r = await ask('GET', '/api/connectors/own-test3/tile/3/2/1');
    expect(r.status).toBe(403);
    expect(r.text).not.toContain('/t/3');
    expect(got).toHaveLength(6);
  }, 30_000);

  it('takes numbers of the map only', async () => {
    for (const t of ['3/8/1', '25/0/0', '3/-1/0', '3/2/1/../..', '3/2/%2e%2e']) expect((await ask('GET', `/api/connectors/own-test3/tile/${t}`)).status, t).toBeGreaterThanOrEqual(400);
    expect(got).toHaveLength(0);
  });

  it('asks a WMS for its layers, then for one', async () => {
    await ask('PUT', '/api/connectors/own-wms1', { kind: 'wms', name: 'W', url: `${own}/ows?map=a.map&SERVICE=WMS&REQUEST=GetCapabilities`, auth: 'none' });
    expect((await ask('GET', '/api/connectors/own-wms1/tile/0/0/0')).status).toBe(409);
    expect(JSON.parse((await ask('GET', '/api/connectors/own-wms1/layers')).text).xml).toBe('<WMS_Capabilities/>');
    await ask('PUT', '/api/connectors/own-wms1', { kind: 'wms', name: 'W', url: `${own}/ows?map=a.map`, auth: 'none', layers: 'plu', version: '1.3.0' });
    expect((await ask('GET', '/api/connectors/own-wms1/tile/0/0/0')).status).toBe(200);
    const q = new URL(got.at(-1)!.url, own).searchParams;
    expect([q.get('map'), q.get('LAYERS'), q.get('CRS'), q.get('REQUEST')]).toEqual(['a.map', 'plu', 'EPSG:3857', 'GetMap']);
  }, 30_000);

  it('forgets', async () => {
    const r = await ask('DELETE', '/api/connectors/mapbox');
    expect(JSON.parse(r.text).list.map((c: { id: string }) => c.id)).not.toContain('mapbox');
    expect((await ask('GET', '/api/connectors/mapbox/key')).status).toBe(404);
    expect((await ask('GET', '/api/connectors/__proto__/key')).status).toBe(404);
    expect((await ask('GET', '/api/connectors/constructor/key')).status).toBe(404);
  }, 30_000);
});
