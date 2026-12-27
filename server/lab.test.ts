import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createLab, isLabAddress, newCode, readLab, writeLab } from './lab';
import { serveLab, type Serving } from './serve';

const ADDRESS = '192.168.7.7';
const CODE = 'ABCD-2345';
let dir = '';
let polis: Serving;
let upstream: http.Server;
let host = '';

function ask(url: string, { headers = {}, method = 'GET', body = '' }: { headers?: http.OutgoingHttpHeaders; method?: string; body?: string } = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }>((resolve, reject) => {
    http.request({ host: '127.0.0.1', port: new URL(polis.url).port, path: url, method, headers: { host, ...headers } }, (r) => {
      let text = '';
      r.on('data', (c) => (text += c)).on('end', () => resolve({ status: r.statusCode!, headers: r.headers, text }));
    }).on('error', reject).end(body);
  });
}
const enter = (code: string, headers: http.OutgoingHttpHeaders = { origin: `http://${host}` }) => ask('/login', { method: 'POST', headers, body: new URLSearchParams({ code }).toString() });
const session = async () => (await enter(CODE)).headers['set-cookie']![0].split(';')[0];
let cookie = '';

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-lab-'));
  mkdirSync(path.join(dir, 'dist'));
  writeFileSync(path.join(dir, 'dist', 'index.html'), 'THE APP');
  upstream = http.createServer(async (q, r) => {
    let body = '';
    for await (const c of q) body += c;
    if (q.url === '/api/tags') return void r.end(JSON.stringify({ models: [{ name: 'gemma:4b', size: 3e9 }, { name: 'copie:latest', size: 380, remote_host: 'https://ollama.com:443' }] }));
    r.end(JSON.stringify({ url: q.url, cookie: q.headers.cookie, ...(body && { body }) }));
  });
  await new Promise<void>((done) => upstream.listen(0, '127.0.0.1', done));
  const at = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
  polis = await serveLab(path.join(dir, 'dist'), { address: ADDRESS, code: CODE, llm: { url: `${at}/v1`, model: 'assistant', name: 'Qwen' } }, 0, { listenOn: '127.0.0.1', services: { '/api/ollama': at, '/api/one': at } });
  host = new URL(polis.url).host;
  cookie = await session();
});
afterAll(() => {
  polis.close();
  upstream.close();
  upstream.closeAllConnections();
  rmSync(dir, { recursive: true, force: true });
});

