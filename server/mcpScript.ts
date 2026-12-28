/**
 * The small program that Claude Desktop or Claude Code starts by itself: a real MCP server on
 * standard input and output, in one file, with nothing to install but Node. It answers for the list
 * of tools, and hands each call to the open Polis over 127.0.0.1. Written into Polis's data folder by
 * mcp.ts; it holds no key and no token (it reads the token of the moment from the file beside it).
 */

import { DEFS, INSTRUCTIONS } from '../src/chat/tooldefs';
import type { Skill } from '../src/skills';
import { crc32 } from './crc';

/** With a greeting first (`initialize`). */
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
/** Without: each request says its version and who asks, and each answer says it is complete. */
export const MODERN = '2026-07-28';

const TOOLS = Object.values(DEFS).map((d) => ({
  name: d.name, title: d.title, description: d.description, inputSchema: d.input,
  annotations: { title: d.title, readOnlyHint: !d.action && !d.shows && !d.notes, destructiveHint: false, idempotentHint: !d.action, openWorldHint: d.name === 'chercher_adresse' },
}));

/** `folder` is where each open Polis writes its address and token while the connection is on. */
export function stdioScript(folder: string, skills: Skill[]): string {
  const json = (v: unknown) => JSON.stringify(v).replace(/[\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16)}`);
  return `// Polis → Claude. Écrit par Polis (Réglages, « Connecter Claude ») : ne pas modifier, il est réécrit.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';

const FOLDER = ${json(folder)};
const MODERN = ${json(MODERN)};
const META = 'io.modelcontextprotocol/';
const SERVER = { name: 'polis', title: 'Polis', version: '0.1.0' };
const PROTOCOLS = ${json(PROTOCOLS)};
const INSTRUCTIONS = ${json(INSTRUCTIONS)};
const TOOLS = ${json(TOOLS)};
const SKILLS = ${json(skills.map(({ name, title, description, body }) => ({ name, title, description, body })))};
const CLOSED = 'Polis n’est pas ouvert, ou sa connexion à Claude est coupée. Demandez à l’utilisateur d’ouvrir Polis, puis Réglages, « Connecter Claude ».';

let client = 'Claude';
const running = new Map();
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\\n');
const refuse = (id, code, message) => send({ id, error: { code, message } });

/** The Polis windows now open, the one last looked at first. */
async function places() {
  const all = [];
  for (const f of await readdir(FOLDER)) {
    try {
      const at = path.join(FOLDER, f);
      const { url, token } = JSON.parse(await readFile(at, 'utf8'));
      // Only this computer, whatever the file says.
      if (/^http:\\/\\/(?:127\\.0\\.0\\.1|localhost|\\[::1\\]):\\d+$/.test(url)) all.push({ url, token, seen: (await stat(at)).mtimeMs });
    } catch {}
  }
  return all.sort((a, b) => b.seen - a.seen);
}

async function ask(path, body, signal) {
  for (const { url, token } of await places()) {
    let res;
    try {
      res = await fetch(url + path, { method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body), signal });
    } catch (e) {
      // Nobody there: the next one. Anything else may have reached Polis, and is not asked twice.
      if (e.cause?.code === 'ECONNREFUSED') continue;
      throw e;
    }
    if (res.status === 403) continue;
    if (!res.ok) throw new Error(String(res.status));
    return res.json();
  }
  throw new Error('fermé');
}

let greeting = false;
function greet(info) {
  client = String(info?.title ?? info?.name ?? 'Claude').slice(0, 60);
  if (greeting) return;
  greeting = true;
  void hello();
  setInterval(hello, 15000).unref();
}
const hello = () => ask('/mcp/hello', { client }, AbortSignal.timeout(5000)).catch(() => {});

async function call(id, { name, arguments: args }, answer) {
  if (!TOOLS.some((t) => t.name === name)) return refuse(id, -32602, 'Outil inconnu : ' + name);
  const stop = new AbortController();
  running.set(id, stop);
  let out;
  try {
    out = await ask('/mcp/call', { name, args: args ?? {}, client }, stop.signal);
  } catch {
    out = { text: CLOSED, failed: true };
  }
  running.delete(id);
  if (stop.signal.aborted) return;
  answer(id, { content: [{ type: 'text', text: out.text }, ...(out.note ? [{ type: 'text', text: out.note }] : [])], ...(out.failed ? { isError: true } : {}) });
}

