import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApi } from './api';
import { createAssistant } from './assistant';
import { createMcp } from './mcp';
import { KeyStore } from './secrets';
import { createSession, sameSession } from './session';

let server: http.Server;
let host = '';
let clock = 0;
const opened: string[] = [];
const session = createSession({ secret: undefined, open: (url) => opened.push(url), now: () => clock });
const ask = (method: string, path: string, headers: http.OutgoingHttpHeaders = {}) => new Promise<{ status: number; text: string; cookie: string }>((resolve, reject) => {
  http.request({ host: '127.0.0.1', port: host.split(':')[1], method, path, headers: { host, ...headers } }, (r) => {
    let text = '';
    r.on('data', (d) => (text += d)).on('end', () => resolve({ status: r.statusCode!, text, cookie: String(r.headers['set-cookie'] ?? '') }));
  }).on('error', reject).end();
});
const page = { 'sec-fetch-site': 'same-origin' };
/** What a browser keeps of the page a link gives. */
const opens = (r: { text: string; cookie: string }) => ({ cookie: r.cookie.split(';')[0], 'x-polis-page': /'polis\.page','([\w-]{43})'/.exec(r.text)?.[1] });

beforeAll(async () => {
  const cesium = new KeyStore(null);
  await cesium.set('eyJfake.fake.fake');
  const api = createApi({}, cesium, undefined, { assistant: createAssistant(new KeyStore(null)), mcp: createMcp({ dir: 'unused' }), session });
  server = http.createServer((q, r) => api(q, r, () => r.end('THE APP')));
  await new Promise<void>((d) => server.listen(0, '127.0.0.1', d));
  host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); server.closeAllConnections(); });

