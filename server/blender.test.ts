import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from './api';
import { blenderArguments, blenderRoute, findBlender, type BlenderOptions } from './blender';
import { onlyPolisPage } from './guard';
import { serve, serveLab, type Serving } from './serve';

let dir = '';
const open: { close: () => void }[] = [];
const BLEND = Buffer.concat([Buffer.from('BLENDER17-01v0502'), Buffer.alloc(300)]);
const HEAD = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/octet-stream' };

function post(url: string, { headers = {}, body = BLEND, method = 'POST' }: { headers?: http.OutgoingHttpHeaders; body?: Buffer; method?: string } = {}) {
  const u = new URL(url);
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    http.request({ host: '127.0.0.1', port: u.port, path: '/api/blender', method, headers: { host: u.host, 'content-length': body.length, ...HEAD, ...headers } }, (r) => {
      let text = '';
      r.on('data', (c) => (text += c)).on('end', () => resolve({ status: r.statusCode!, text }));
    }).on('error', reject).end(body);
  });
}
/** The real route behind the real guard, with another program in Blender's place. */
async function start(options: BlenderOptions): Promise<string> {
  const route = blenderRoute(options);
  const server = http.createServer((q, r) => onlyPolisPage(q, r, () => void route(q, r)));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  open.push({ close: () => { server.close(); server.closeAllConnections(); } });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
const leftovers = () => readdirSync(tmpdir()).filter((f) => f.startsWith('polis-blender-'));

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-test-blend-'));
  mkdirSync(path.join(dir, 'dist'));
  writeFileSync(path.join(dir, 'dist', 'index.html'), 'x');
});
afterAll(() => {
  open.forEach((s) => s.close());
  rmSync(dir, { recursive: true, force: true });
});

describe('converting a .blend', () => {
  // The route is off for now (server/api.ts).
  it.skip('answers the Polis page of this computer only', async () => {
    const polis: Serving = await serve(path.join(dir, 'dist'), 0);
    open.push(polis);
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { host: 'evil.example' }, { origin: 'https://evil.example' }]) expect((await post(polis.url, { headers })).status).toBe(403);
    expect((await post(polis.url, { method: 'GET', body: Buffer.alloc(0) })).status).toBe(405);
  });
  // The route is off for now (server/api.ts).
  it.skip('is refused through the lab, code given or not, with what to do instead', async () => {
    const lab = await serveLab(path.join(dir, 'dist'), { address: '192.168.7.7', code: 'ABCD-2345' }, 0, { listenOn: '127.0.0.1', services: {} });
    open.push(lab);
    const { host } = new URL(lab.url);
    expect((await post(lab.url)).status).toBe(401);
    const cookie = await new Promise<string>((done) => {
      http.request({ host: '127.0.0.1', port: new URL(lab.url).port, path: '/login', method: 'POST', headers: { host, origin: `http://${host}` } }, (r) => {
        r.resume();
        done(r.headers['set-cookie']![0].split(';')[0]);
      }).end('code=ABCD-2345');
    });
    const r = await post(lab.url, { headers: { cookie, origin: `http://${host}` } });
    expect(r.status).toBe(403);
    expect(r.text).toMatch(/pas par le réseau du labo.*glTF 2\.0 \(\.glb\)/);
  });
  it('says how to do without Blender', async () => {
    const r = await post(await start({ find: async () => null }));
    expect(r.status).toBe(501);
    expect(r.text).toMatch(/Blender n’est pas installé.*glTF 2\.0 \(\.glb\)/);
    expect(await findBlender({ ProgramFiles: dir, PATH: `relative${path.delimiter}${dir}` })).toBeNull();
  });
  it('takes the newest Blender', async () => {
    for (const v of ['Blender 4.5', 'Blender 5.2', 'Blender 5.10']) {
      mkdirSync(path.join(dir, 'Blender Foundation', v), { recursive: true });
      writeFileSync(path.join(dir, 'Blender Foundation', v, 'blender.exe'), '');
    }
    expect(await findBlender({ ProgramFiles: dir })).toContain('Blender 5.10');
  });
  it('refuses what is too big or not a .blend, before starting anything', async () => {
    const url = await start({ find: async () => 'never-started', maxBytes: 1000 });
    expect((await post(url, { body: Buffer.alloc(2000) })).status).toBe(413);
    // Size not told: counted while it comes.
    const status = await new Promise<number>((done) => {
      const q = http.request(`${url}/api/blender`, { method: 'POST', headers: { ...HEAD, 'transfer-encoding': 'chunked' } }, (r) => { r.resume(); done(r.statusCode!); });
      q.on('error', () => {});
      q.write(BLEND);
      q.end(Buffer.alloc(2000));
    });
    expect(status).toBe(413);
    expect((await post(url, { body: Buffer.alloc(500, 'a') })).text).toMatch(/pas un fichier Blender/);
    expect((await post(url, { headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect(leftovers()).toEqual([]);
  });
  it('stops a conversion that lasts, runs one at a time, and cleans up', async () => {
    // Node with Blender's arguments stops at once; this stands in for a Blender that hangs.
    const slow = await start({ find: async () => new Promise((r) => { setTimeout(() => r(process.execPath), 400); }) });
    const [a, b] = await Promise.all([post(slow), new Promise((r) => { setTimeout(r, 100); }).then(() => post(slow))]);
    expect(a.status).toBe(502);
    expect(a.text).toMatch(/a échoué/);
    expect(b.status).toBe(409);
    expect((await post(slow)).status).toBe(502); // free again
    expect((await post(await start({ find: async () => process.execPath, seconds: 0 }))).status).toBe(504);
    expect(leftovers()).toEqual([]);
  });
  it('never lets the file run its scripts', () => {
    const a = blenderArguments('s.py', 'in.blend', 'out.glb');
    expect(a.indexOf('--disable-autoexec')).toBeLessThan(a.indexOf('--python'));
    expect(a).toEqual(expect.arrayContaining(['--background', '--factory-startup']));
    expect(a.slice(-3)).toEqual(['--', 'in.blend', 'out.glb']);
  });
});

// POLIS_TEST_BLEND=a file made by Blender: the whole way, with the Blender of this computer.
describe.runIf(process.env.POLIS_TEST_BLEND)('with the real Blender', () => {
  it('gives a .glb in metres, and the script inside the file has not run', async () => {
    const file = process.env.POLIS_TEST_BLEND!;
    const server = http.createServer((q, r) => createApi()(q, r, () => r.end()));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    open.push({ close: () => server.close() });
    const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/blender`;
    const got = await new Promise<{ status: number; body: Buffer }>((done) => {
      http.request(url, { method: 'POST', headers: HEAD }, (r) => {
        const all: Buffer[] = [];
        r.on('data', (c) => all.push(c)).on('end', () => done({ status: r.statusCode!, body: Buffer.concat(all) }));
      }).end(readFileSync(file));
    });
    expect(got.status, got.body.toString('utf8', 0, 300)).toBe(200);
    expect(got.body.toString('latin1', 0, 4)).toBe('glTF');
    const doc = JSON.parse(got.body.toString('utf8', 20, 20 + got.body.readUInt32LE(12)));
    console.log(JSON.stringify(doc.nodes), doc.accessors.filter((x: { max?: number[] }) => x.max).map((x: { min: number[]; max: number[] }) => [x.min, x.max].join(' / ')));
    expect(existsSync(path.join(path.dirname(file), 'EXECUTED'))).toBe(false);
    expect(leftovers()).toEqual([]);
  }, 120_000);
});