describe('sharing with the lab', () => {
  it('only accepts a private network address, and a real code', async () => {
    for (const a of ['10.1.2.3', '172.16.0.1', '192.168.1.1', '::ffff:10.0.0.1']) expect(isLabAddress(a)).toBe(true);
    for (const a of ['8.8.8.8', '172.32.0.1', '0.0.0.0', '127.0.0.1', '', undefined]) expect(isLabAddress(a)).toBe(false);
    await expect(serveLab(dir, { address: '0.0.0.0', code: CODE }, 0)).rejects.toThrow(/réseau privé/);
    expect(() => createLab({ address: ADDRESS, code: '----' })).toThrow(/8/);
    expect(newCode()).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });
  it('shows nothing of the app before the code', async () => {
    const r = await ask('/');
    expect(r.text).toContain('Code du labo');
    expect(r.text).not.toContain('THE APP');
    for (const url of ['/api/lab', '/api/one/x', '/api/secret/cesium', '/API/one/x', '/api/llm/v1/models']) expect((await ask(url)).status).toBe(401);
    expect((await ask('/', { headers: { cookie: 'polis-lab=made-up' } })).text).toContain('Code du labo');
  });
  it('opens with the code, however it is typed, with a cookie other sites cannot use', async () => {
    const r = await enter(' abcd2345 ');
    expect(r.status).toBe(303);
    expect(r.headers['set-cookie']![0]).toMatch(/HttpOnly; SameSite=Strict/);
    expect((await ask('/', { headers: { cookie } })).text).toBe('THE APP');
    expect(JSON.parse((await ask('/api/one/x', { headers: { cookie } })).text)).toEqual({ url: '/x' }); // the cookie stops here
  });
  it('refuses another host name and other sites, even with the cookie', async () => {
    for (const headers of [{ cookie, host: 'evil.example' }, { cookie, 'sec-fetch-site': 'cross-site' }, { cookie, 'sec-fetch-site': 'same-site' }, { cookie, origin: 'http://evil.example' }]) {
      expect((await ask('/api/one/x', { headers })).status).toBe(403);
    }
    expect((await ask('/api/one/x', { method: 'POST', headers: { cookie } })).status).toBe(403);
    expect((await ask('/api/one/x', { method: 'POST', headers: { cookie, origin: `http://${host}` } })).status).toBe(200);
    expect((await enter(CODE, { origin: 'http://evil.example' })).status).toBe(403);
  });
  it('keeps each person’s Cesium key to that person', async () => {
    const key = 'eyJa.b.c';
    const other = await session();
    const put = await ask('/api/secret/cesium', { method: 'PUT', headers: { cookie, origin: `http://${host}` }, body: JSON.stringify({ key }) });
    expect(put.status).toBe(200);
    expect(JSON.parse((await ask('/api/secret/cesium', { headers: { cookie } })).text)).toEqual({ key, encrypted: false });
    expect(JSON.parse((await ask('/api/secret/cesium', { headers: { cookie: other } })).text).key).toBeNull();
  });
  it('offers the assistant without giving its address, and only to ask questions', async () => {
    const about = await ask('/api/lab', { headers: { cookie } });
    expect(JSON.parse(about.text)).toEqual({ lab: true, chat: { path: '/api/llm/v1', model: 'assistant', name: 'Qwen' } });
    expect(JSON.parse((await ask('/api/llm/v1/models', { headers: { cookie } })).text).url).toBe('/v1/models');
    expect((await ask('/api/ollama/api/tags', { headers: { cookie } })).status).toBe(200);
    for (const url of ['/api/llm/admin', '/api/llm/v1/../admin', '/api/ollama/api/delete', '/api/ollama/api/pull', '/api/ollama//api/pull']) expect((await ask(url, { headers: { cookie } })).status).toBe(403);
  });
  it('lets visitors use the models of this computer, not its Ollama account', async () => {
    const chat = (body: string, at = 'chat') => ask(`/api/ollama/api/${at}`, { method: 'POST', headers: { cookie, origin: `http://${host}` }, body });
    expect(JSON.parse((await ask('/api/ollama/api/tags', { headers: { cookie } })).text).models.map((m: { name: string }) => m.name)).toEqual(['gemma:4b']);
    expect(JSON.parse((await chat('{"model":"gemma:4b","stream":true}')).text)).toEqual({ url: '/api/chat', body: '{"model":"gemma:4b","stream":true}' });
    for (const m of ['copie', 'copie:latest', 'gpt-oss:120b-cloud', 'inconnu']) for (const at of ['chat', 'generate', 'show']) expect((await chat(JSON.stringify({ model: m }), at)).status, m).toBe(403);
    for (const b of ['{"model":"gemma:4b","MODEL":"copie"}', '{"name":"copie"}', '{"model":"gemma:4b","name":"copie"}', '[]', 'x', '']) expect((await chat(b)).status, b).toBe(400);
  });
  it('does not name the model server when it is down, and wants a model name', async () => {
    const down = await serveLab(path.join(dir, 'dist'), { address: ADDRESS, code: CODE, llm: { url: 'http://127.0.0.1:1', model: 'm' } }, 0, { listenOn: '127.0.0.1' });
    const [was, wasHost] = [polis, host];
    [polis, host] = [down, new URL(down.url).host];
    const r = await ask('/api/llm/v1/models', { headers: { cookie: await session() } });
    [polis, host] = [was, wasHost];
    down.close();
    expect(r.status).toBe(502);
    expect(r.text).not.toMatch(/127|:1/);
    expect(() => createLab({ address: ADDRESS, code: CODE, llm: { url: 'http://10.0.0.1' } as never })).toThrow(/model/);
  });
  it('makes someone who guesses wait', async () => {
    for (let i = 0; i < 5; i++) expect((await enter('WRONG-CODE')).status).toBe(403);
    expect((await enter(CODE)).status).toBe(429);
    expect((await Promise.all(Array.from({ length: 20 }, () => enter(CODE)))).every((r) => r.status === 429)).toBe(true);
    expect((await ask('/', { headers: { cookie } })).text).toBe('THE APP'); // those already in are not disturbed
  });
  it('keeps its settings in a file, and says when it is damaged', async () => {
    const file = path.join(dir, 'data', 'lab.json');
    expect(await readLab(file)).toEqual({});
    await writeLab({ address: ADDRESS, code: CODE }, file);
    expect(await readLab(file)).toEqual({ address: ADDRESS, code: CODE });
    writeFileSync(file, '{');
    await expect(readLab(file)).rejects.toThrow(/lisible/);
  });
});
