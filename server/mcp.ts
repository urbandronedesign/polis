/**
 * Lets Claude Desktop or Claude Code, signed in to the person's own subscription, read the project open
 * in Polis: a real MCP server, on this computer only. Off until switched on in the settings.
 *
 *   Claude ──stdin/stdout──▶ claude-mcp.mjs (mcpScript.ts) ──▶ POST /mcp/call ──events──▶ open page
 *
 * The tools run in the page, where the project is, with the same checks and clicks as the chat's.
 * Polis never sees the person's Claude account: Claude starts the program, not the other way round.
 *
 * /mcp/… is not for pages. A web page cannot use it: any request with an Origin or a Sec-Fetch header is
 * refused, the Host must be this computer, and the token changes each time Polis opens.
 *
 * On the disk: `mcp.on` exists while the person allows the connection. Every Polis of this computer reads it
 * again at each request, so switching off in one switches off all. Each running Polis has its own file in
 * `mcp/`, with its address and token, removed when it stops.
 *
 * A change: the page shows a card; the click must be accepted here before anything is done. Either the time
 * was up first, and then nothing is done, or the click was first, and then Claude is never told "no".
 */

import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { rmSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { DEFS, type ToolDef } from '../src/chat/tooldefs';
import { SKILLS } from '../src/skills';
import { readBody } from './assistant';
import { isLocalHost } from './guard';
import { extension, stdioScript } from './mcpScript';
import { dataDir } from './secrets';

/** Together under the minute after which Claude gives up: for the click, then for the change itself. */
const WAIT_MS = 40_000;
const WORK_MS = 15_000;
/** Lessons one program may propose, and all of them together, until Polis restarts. */
const LESSONS = 5;
const ALL_LESSONS = 15;
/** The program says hello every 15 s. */
const SEEN_MS = 40_000;
const NOTE = 'À rappeler dans la réponse : aide à la décision, pas un avis juridique ; chaque règle se vérifie dans le document officiel. Seul l’utilisateur retient une règle, dans Polis.';
const LEGAL = new Set(['parcelle_actuelle', 'synthese_site', 'regles_plu', 'chercher_reglement']);

export interface McpState {
  on: boolean;
  /** Whether Claude may ask for changes. Off again each time Polis starts. */
  edit: boolean;
  /** Programs that said hello less than a minute ago. */
  clients: string[];
  /** For the person to copy: where the program is. */
  script: string;
}
export interface McpCall { id: string; name: string; args: Record<string, unknown>; client: string }
const UNKNOWN = 'Résultat inconnu : l’utilisateur a autorisé ce changement, mais Polis n’a pas dit à temps s’il est fait. Ne dites ni qu’il est fait, ni qu’il ne l’est pas : relisez parcelle_actuelle ou volume_dessine.';
interface Waiting { page: ServerResponse; settle: (a: CallAnswer) => void; accept: () => boolean }
interface CallAnswer { text: string; failed: boolean; note?: string }

/** Files to remove when Polis stops, Ctrl+C included. A crash leaves one: its token opens nothing any more, and `announce` removes it. */
const mine = new Set<string>();
function removeAtExit(file: string): void {
  if (!mine.size) {
    const clean = () => { for (const f of mine) rmSync(f, { force: true }); };
    process.once('exit', clean);
    for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(s, () => { clean(); process.exit(); });
  }
  mine.add(file);
}
const alive = (pid: number): boolean => {
  try {
    return process.kill(pid, 0);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
};

export function createMcp({ dir = dataDir(), wait = WAIT_MS, work = WORK_MS, now = Date.now } = {}) {
  const flag = path.join(dir, 'mcp.on');
  const folder = path.join(dir, 'mcp');
  const file = path.join(folder, `${process.pid}-${randomBytes(4).toString('hex')}.json`);
  const script = path.join(dir, 'claude-mcp.mjs');
  /** What `mcp.on` said last: another text means it was switched off and on again in between. */
  let period: string | null = null;
  let edit = false;
  let token = '';
  const seen = new Map<string, number>();
  const lessons = new Map<string, number>();
  /** Open Polis pages; the last one opened or looked at answers. */
  const pages: { id: string; res: ServerResponse }[] = [];
  const waiting = new Map<string, Waiting>();

  async function isOn(): Promise<boolean> {
    const text = await readFile(flag, 'utf8').catch(() => null);
    if (text !== period) {
      period = text;
      token = '';
      edit = false;
      seen.clear();
      for (const p of [...pages]) p.res.end(); // the page asks again, and learns where things stand
      if (text === null) await rm(file, { force: true });
    }
    return text !== null;
  }
  const program = () => stdioScript(folder, SKILLS);
  const state = async (): Promise<McpState> => ({ on: await isOn(), edit, clients: [...seen].filter(([, t]) => now() - t < SEEN_MS).map(([n]) => n), script });
  const tell = async () => { const s = JSON.stringify(await state()); for (const p of pages) p.res.write(`event: state\ndata: ${s}\n\n`); };

  /** The address is the one the page is open at: the port differs between the app and development. The file written last is the one tried first. */
  async function announce(host: string): Promise<void> {
    token ||= randomBytes(32).toString('base64url');
    await mkdir(folder, { recursive: true });
    await rm(path.join(dir, 'mcp.json'), { force: true }); // of the first version
    // Left by a Polis that crashed, or by this one before it restarted at the same address.
    for (const f of await readdir(folder)) {
      const other = path.join(folder, f);
      if (other === file) continue;
      const text = await readFile(other, 'utf8').catch(() => '');
      if (!alive(Number(/^\d+/.exec(f)?.[0]) || process.pid) || text.includes(`"http://${host}"`)) await rm(other, { force: true });
    }
    removeAtExit(file);
    await writeFile(script, program());
    await writeFile(file, JSON.stringify({ url: `http://${host}`, token }), { mode: 0o600 });
  }

  const json = (res: ServerResponse, status: number, body: unknown) => {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  const parsed = async (req: IncomingMessage, max: number): Promise<Record<string, unknown> | null> => {
    try {
      const v = JSON.parse((await readBody(req, max))?.toString() ?? '') as unknown;
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };

  /** For the page, behind the session (session.ts). `rest` is what follows /api/mcp. */
  async function page(rest: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    const host = req.headers.host ?? '';
    const [at, query = ''] = rest.split('?');
    if (at === '' && req.method === 'GET') return json(res, 200, await state());
    if (at === '' && req.method === 'PUT') {
      const p = await parsed(req, 1000);
      if (typeof p?.on === 'boolean' && p.on !== (await isOn())) {
        if (p.on) {
          await mkdir(dir, { recursive: true });
          await writeFile(flag, randomUUID());
          await isOn();
          await announce(host);
        } else {
          await rm(flag, { force: true });
          await rm(folder, { recursive: true, force: true }); // those of the other running Polis too
        }
      }
      if (typeof p?.edit === 'boolean') edit = p.edit && (await isOn());
      await tell();
      return json(res, 200, await state());
    }
    if (at === '/polis.mcpb' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="polis.mcpb"', 'Cache-Control': 'no-store' });
      return void res.end(extension(program(), SKILLS));
    }
    if (at === '/events' && req.method === 'GET') {
      if (!(await isOn())) return json(res, 409, { error: 'La connexion à Claude est coupée.' });
      await announce(host);
      const me = { id: new URLSearchParams(query).get('page') ?? '', res };
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
      pages.push(me);
      const beat = setInterval(() => { res.write(': \n\n'); void isOn(); }, 5000);
      res.on('close', () => {
        clearInterval(beat);
        pages.splice(pages.indexOf(me), 1);
        for (const [id, w] of waiting) if (w.page === res) { waiting.delete(id); w.settle({ text: w.accept() ? 'La page de Polis a été fermée avant la réponse : rien n’a été changé.' : 'La page de Polis a été fermée avant la réponse. Relisez parcelle_actuelle ou volume_dessine avant de parler de l’état du projet.', failed: true }); }
      });
      res.write(`event: state\ndata: ${JSON.stringify(await state())}\n\n`);
      return;
    }
    if (at === '/here' && req.method === 'POST') {
      const id = (await parsed(req, 1000))?.page;
      const i = pages.findIndex((p) => p.id === id);
      if (i >= 0) {
        pages.push(...pages.splice(i, 1));
        if (await isOn()) await announce(host);
      }
      return json(res, 200, {});
    }
    // The click. Decided here, in one step, against the clock.
    if (at === '/accept' && req.method === 'POST') {
      const id = (await parsed(req, 1000))?.id;
      const on = await isOn();
      return json(res, 200, { taken: on && typeof id === 'string' && !!waiting.get(id)?.accept() });
    }
    if (at === '/result' && req.method === 'POST') {
      const p = await parsed(req, 200_000);
      if (!p) return json(res, 413, { error: 'Résultat trop long ou illisible.' });
      const w = typeof p.id === 'string' ? waiting.get(p.id) : undefined;
      if (w) {
        waiting.delete(p.id as string);
        w.settle({ text: String(p.text ?? ''), failed: p.failed === true });
      }
      return json(res, 200, { taken: !!w });
    }
    json(res, 404, { error: 'Adresse inconnue.' });
  }

  function allowed({ headers, socket }: IncomingMessage): boolean {
    if (!isLocalHost(headers.host) || !/^(?:::1|(?:::ffff:)?127\.\d+\.\d+\.\d+)$/.test(socket.remoteAddress ?? '')) return false;
    // Node's own fetch says "Sec-Fetch-Mode: cors"; only browsers say where a request comes from.
    if (headers.origin !== undefined || headers.referer !== undefined || headers['sec-fetch-site'] !== undefined) return false;
    const given = Buffer.from(/^Bearer (\S+)$/.exec(headers.authorization ?? '')?.[1] ?? '');
    const wanted = Buffer.from(token);
    return !!token && given.length === wanted.length && timingSafeEqual(given, wanted);
  }

  async function call(name: string, args: Record<string, unknown>, client: string, req: IncomingMessage, res: ServerResponse): Promise<CallAnswer> {
    const def = Object.hasOwn(DEFS, name) ? (DEFS as Record<string, ToolDef>)[name] : null;
    const no = (text: string): CallAnswer => ({ text, failed: true });
    if (!def) return no(`Outil inconnu : ${name.slice(0, 60)}.`);
    if ((def.action || def.shows) && !edit) return no('Refusé : Claude peut seulement lire. L’utilisateur peut autoriser les changements dans Polis : Réglages, « Connecter Claude », « Autoriser les demandes de changement ».');
    if (def.notes) {
      const all = [...lessons.values()].reduce((a, b) => a + b, 0);
      if ((lessons.get(client) ?? 0) >= LESSONS || all >= ALL_LESSONS) return no('Assez de leçons proposées pour cette fois : la personne doit d’abord lire celles qui attendent.');
      lessons.set(client, (lessons.get(client) ?? 0) + 1);
    }
    const to = pages.at(-1)?.res;
    if (!to) return no('Polis n’est ouvert dans aucune fenêtre. Demandez à l’utilisateur de l’ouvrir.');
    const id = randomUUID();
    const send = (event: string, data: unknown) => to.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    return new Promise((resolve) => {
      const settle = (a: CallAnswer) => { clearTimeout(timer); resolve(LEGAL.has(name) && !a.failed ? { ...a, note: NOTE } : a); };
      let accepted = false;
      const drop = (text: string) => {
        if (!waiting.delete(id)) return;
        send('cancel', { id }); // the question on screen goes away, and what was begun stops where it can
        settle(no(accepted ? UNKNOWN : text));
      };
      const accept = () => {
        if (accepted || !def.action) return false;
        accepted = true;
        clearTimeout(timer);
        timer = setTimeout(() => drop(''), work);
        return true;
      };
      let timer = setTimeout(() => drop(def.action ? 'Pas de réponse de l’utilisateur dans Polis : rien n’a été changé.' : 'Polis n’a pas répondu à temps.'), wait);
      res.on('close', () => drop('Demande annulée.'));
      if (req.socket.destroyed) return settle(no('Demande annulée.'));
      waiting.set(id, { page: to, settle, accept });
      send('call', { id, name, args, client } satisfies McpCall);
    });
  }

  /** For the program started by Claude. `url` starts with /mcp/. */
  async function program_(url: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.method !== 'POST' || !(await isOn()) || !allowed(req)) return json(res, 403, { error: 'Refusé.' });
    const p = await parsed(req, 64_000);
    if (!p) return json(res, 400, { error: 'Demande illisible.' });
    const client = String(p.client ?? 'Claude').replace(/[^\p{L}\p{N} ._()-]/gu, '').slice(0, 60) || 'Claude';
    const fresh = now() - (seen.get(client) ?? 0) >= SEEN_MS;
    if (fresh && seen.size > 20) seen.clear();
    seen.set(client, now());
    if (fresh) void tell();
    if (url === '/mcp/hello') return json(res, 200, {});
    if (url !== '/mcp/call') return json(res, 404, { error: 'Adresse inconnue.' });
    const args = p.args && typeof p.args === 'object' && !Array.isArray(p.args) ? (p.args as Record<string, unknown>) : {};
    json(res, 200, await call(String(p.name ?? ''), args, client, req, res));
  }

  const safe = (f: (rest: string, req: IncomingMessage, res: ServerResponse) => Promise<void>) => (rest: string, req: IncomingMessage, res: ServerResponse) =>
    void f(rest, req, res).catch(() => json(res, 500, { error: 'Polis n’a pas pu écrire ses réglages pour Claude.' }));
  return { page: safe(page), program: safe(program_) };
}
