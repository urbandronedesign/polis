import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { DEFS } from '../src/chat/tooldefs';
import { SKILLS } from '../src/skills';
import { createMcp, type McpCall, type McpState } from './mcp';
import { extension, stdioScript } from './mcpScript';
import { forPowerShell } from './secrets';

// Other work may slow this computer down.
vi.setConfig({ testTimeout: 30_000 });

let dir = '';
let server: http.Server;
let base = '';
const mcp = () => createMcp({ dir, wait: 1500, work: 700 });
let now: ReturnType<typeof createMcp>;

const ask = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; json: Record<string, unknown> }>((resolve, reject) => {
  const q = http.request(base + url, { method, headers }, (r) => {
    let t = '';
    r.setEncoding('utf8').on('data', (d) => (t += d)).on('end', () => resolve({ status: r.statusCode!, json: t.startsWith('{') ? JSON.parse(t) : {} }));
  });
  q.on('error', reject);
  q.end(body === undefined ? undefined : JSON.stringify(body));
});
/** Stands for the open page. */
function openPage(answer: (c: McpCall) => { text: string; failed?: boolean } | null) {
  const seen: { event: string; data: Record<string, unknown> }[] = [];
  const q = http.get(`${base}/api/mcp/events?page=p`, (r) => {
    let rest = '';
    r.setEncoding('utf8').on('data', (d: string) => {
      const parts = (rest + d).split('\n\n');
      rest = parts.pop()!;
      for (const p of parts) {
        const m = /^event: (\w+)\ndata: (.+)$/.exec(p);
        if (!m) continue;
        const data = JSON.parse(m[2]);
        seen.push({ event: m[1], data });
        const a = m[1] === 'call' ? answer(data as McpCall) : null;
        if (a) void ask('POST', '/api/mcp/result', { id: data.id, text: a.text, failed: a.failed === true });
      }
    });
  });
  q.on('error', () => {});
  return { seen, close: () => q.destroy(), ready: () => vi.waitFor(() => expect(seen.length).toBeGreaterThan(0), 10_000) };
}
const files = () => (existsSync(path.join(dir, 'mcp')) ? readdirSync(path.join(dir, 'mcp')).map((f) => path.join(dir, 'mcp', f)) : []);
const discovery = () => JSON.parse(readFileSync(files().sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0], 'utf8')) as { url: string; token: string };
const auth = () => ({ Authorization: `Bearer ${discovery().token}` });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis é mcp-')); // a folder with an accent and spaces, as here
  server = http.createServer((q, r) => (q.url!.startsWith('/mcp/') ? now.program(q.url!, q, r) : now.page(q.url!.slice('/api/mcp'.length), q, r)));
  await new Promise<void>((d) => server.listen(0, '127.0.0.1', d));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(() => { rmSync(path.join(dir, 'mcp.on'), { force: true }); rmSync(path.join(dir, 'mcp'), { recursive: true, force: true }); now = mcp(); });