function handle(m) {
  const { id, method } = m ?? {};
  const params = m?.params && typeof m.params === 'object' ? m.params : {};
  if (typeof method !== 'string') return;
  if (id === undefined || id === null) {
    if (method === 'notifications/cancelled') running.get(params.requestId)?.abort();
    return;
  }
  const asked = params._meta?.[META + 'protocolVersion'];
  const modern = asked !== undefined && method !== 'initialize';
  if (modern && asked !== MODERN) return send({ id, error: { code: -32022, message: 'Version non prise en charge : ' + asked, data: { supported: [MODERN], requested: String(asked) } } });
  const answer = (id, result, list) => send({ id, result: modern ? { ...result, resultType: 'complete', ...(list ? { ttlMs: 0, cacheScope: 'private' } : {}), _meta: { [META + 'serverInfo']: SERVER } } : result });
  const capabilities = { tools: {}, ...(SKILLS.length ? { prompts: {} } : {}) };
  if (modern) greet(params._meta[META + 'clientInfo']);
  if (method === 'server/discover' && modern) return answer(id, { supportedVersions: [MODERN], capabilities, instructions: INSTRUCTIONS }, true);
  if (method === 'initialize') {
    greet(params.clientInfo);
    const asked = params.protocolVersion;
    return answer(id, { protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[0], capabilities, serverInfo: SERVER, instructions: INSTRUCTIONS });
  }
  if (method === 'ping') return answer(id, {});
  if (method === 'tools/list') return answer(id, { tools: TOOLS }, true);
  if (method === 'tools/call') return void call(id, params, answer);
  if (method === 'prompts/list' && SKILLS.length) {
    return answer(id, { prompts: SKILLS.map((s) => ({ name: s.name, title: s.title, description: s.description, arguments: [{ name: 'demande', description: 'Précision facultative', required: false }] })) }, true);
  }
  if (method === 'prompts/get' && SKILLS.length) {
    const s = SKILLS.find((x) => x.name === params.name);
    if (!s) return refuse(id, -32602, 'Méthode inconnue : ' + params.name);
    const more = String(params.arguments?.demande ?? '').trim();
    return answer(id, { description: s.description, messages: [{ role: 'user', content: { type: 'text', text: s.body + '\\n\\nDemande de la personne : ' + (more || 'faire cette tâche pour la parcelle ouverte dans Polis.') } }] });
  }
  refuse(id, -32601, 'Méthode non prise en charge : ' + method);
}

const lines = createInterface({ input: process.stdin });
lines.on('line', (line) => {
  if (!line.trim()) return;
  let m;
  try { m = JSON.parse(line); } catch { return refuse(null, -32700, 'JSON illisible'); }
  for (const x of Array.isArray(m) ? m : [m]) {
    try { handle(x); } catch { if (x?.id !== undefined) refuse(x.id, -32603, 'Demande illisible.'); }
  }
});
// The client left: nothing may stay behind.
lines.on('close', () => process.exit(0));
`;
}

/** The extension file Claude Desktop installs by a double click: a zip of the manifest and the program. */
export function extension(script: string, skills: Skill[]): Buffer {
  const manifest = {
    manifest_version: '0.3', name: 'polis', display_name: 'Polis', version: '0.1.0',
    description: 'Lit la parcelle, le PLU, les analyses et le volume ouverts dans Polis, sur cet ordinateur.',
    author: { name: 'Polis' },
    server: { type: 'node', entry_point: 'server/index.mjs', mcp_config: { command: 'node', args: ['${__dirname}/server/index.mjs'], env: {} } },
    tools: TOOLS.map(({ name, description }) => ({ name, description })),
    ...(skills.length ? { prompts: skills.map((k) => ({ name: k.name, description: k.description, arguments: ['demande'], text: k.body })), prompts_generated: true } : {}),
    compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
  };
  return zip([['manifest.json', JSON.stringify(manifest, null, 2)], ['server/index.mjs', script]]);
}

/** A zip without compression: enough for two small text files. */
export function zip(files: [name: string, text: string][]): Buffer {
  const parts: Buffer[] = [];
  const index: Buffer[] = [];
  let at = 0;
  for (const [name, text] of files) {
    const data = Buffer.from(text);
    const title = Buffer.from(name);
    // Version 2.0, UTF-8 names, stored, 1 January 2026.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(((2026 - 1980) << 9) | (1 << 5) | 1, 8);
    common.writeUInt32LE(crc32(data), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(title.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), common, title, data);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), common, place, title);
    at += 4 + common.length + title.length + data.length;
  }
  const size = index.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(size, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, ...index, Buffer.from('PK\x05\x06', 'latin1'), end]);
}
