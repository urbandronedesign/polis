/**
 * Sharing Polis with a few computers of the same private network. Off unless asked for
 * (`npm run lab`, or the app's menu). It listens on one private address, asks for a code,
 * and answers no computer from outside.
 *
 * On a plain http address other than localhost, browsers send no Sec-Fetch-Site. What replaces
 * it here: the session cookie, which they never attach to a request made by another site.
 */

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BlockList, isIPv4 } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import path from 'node:path';
import { PRIVATE } from './proxy';
import { KeyStore } from './secrets';

export interface LabConfig {
  /** Private IPv4 address of this computer that the others will open. */
  address: string;
  code: string;
  /** The lab's language model server. Its address stays here, the pages never see it. */
  llm?: { url: string; model: string; name?: string };
}

const inside = new BlockList();
inside.addSubnet('10.0.0.0', 8);
inside.addSubnet('172.16.0.0', 12);
inside.addSubnet('192.168.0.0', 16);
const loopback = new BlockList();
loopback.addSubnet('127.0.0.0', 8);

const v4 = (ip = '') => ip.replace(/^::ffff:/i, '');
export const isLabAddress = (ip?: string): boolean => isIPv4(v4(ip)) && inside.check(v4(ip));
const mayCall = (ip?: string) => isLabAddress(ip) || (isIPv4(v4(ip)) && loopback.check(v4(ip)));

export const labAddresses = (): { name: string; address: string }[] =>
  Object.entries(networkInterfaces()).flatMap(([name, all]) => (all ?? []).filter((a) => !a.internal && isLabAddress(a.address)).map((a) => ({ name, address: a.address })));

/** No 0/O, 1/I/L: the code is read aloud. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = (): string => Array.from({ length: 9 }, (_, i) => (i === 4 ? '-' : LETTERS[randomInt(LETTERS.length)])).join('');
const digest = (code: string) => createHash('sha256').update(code.toUpperCase().replace(/[^A-Z0-9]/g, '')).digest();

export const labFile = (dir = process.env.POLIS_DATA_DIR ?? path.join(process.env.APPDATA ?? '', 'Polis')) => path.join(dir, 'lab.json');

export async function readLab(file = labFile()): Promise<Partial<LabConfig>> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, '')) as Partial<LabConfig>;
  } catch {
    throw new Error(`Le fichier ${file} n’est pas lisible : corrigez-le, ou supprimez-le pour repartir de zéro.`);
  }
}

export async function writeLab(config: LabConfig, file = labFile()): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(config, null, 2));
}

/** Origin of the model server, or an explanation. */
function llmOrigin(url: string): string {
  const u = URL.canParse(url) ? new URL(url) : null;
  if (!u || !/^https?:$/.test(u.protocol) || !/^\/(?:v1\/?)?$/.test(u.pathname)) throw new Error('Adresse du serveur LLM non valide. Exemple : http://192.168.1.20:8000');
  return u.origin;
}

const HOURS = 12;
const TRIES = 5;
const PAUSE = 60_000;
const COOKIE = 'polis-lab';
const STYLE = 'body{font:16px/1.5 system-ui,sans-serif;background:#F4F1E9;color:#1d1b16;display:grid;place-items:center;min-height:100vh;margin:0}form{max-width:22rem;padding:1.5rem}input,button{font:inherit;box-sizing:border-box;width:100%;min-height:44px;padding:.5rem .75rem;margin-top:.5rem;border:1px solid #6b665a;border-radius:4px;background:#fff;color:inherit}button{background:#1d1b16;color:#fff}[role=alert]{color:#9b1c1c}';