afterAll(() => { server.close(); server.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

describe('connection to Claude', () => {
  it('is off until switched on, and leaves no way in once off again', async () => {
    expect((await ask('GET', '/api/mcp')).json).toMatchObject({ on: false, edit: false });
    expect((await ask('POST', '/mcp/call', {}, { Authorization: 'Bearer ' })).status).toBe(403);
    await ask('PUT', '/api/mcp', { on: true });
    const token = auth();
    expect((await ask('POST', '/mcp/hello', { client: 'T' }, token)).status).toBe(200);
    await ask('PUT', '/api/mcp', { on: false });
    expect(files()).toEqual([]);
    expect((await ask('POST', '/mcp/hello', { client: 'T' }, token)).status).toBe(403);
  });

  it('answers no web page, no other host and no wrong token', async () => {
    await ask('PUT', '/api/mcp', { on: true });
    for (const h of [{ Origin: 'https://evil.example' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'same-origin' }, { Referer: 'https://evil.example/' }, { Host: 'evil.example' }, { Authorization: 'Bearer x' }]) {
      expect((await ask('POST', '/mcp/call', { name: 'parcelle_actuelle' }, { ...auth(), ...(h as unknown as Record<string, string>) })).status, JSON.stringify(h)).toBe(403);
    }
    expect((await ask('GET', '/mcp/call', undefined, auth())).status).toBe(403);
  });

  it('only reads until changes are allowed, and never says a change was made without an answer', async () => {
    await ask('PUT', '/api/mcp', { on: true });
    const page = openPage(() => null); // nobody clicks
    await page.ready();
    for (const name of ['modifier_volume', 'ouvrir_parcelle', 'aller_a']) {
      expect((await ask('POST', '/mcp/call', { name, args: {} }, auth())).json).toMatchObject({ failed: true, text: expect.stringContaining('seulement lire') });
    }
    expect(page.seen.some((s) => s.event === 'call')).toBe(false);
    await ask('PUT', '/api/mcp', { edit: true });
    expect((await ask('POST', '/mcp/call', { name: 'modifier_volume', args: { niveaux: 3 } }, auth())).json).toMatchObject({ failed: true, text: expect.stringContaining('rien n’a été changé') });
    await vi.waitFor(() => expect(page.seen.at(-1)!.event).toBe('cancel'), 10_000);
    // A late click finds nothing waiting.
    expect((await ask('POST', '/api/mcp/result', { id: page.seen.at(-1)!.data.id, text: 'fait' })).json).toEqual({ taken: false });
    page.close();
  });

  it('a new start of Polis changes the token and forgets that changes were allowed', async () => {
    await ask('PUT', '/api/mcp', { on: true, edit: true });
    const old = auth();
    now = mcp();
    expect((await ask('GET', '/api/mcp')).json).toMatchObject({ on: true, edit: false });
    expect((await ask('POST', '/mcp/hello', {}, old)).status).toBe(403);
    const page = openPage(() => null);
    await page.ready();
    expect(discovery().token).not.toBe(old.Authorization.slice(7));
    page.close();
  });

  it('works with the official MCP client, from the program written on the disk', async () => {
    await ask('PUT', '/api/mcp', { on: true });
    const { script } = (await ask('GET', '/api/mcp')).json as unknown as McpState;
    // Without APPDATA, which Claude Desktop may not pass on.
    const transport = new StdioClientTransport({ command: process.execPath, args: [script], env: { SystemRoot: process.env.SystemRoot ?? '' }, stderr: 'pipe' });
    const client = new Client({ name: 'test-client', version: '1' });
    await client.connect(transport);
    try {
      expect(client.getInstructions()).toContain('non déterminé');
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(DEFS).sort());
      expect(tools.find((t) => t.name === 'modifier_volume')!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
      expect(tools.find((t) => t.name === 'regles_plu')!.annotations!.readOnlyHint).toBe(true);
      expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(SKILLS.map((s) => s.name));
      const prompt = await client.getPrompt({ name: SKILLS[0].name, arguments: { demande: 'le vent' } });
      expect(JSON.stringify(prompt.messages[0])).toContain('le vent');

      const text = async (name: string, args = {}) => { const r = await client.callTool({ name, arguments: args }); return { failed: r.isError === true, text: (r.content as { text: string }[]).map((c) => c.text).join('\n') }; };
      expect(await text('regles_plu')).toMatchObject({ failed: true, text: expect.stringContaining('dans aucune fenêtre') });
      const page = openPage((c) => ({ text: `reçu ${c.name} ${JSON.stringify(c.args)} é` }));
      await page.ready();
      expect(await text('regles_plu', { regle: 'hauteur_max_m' })).toMatchObject({ failed: false, text: expect.stringMatching(/^reçu regles_plu \{"regle":"hauteur_max_m"\} é\nÀ rappeler/) });
      expect((await ask('GET', '/api/mcp')).json.clients).toEqual(['test-client']);
      page.close();
      await ask('PUT', '/api/mcp', { on: false });
      expect(await text('parcelle_actuelle')).toMatchObject({ failed: true, text: expect.stringContaining('n’est pas ouvert') });
    } finally {
      await client.close();
    }
  }, 30_000);

  it('speaks the 2026-07-28 version too, with the official client', async () => {
    await ask('PUT', '/api/mcp', { on: true });
    const { script } = (await ask('GET', '/api/mcp')).json as unknown as McpState;
    const client = new Client({ name: 'modern', version: '1' }, { versionNegotiation: { mode: { pin: '2026-07-28' } } });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [script], stderr: 'pipe' }));
    const page = openPage((c) => ({ text: `reçu ${c.name} de ${c.client}` }));
    try {
      await page.ready();
      expect(client.getNegotiatedProtocolVersion()).toBe('2026-07-28');
      expect((await client.listTools()).tools).toHaveLength(Object.keys(DEFS).length);
      expect((await client.getPrompt({ name: SKILLS[0].name })).messages).toHaveLength(1);
      expect(JSON.stringify((await client.callTool({ name: 'parcelle_actuelle', arguments: {} })).content)).toContain('reçu parcelle_actuelle de modern');
    } finally {
      page.close();
      await client.close();
    }
  }, 30_000);

  it('the program survives a badly formed request', async () => {
    const file = path.join(dir, 'prog.mjs');
    writeFileSync(file, stdioScript(path.join(dir, 'none'), SKILLS));
    const p = spawn(process.execPath, [file]);
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/call","params":null}\n{"jsonrpc":"2.0","id":2,"method":"initialize","params":null}\nnull\n[null,3]\nx\n{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"parcelle_actuelle","arguments":null}}\n{"jsonrpc":"2.0","id":4,"method":"ping"}\n');
    await vi.waitFor(() => expect(out).toMatch(/"id":4/), 10_000);
    await vi.waitFor(() => expect(out).toMatch(/"id":3.*n’est pas ouvert/), 10_000);
    expect(p.exitCode).toBeNull();
    p.kill();
  }, 30_000);

  it('a click counts only when it comes in time, and then Claude is never told that nothing happened', async () => {
    await ask('PUT', '/api/mcp', { on: true, edit: true });
    const page = openPage(() => null);
    await page.ready();
    const click = (id: unknown) => ask('POST', '/api/mcp/accept', { id });
    const call = async () => {
      const said = ask('POST', '/mcp/call', { name: 'ouvrir_parcelle', args: { numero: 1 } }, auth());
      const n = page.seen.filter((s) => s.event === 'call').length;
      await vi.waitFor(() => expect(page.seen.filter((s) => s.event === 'call').length).toBe(n + 1), 10_000);
      return { said, id: page.seen.filter((s) => s.event === 'call').at(-1)!.data.id };
    };
    // Accepted, then no result in time: unknown, and neither done nor not done.
    const slow = await call();
    expect((await click(slow.id)).json).toEqual({ taken: true });
    expect((await click(slow.id)).json).toEqual({ taken: false }); // once
    const text = String((await slow.said).json.text);
    expect(text).toContain('Résultat inconnu');
    expect(text).not.toContain('rien n’a été changé');
    // Not accepted in time: nothing changed, and the late click is refused.
    const late = await call();
    expect(String((await late.said).json.text)).toContain('rien n’a été changé');
    expect((await click(late.id)).json).toEqual({ taken: false });
    page.close();
  });

  it('switched off in one Polis is off in all, and a page opened again does not switch it on', async () => {
    const other = mcp();
    const s = http.createServer((q, r) => (q.url!.startsWith('/mcp/') ? other.program(q.url!, q, r) : other.page(q.url!.slice('/api/mcp'.length), q, r)));
    await new Promise<void>((d) => s.listen(0, '127.0.0.1', d));
    const [here, there] = [base, `http://127.0.0.1:${(s.address() as AddressInfo).port}`];
    await ask('PUT', '/api/mcp', { on: true });
    base = there;
    const page = openPage(() => null);
    await page.ready();
    expect(files()).toHaveLength(2);
    const token = auth();
    expect((await ask('POST', '/mcp/hello', {}, token)).status).toBe(200);
    base = here;
    await ask('PUT', '/api/mcp', { on: false });
    base = there;
    expect(files()).toEqual([]);
    expect((await ask('POST', '/mcp/hello', {}, token)).status).toBe(403);
    expect((await ask('GET', '/api/mcp/events?page=again')).status).toBe(409);
    expect(files()).toEqual([]);
    // Off and on again: the old token stays worthless.
    base = here;
    await ask('PUT', '/api/mcp', { on: true });
    base = there;
    expect((await ask('POST', '/mcp/hello', {}, token)).status).toBe(403);
    page.close();
    base = here;
    s.close();
    s.closeAllConnections();
  });

  it('takes a few lessons from one program, not a flood', async () => {
    await ask('PUT', '/api/mcp', { on: true });
    const page = openPage(() => ({ text: 'ok' }));
    await page.ready();
    const lesson = async (client: string) => (await ask('POST', '/mcp/call', { name: 'proposer_lecon', args: {}, client }, auth())).json.failed;
    for (let i = 0; i < 5; i++) expect(await lesson('A')).toBe(false);
    expect(await lesson('A')).toBe(true);
    expect(await lesson('B')).toBe(false);
    page.close();
  });

  it('makes an extension file that Windows can open', () => {
    const file = path.join(dir, 'polis.zip');
    writeFileSync(file, extension(stdioScript(path.join(dir, 'mcp'), SKILLS), SKILLS));
    const out = path.join(dir, 'out');
    if (process.platform !== 'win32') return;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:Z -DestinationPath $env:O'], { env: { ...forPowerShell(), Z: file, O: out } });
    const m = JSON.parse(readFileSync(path.join(out, 'manifest.json'), 'utf8'));
    expect(m).toMatchObject({ manifest_version: '0.3', name: 'polis', server: { type: 'node' } });
    expect(readFileSync(path.join(out, m.server.entry_point), 'utf8')).toContain('tools/list');
  }, 60_000);
});
