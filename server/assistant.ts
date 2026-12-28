/**
 * The assistant's servers other than this computer's Ollama: the school's, Claude's API, any other
 * OpenAI-compatible service. Addresses and keys stay here, encrypted by Windows (secrets.ts); the page
 * is told that a key exists, never what it is. The page asks through /api/assistant/<slot>/…, a fixed
 * list of requests, and the key is added on the way out.
 *
 * Not offered on a shared Polis (lab.ts): the pages there travel in clear on the network, so a key
 * typed in them could be read, and an address typed in them would be opened by the host computer.
 */

import http from 'node:http';
import https from 'node:https';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';
import { baseUrl, whereOf, type Where } from '../src/chat/address';
import { KeyStore } from './secrets';

export type Slot = 'server' | 'anthropic' | 'cloud';
const SLOTS: Slot[] = ['server', 'anthropic', 'cloud'];
interface Entry { url: string; key: string }
type Entries = Partial<Record<Slot, Entry>>;

export interface SlotState { set: boolean; hasKey: boolean; url: string; where: Where }
export interface AssistantState { slots: Record<Slot, SlotState>; encrypted: boolean; lab: boolean }

export const ANTHROPIC = 'https://api.anthropic.com/v1';
const VERSION = '2026-10-21';
/** Joined files travel in base64 inside the request; the page stops at 24 MB of them (src/chat/llm.ts). */
const MAX_BODY = 32_000_000;
const CONNECT_MS = 15_000;

/** What the page may ask of each server, and nothing else. */
const ALLOWED: Record<Slot, Record<string, 'GET' | 'POST'>> = {
  server: { '/models': 'GET', '/chat/completions': 'POST' },
  cloud: { '/models': 'GET', '/chat/completions': 'POST' },
  anthropic: { '/models?limit=100': 'GET', '/messages': 'POST' },
};

class Refusal extends Error {}

/** One line of visible ASCII: anything else is a wrong paste, and could split a header. */
const plainKey = (key: string) => /^[\x21-\x7e]{1,500}$/.test(key);

export function checkEntry(slot: Slot, given: { url?: unknown; key?: unknown }, before?: Entry): Entry {
  const key = typeof given.key === 'string' ? given.key.trim() : undefined;
  if (key && !plainKey(key)) throw new Refusal('Cette clé contient des espaces ou des caractères inattendus : copiez-la de nouveau.');
  if (slot === 'anthropic') {
    if (!key) throw new Refusal('Collez votre clé API Anthropic.');
    if (/^sk-ant-(?:oat|ort|sid)/.test(key)) throw new Refusal('Ceci est un jeton d’abonnement Claude, pas une clé API : Polis ne l’utilise pas et ne l’a pas gardé. Pour votre abonnement, voyez « Connecter Claude (abonnement) ».');
    if (/^sk-ant-admin/.test(key)) throw new Refusal('Ceci est une clé d’administration, trop puissante pour Polis. Créez une clé API ordinaire.');
    if (!/^sk-ant-api/.test(key)) throw new Refusal('Une clé API Anthropic commence par « sk-ant-api ».');
    return { url: ANTHROPIC, key };
  }
  const url = baseUrl(typeof given.url === 'string' ? given.url : before?.url ?? '');
  if (!url) throw new Refusal('Adresse non valide. Exemple : http://192.168.1.20:8000');
  const where = whereOf(url);
  if (slot === 'cloud' && where !== 'internet') throw new Refusal('Cette adresse est sur votre réseau : réglez-la comme « Serveur de l’école ou de ce PC ».');
  if (where === 'internet' && !url.startsWith('https:')) throw new Refusal('Sur internet, l’adresse doit commencer par https:// : sinon vos questions et votre clé seraient lisibles en route.');
  // A key is for one address only: never sent to a new one without being given again.
  return { url, key: key ?? (before?.url === url ? before.key : '') };
}

const say = (res: ServerResponse, status: number, body: unknown, relay?: 'config' | 'unreachable' | 'moved') => {
  if (res.headersSent) return void res.destroy();
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(relay ? { 'X-Polis-Relay': relay } : {}) });
  res.end(JSON.stringify(body));
};

export async function readBody(req: IncomingMessage, max: number): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    if ((size += (c as Buffer).length) > max) return null;
    parts.push(c as Buffer);
  }
  return Buffer.concat(parts);
}