const loginPage = (error: string) => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polis</title><style>${STYLE}</style>
<form method="post" action="/login"><h1>Polis</h1><label for="code">Code du labo</label><input id="code" name="code" autocomplete="off" autofocus required>${error ? `<p role="alert">${error}</p>` : ''}<button>Entrer</button>
<p>Vos dessins restent dans le navigateur de cet ordinateur. Pour les emporter, enregistrez le projet.</p></form></html>`;

export type Lab = ReturnType<typeof createLab>;

export function createLab(config: LabConfig, now = Date.now) {
  if (!config.code || digest(config.code).equals(digest('')) || config.code.replace(/[^a-z0-9]/gi, '').length < 8) throw new Error('Le code du labo doit avoir au moins 8 lettres ou chiffres.');
  const names = new Set([config.address, hostname().toLowerCase(), `${hostname().toLowerCase()}.local`]);
  const wanted = digest(config.code);
  const sessions = new Map<string, { until: number; keys: KeyStore }>();
  const failures = new Map<string, { count: number; until: number }>();
  if (config.llm && !(typeof config.llm.model === 'string' && config.llm.model.trim())) throw new Error('Dans les réglages du partage, « llm » doit indiquer le nom du modèle (« model »).');
  const llm = config.llm ? { origin: llmOrigin(config.llm.url), model: config.llm.model, name: config.llm.name ?? '' } : null;

  const sessionOf = (req: IncomingMessage) => {
    const id = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
    const s = id ? sessions.get(id) : undefined;
    if (s && s.until > now()) return s;
    if (id) sessions.delete(id);
    return null;
  };
  const refuse = (res: ServerResponse, status: number, text: string) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(text);
  };
  const showLogin = (res: ServerResponse, status: number, error = '') => {
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    });
    res.end(loginPage(error));
  };

  async function login(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const who = v4(req.socket.remoteAddress);
    const past = failures.get(who);
    const waiting = () => showLogin(res, 429, 'Trop d’essais. Attendez une minute.');
    if (past && past.count >= TRIES) {
      if (past.until > now()) return waiting();
      failures.delete(who);
    }
    let body = '';
    for await (const c of req) if ((body += c).length > 1000) return refuse(res, 400, 'Texte trop long.');
    // Again: many tries may have been sent at once. Nothing is awaited from here to the count.
    if ((failures.get(who)?.count ?? 0) >= TRIES) return waiting();
    if (!timingSafeEqual(digest(new URLSearchParams(body).get('code') ?? ''), wanted)) {
      const count = (failures.get(who)?.count ?? 0) + 1;
      failures.set(who, { count, until: now() + PAUSE });
      return showLogin(res, 403, 'Ce code n’est pas le bon.');
    }
    failures.delete(who);
    for (const [id, s] of sessions) if (s.until <= now()) sessions.delete(id);
    const id = randomBytes(32).toString('base64url');
    sessions.set(id, { until: now() + HOURS * 3_600_000, keys: new KeyStore(null) });
    res.writeHead(303, { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${HOURS * 3600}` });
    res.end();
  }

  /** Whether the request comes from this page: another site open in the same browser must get nothing. */
  function ownPage({ method, headers }: IncomingMessage): boolean {
    const site = headers['sec-fetch-site'];
    if (site !== undefined && site !== 'same-origin') return false;
    // Browsers always name the origin when they send something.
    return headers.origin === undefined ? method === 'GET' || method === 'HEAD' : headers.origin === `http://${headers.host}`;
  }

  return {
    address: config.address,
    services: llm ? { [PRIVATE]: llm.origin } : ({} as Record<string, string>),
    /** What the page is told: enough to fill in the assistant's settings. */
    about: { lab: true, chat: llm && { path: '/api/llm/v1', model: llm.model, name: llm.name } },
    /** Each person's Cesium key, in memory until they leave. The one of this computer's owner is never given out. */
    keys: (req: IncomingMessage) => sessionOf(req)!.keys,
    /** Everything passes here first; `next` is for people who gave the code. */
    gate(req: IncomingMessage, res: ServerResponse, next: () => void): void {
      const host = /^([^:]+)(?::\d+)?$/.exec((req.headers.host ?? '').toLowerCase())?.[1] ?? '';
      if (!mayCall(req.socket.remoteAddress) || !names.has(host)) return refuse(res, 403, 'Réservé au réseau du labo.');
      const at = (req.url ?? '/').split('?')[0];
      if (at === '/login' && req.method === 'POST') {
        if (!ownPage(req)) return refuse(res, 403, 'Ouvrez Polis par son adresse.');
        return void login(req, res).catch(() => res.destroy());
      }
      const api = /^\/api(?:\/|$)/i.test(at);
      if (!sessionOf(req)) return api ? refuse(res, 401, 'Session terminée : rechargez la page et redonnez le code du labo.') : showLogin(res, 200);
      if (at === '/login') return void res.writeHead(303, { Location: '/' }).end();
      if (api && !ownPage(req)) return refuse(res, 403, 'Réservé à la page Polis.');
      // Asking the models, not installing or deleting them.
      if (/^\/api\/ollama(?:\/|$)/.test(at) && !/^\/api\/ollama\/api\/(?:tags|chat|generate|show|version)$/.test(at)) return refuse(res, 403, 'Non permis depuis un autre ordinateur.');
      if (/^\/api\/llm(?:\/|$)/.test(at) && !/^\/api\/llm\/v1\/(?:models|chat\/completions)$/.test(at)) return refuse(res, 403, 'Non permis.');
      next();
    },
  };
}