describe('the secret of the page', () => {
  it('keeps out a local program that writes the headers of a browser', async () => {
    for (const [m, p] of [['GET', '/api/secret/cesium'], ['POST', '/api/assistant/anthropic/messages'], ['PUT', '/api/mcp'], ['GET', '/api/mcp/events'], ['POST', '/api/mcp/result'], ['POST', '/api/mcp/accept'], ['GET', '/api/lab'], ['GET', '/API/lab']]) {
      for (const cookie of ['', `polis-${host.split(':')[1]}=`, `polis-${host.split(':')[1]}=guess`, 'polis-1=x']) {
        const r = await ask(m, p, { ...page, cookie });
        expect(r.status, `${m} ${p} ${cookie}`).toBe(401);
        expect(r.text).not.toContain('eyJ');
      }
    }
  });

  it('is never given to who asks for the page, only for a link that works once', async () => {
    for (const p of ['/', '/index.html', '/?ouvrir=guess', '/?ouvrir=']) {
      const r = await ask('GET', p, page);
      expect(r).toMatchObject({ status: 401, cookie: '' });
      expect(r.text).toContain('Ouvrir Polis');
      expect(r.text).not.toContain('THE APP');
    }
    const link = new URL(session.link(host));
    const first = await ask('GET', link.pathname + link.search);
    expect(first.cookie).toMatch(/^polis-\d+=[\w-]{43}; HttpOnly; SameSite=Strict; Path=\//);
    expect(first.text).not.toContain(first.cookie.split(/[=;]/)[1]);
    expect(await ask('GET', link.pathname + link.search)).toMatchObject({ status: 401, cookie: '' });
    const pass = opens(first);
    expect(pass).toEqual(session.pass(host));
    expect((await ask('GET', '/', { cookie: pass.cookie })).text).toBe('THE APP');
    expect(JSON.parse((await ask('GET', '/api/secret/cesium', { ...page, ...pass })).text).key).toBe('eyJfake.fake.fake');
    // Both are not enough either: another site cannot use them.
    expect((await ask('GET', '/api/secret/cesium', { 'sec-fetch-site': 'same-site', ...pass })).status).toBe(403);
  });

  // Browsers send the cookie to every port of this computer (seen in Edge, review of December 2026).
  it('a server on another port, which sees the cookie, gets nothing with it', async () => {
    const { cookie } = session.pass(host);
    for (const [m, p] of [['GET', '/api/secret/cesium'], ['POST', '/api/assistant/anthropic/messages'], ['GET', '/api/mcp/events'], ['GET', '/api/ticket?for=/api/mcp/events'], ['PUT', '/api/mcp']]) {
      for (const more of [{}, { 'x-polis-page': '' }, { 'x-polis-page': cookie.split('=')[1] }]) expect((await ask(m, p, { ...page, cookie, ...more })).status, `${m} ${p}`).toBe(401);
    }
    for (const p of ['/', '/ouvrir', '/?ouvrir=x']) expect((await ask('GET', p, { ...page, cookie })).text).not.toContain(session.pass(host)['x-polis-page']);
    expect((await ask('GET', '/ouvrir', { cookie })).text).toContain('Ouvrir Polis');
  });

  it('a cookie of the same name put before ours changes nothing', async () => {
    const { cookie, ...key } = session.pass(host);
    expect((await ask('GET', '/api/lab', { ...page, ...key, cookie: `polis-${host.split(':')[1]}=junk; ${cookie}` })).status).toBe(200);
    expect((await ask('GET', '/', { cookie: `polis-${host.split(':')[1]}=junk; ${cookie}` })).text).toBe('THE APP');
  });

  it('a ticket is good once, for one address, for a short time, and only with the cookie', async () => {
    clock = 0;
    const pass = session.pass(host);
    const { cookie } = pass;
    const at = '/api/mcp/polis.mcpb';
    const ticket = async () => (JSON.parse((await ask('GET', `/api/ticket?for=${at}`, { ...page, ...pass })).text) as { ticket: string }).ticket;
    let t = await ticket();
    expect((await ask('GET', `${at}?ticket=${t}`, page)).status).toBe(401);
    expect((await ask('GET', `/api/secret/cesium?ticket=${t}`, { ...page, cookie })).status).toBe(401);
    expect((await ask('POST', `${at}?ticket=${t}`, { ...page, cookie })).status).toBe(401);
    expect((await ask('GET', `${at}?ticket=${t}`, { ...page, cookie })).status).toBe(200);
    expect((await ask('GET', `${at}?ticket=${t}`, { ...page, cookie })).status).toBe(401);
    t = await ticket();
    clock = 31_000;
    expect((await ask('GET', `${at}?ticket=${t}`, { ...page, cookie })).status).toBe(401);
    clock = 0;
  });

  it('the button opens the link in the browser, and does not show it to who pressed', async () => {
    clock = 10_000;
    expect((await ask('POST', '/ouvrir', { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect((await ask('GET', '/ouvrir', page)).status).toBe(401);
    expect(opened).toEqual([]);
    const r = await ask('POST', '/ouvrir', { ...page, origin: `http://${host}` });
    expect(opened).toHaveLength(1);
    expect(r.text + r.cookie).not.toContain(new URL(opened[0]).searchParams.get('ouvrir')!);
    await ask('POST', '/ouvrir', page); // too soon
    expect(opened).toHaveLength(1);
    clock += 61_000; // too late
    expect((await ask('GET', new URL(opened[0]).search.replace(/^/, '/'))).status).toBe(401);
  });

  it('changes at each start, unless a test gives it', () => {
    const [a, b] = [createSession({ secret: undefined }).pass('h:1'), createSession({ secret: undefined }).pass('h:1')];
    expect(a.cookie).not.toBe(b.cookie);
    expect(a['x-polis-page']).not.toBe(b['x-polis-page']);
    expect(a.cookie).not.toContain(a['x-polis-page']);
    expect(() => createSession({ secret: 'short' })).toThrow(/32/);
  });

  it('stays the same when Vite starts its server again in the same process', async () => {
    const first = sameSession();
    vi.resetModules(); // the server's files are read again
    const again = (await import('./session')).sameSession();
    expect(again).not.toBe(first);
    expect(again.pass('h:1')).toEqual(first.pass('h:1'));
    delete (globalThis as { polisSecrets?: unknown }).polisSecrets;
  });
});
