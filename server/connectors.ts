/**
 * /api/connectors: the private map services of the person (src/connectors/model.ts), kept encrypted by Windows with their keys.
 * For the page of this computer alone, behind its session (api.ts); never in a shared Polis: the keys are personal.
 *
 *   GET    /                    the list, without any secret
 *   PUT    /<id>                keeps one                DELETE /<id>
 *   GET    /<id>/key            the key of a provider of the catalogue, which the page asks directly
 *   GET    /<id>/tile/z/x/y     one image of the person's own server
 *   GET    /<id>/layers         what a WMS server offers (its XML, as text)
 *
 * The page gives numbers, never an address: only what the person saved can be reached. No redirection is followed.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkOwn, checkService, Refusal, signed, tileAddress, type ConnectorsState, type Entry, type Own, type Shown } from '../src/connectors/model';
import { providerById } from '../src/connectors/providers';
import { readBody } from './assistant';
import { KeyStore } from './secrets';

type Entries = Record<string, Entry>;
const MOST = 40;
const TILE = 8_000_000;
const XML = 20_000_000;
const WAIT_MS = 20_000;
const IMAGE = /^image\/(?:png|jpe?g|webp|gif)\b/i;

const say = (res: ServerResponse, status: number, body: unknown) => {
  if (res.headersSent) return void res.destroy();
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(body));
};
class Upstream extends Error { constructor(readonly status: number, text: string) { super(text); } }

const shown = (id: string, e: Entry): Shown => {
  if (e.kind === 'service') return { id, kind: 'service', hasKey: true };
  const { secret, ...rest } = e;
  return { id, ...rest, hasKey: !!secret };
};

async function fetched(o: Own, u: URL, most: number, gone: AbortSignal): Promise<{ type: string; body: Buffer }> {
  const { url, headers } = signed(o, u);
  let r: Response;
  try {
    r = await fetch(url, { headers: { 'User-Agent': 'Polis', ...headers }, redirect: 'manual', signal: AbortSignal.any([gone, AbortSignal.timeout(WAIT_MS)]) });
  } catch (e) {
    const code = String((e as { cause?: { code?: string } }).cause?.code ?? '');
    throw new Upstream(502, /CERT|SELF_SIGNED|TLS|SSL|VERIFY/i.test(code) ? 'Le certificat de ce serveur n’est pas valable.' : 'Ce serveur ne répond pas. Vérifiez l’adresse et votre connexion.');
  }
  const stop = (status: number, text: string) => { void r.body?.cancel().catch(() => {}); return new Upstream(status, text); };
  if (r.status >= 300 && r.status < 400) throw stop(502, 'Ce serveur renvoie vers une autre adresse. Polis ne la suit pas, pour ne pas y envoyer votre clé : corrigez l’adresse.');
  if (r.status === 401 || r.status === 403) throw stop(403, 'Ce serveur refuse la clé ou le mot de passe.');
  if (r.status === 404 || r.status === 204) throw stop(404, 'Rien à cet endroit.');
  if (r.status === 429) throw stop(429, 'Ce serveur demande d’attendre : trop de demandes.');
  if (!r.ok || !r.body) throw stop(502, `Ce serveur répond par une erreur (${r.status}).`);
  const parts: Buffer[] = [];
  let size = 0;
  try {
    for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += c.length) > most) throw new Upstream(502, 'Réponse trop lourde.');
      parts.push(Buffer.from(c));
    }
  } catch (e) {
    throw e instanceof Upstream ? e : new Upstream(502, 'Ce serveur a coupé sa réponse.');
  }
  return { type: r.headers.get('content-type') ?? '', body: Buffer.concat(parts) };
}

export function connectorsRoute(store = new KeyStore(undefined, 'connectors')) {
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
  const state = async (): Promise<ConnectorsState> => ({ list: Object.entries(await read()).map(([id, e]) => shown(id, e)), encrypted: store.encrypted });

  async function put(id: string, req: IncomingMessage): Promise<void> {
    const raw = await readBody(req, 20_000);
    let given: Record<string, unknown> | null = null;
    try { given = raw && (JSON.parse(raw.toString()) as Record<string, unknown>); } catch { /* refused below */ }
    if (!given || typeof given !== 'object') throw new Refusal('Demande illisible.');
    const provider = providerById(id);
    await change((e) => {
      if (!Object.hasOwn(e, id) && Object.keys(e).length >= MOST) throw new Refusal('Trop de connecteurs : effacez-en un.');
      const before = Object.hasOwn(e, id) ? e[id] : undefined;
      e[id] = provider ? checkService(given, provider.check) : checkOwn(given, before?.kind === 'service' ? undefined : before);
    });
  }

  /** `rest` is what follows /api/connectors. */
  return async (rest: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const gone = new AbortController();
    res.on('close', () => gone.abort());
    try {
      if (rest === '' && req.method === 'GET') return say(res, 200, await state());
      const [, id, what = ''] = /^\/([a-z][a-z\d-]{0,40})(\/.*)?$/.exec(rest) ?? [];
      if (!id || (!providerById(id) && !/^own-[a-z\d]{4,20}$/.test(id))) return say(res, 404, { error: 'Connecteur inconnu.' });
      if (!what && req.method === 'PUT') { await put(id, req); return say(res, 200, await state()); }
      if (!what && req.method === 'DELETE') { await change((e) => { delete e[id]; }, true); return say(res, 200, await state()); }
      if (req.method !== 'GET') return say(res, 405, { error: 'Demande non permise.' });
      const all = await read();
      const e = Object.hasOwn(all, id) ? all[id] : undefined;
      if (!e) return say(res, 404, { error: 'Ce connecteur n’est pas réglé.' });
      if (e.kind === 'service') return what === '/key' ? say(res, 200, { key: e.key }) : say(res, 404, { error: 'Demande inconnue.' });
      if (what === '/layers' && e.kind === 'wms') {
        const u = new URL(e.url);
        for (const [k, v] of Object.entries({ SERVICE: 'WMS', REQUEST: 'GetCapabilities', VERSION: e.version })) u.searchParams.set(k, v);
        const { type, body } = await fetched(e, u, XML, gone.signal);
        if (!/xml/i.test(type)) throw new Upstream(502, 'Ce n’est pas un service WMS : il ne donne pas sa liste de couches.');
        return say(res, 200, { xml: new TextDecoder(/encoding=["']iso-8859-1/i.test(body.subarray(0, 200).toString('latin1')) ? 'latin1' : 'utf-8').decode(body) });
      }
      const t = /^\/tile\/(\d{1,2})\/(\d{1,8})\/(\d{1,8})$/.exec(what);
      if (!t) return say(res, 404, { error: 'Demande inconnue.' });
      const [z, x, y] = t.slice(1).map(Number);
      if (z > 24 || x >= 2 ** z || y >= 2 ** z) return say(res, 400, { error: 'Carreau hors de la carte.' });
      if (e.kind === 'wms' && !e.layers) return say(res, 409, { error: 'Choisissez d’abord une couche de ce service.' });
      const { type, body } = await fetched(e, tileAddress(e, z, x, y), TILE, gone.signal);
      const image = IMAGE.exec(type)?.[0];
      if (!image) throw new Upstream(502, 'Ce serveur n’a pas donné une image. Vérifiez l’adresse et la couche.');
      res.writeHead(200, { 'Content-Type': image, 'Content-Length': body.length, // Not kept by the browser: another address or password under the same name must show at once.
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(body);
    } catch (e) {
      if (res.destroyed) return;
      if (e instanceof Refusal) say(res, 400, { error: e.message });
      else if (e instanceof Upstream) say(res, e.status, { error: e.message });
      else say(res, 500, { error: 'Les connecteurs enregistrés sont illisibles sur ce compte Windows.' });
    }
  };
}