/** `anthropic` is replaced in tests only. */
export function createAssistant(store = new KeyStore(undefined, 'assistant'), { lab = false, anthropic = ANTHROPIC } = {}) {
  const read = async (): Promise<Entries> => JSON.parse((await store.get()) ?? '{}') as Entries;
  let last: Promise<unknown> = Promise.resolve();
  /** One change at a time: two at once would lose one of them. */
  const change = (f: (e: Entries) => void, anyway = false) => {
    const next = last.then(async () => {
      // Erasing must work even when what was kept can no longer be read.
      const e = anyway ? await read().catch((): Entries => ({})) : await read();
      f(e);
      if (Object.keys(e).length) await store.set(JSON.stringify(e));
      else await store.clear();
    });
    last = next.catch(() => {});
    return next;
  };
  const state = async (): Promise<AssistantState> => {
    const e = lab ? {} : await read();
    const of = (s: Slot): SlotState => ({ set: !!e[s], hasKey: !!e[s]?.key, url: s === 'anthropic' ? '' : e[s]?.url ?? '', where: s === 'server' && e.server ? whereOf(e.server.url) : s === 'server' ? 'school' : 'internet' });
    return { slots: { server: of('server'), anthropic: of('anthropic'), cloud: of('cloud') }, encrypted: store.encrypted, lab };
  };

  async function relay(slot: Slot, path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (ALLOWED[slot][path] !== req.method) return say(res, 403, { error: 'Demande non permise.' }, 'config');
    const entry = (await read())[slot];
    if (!entry) return say(res, 409, { error: 'Ce serveur n’est pas encore réglé. Ouvrez les Réglages.' }, 'config');
    const body = await readBody(req, MAX_BODY);
    // The page says which address it showed. Another one may have been set since, in another window: nothing goes there unseen.
    if (slot !== 'anthropic' && (req.headers['x-polis-to'] === undefined ? req.method === 'POST' : req.headers['x-polis-to'] !== encodeURIComponent(entry.url))) {
      return say(res, 409, { error: 'L’adresse de ce serveur a changé. Cette demande n’est pas partie.' }, 'moved');
    }
    // The rest of it was not read: the next question must not wait behind it on this connection.
    if (!body) res.setHeader('Connection', 'close');
    if (!body) return say(res, 413, { error: 'Envoi trop lourd : joignez moins de fichiers, ou commencez une nouvelle conversation.' }, 'config');

    const url = new URL((slot === 'anthropic' ? anthropic : entry.url) + path);
    // Built here from nothing: no cookie, origin or other header of the page goes out.
    const headers: OutgoingHttpHeaders = {
      Accept: 'application/json, text/event-stream', 'User-Agent': 'Polis',
      ...(body.length ? { 'Content-Type': 'application/json', 'Content-Length': body.length } : {}),
      ...(slot === 'anthropic' ? { 'x-api-key': entry.key, 'anthropic-version': VERSION } : entry.key ? { Authorization: `Bearer ${entry.key}` } : {}),
    };
    const up = (url.protocol === 'https:' ? https : http).request(url, { method: req.method, headers, agent: false });
    const unreachable = (why: string) => say(res, 502, { error: why }, 'unreachable');
    // Only for the connection: a local model may take minutes to load before its first word.
    const late = setTimeout(() => up.destroy(new Error('late')), CONNECT_MS);
    up.on('socket', (s) => s.once(url.protocol === 'https:' ? 'secureConnect' : 'connect', () => clearTimeout(late)));
    up.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(late);
      unreachable(/CERT|SELF_SIGNED|TLS|SSL/i.test(e.code ?? '') ? 'Le certificat de ce serveur n’est pas valable.'
        : slot === 'anthropic' ? 'Anthropic ne répond pas. Vérifiez votre connexion à internet.'
          : 'Ce serveur ne répond pas. Vérifiez l’adresse, et qu’il est démarré et relié au même réseau.');
    });
    up.on('response', (r) => {
      const status = r.statusCode ?? 502;
      const type = /^(?:application\/json|text\/event-stream|text\/plain|application\/x-ndjson)\b/i.exec(String(r.headers['content-type'] ?? ''))?.[0] ?? 'text/plain';
      r.on('error', () => res.destroy());
      if (status >= 300 && status < 400) {
        r.resume();
        return unreachable('Ce serveur renvoie vers une autre adresse. Polis ne la suit pas, pour ne pas y envoyer votre clé : corrigez l’adresse.');
      }
      if (status === 200) {
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        r.on('close', () => { if (!r.complete) res.destroy(); }); // cut short: the page must know
        return void r.pipe(res);
      }
      // An error may repeat the key it was given.
      let text = '';
      r.setEncoding('utf8');
      r.on('data', (d: string) => { if (text.length < 20_000) text += d; });
      r.on('end', () => {
        if (res.headersSent || res.destroyed) return;
        res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(entry.key ? text.replaceAll(entry.key, '[clé]') : text);
      });
    });
    res.on('close', () => { clearTimeout(late); up.destroy(); }); // Stop in the page stops the model, and the bill
    up.end(body);
  }

  /** `rest` is what follows /api/assistant, query included. */
  return async (rest: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      if (rest === '' && req.method === 'GET') return say(res, 200, await state());
      const [, name, path] = /^\/([a-z]+)(\/.*)?$/.exec(rest) ?? [];
      const slot = SLOTS.find((s) => s === name);
      if (!slot) return say(res, 404, { error: 'Adresse inconnue.' });
      if (lab) return say(res, 403, { error: 'Sur un Polis partagé, chacun utilise l’assistant du labo. Pour votre propre clé, installez Polis sur votre ordinateur.' }, 'config');
      if (path) return await relay(slot, path, req, res);
      if (req.method === 'DELETE') await change((e) => { delete e[slot]; }, true);
      else if (req.method === 'PUT') {
        const raw = await readBody(req, 8000);
        let given: { url?: unknown; key?: unknown } | null = null;
        try {
          given = raw && (JSON.parse(raw.toString()) as object);
        } catch { /* refused below */ }
        if (!given || typeof given !== 'object') throw new Refusal('Demande illisible.');
        await change((e) => { e[slot] = checkEntry(slot, given!, e[slot]); });
      } else return say(res, 405, { error: 'Méthode refusée.' });
      say(res, 200, await state());
    } catch (e) {
      // Never the message of an unknown error: it could quote what it failed to read.
      say(res, e instanceof Refusal ? 400 : 500, { error: e instanceof Refusal ? e.message : 'Réglages de l’assistant illisibles sur cet ordinateur. Effacez-les, puis redonnez-les.' }, 'config');
    }
  };
}
