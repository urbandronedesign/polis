/**
 * /api/sources, for the page of this computer and, when Polis is shared, for those of the lab: behind the same session
 * or class code as the rest of /api (server/api.ts).
 *
 *   POST /ask    { fresh?, asks: [{ url, body?, range? }] }
 *                → frames, each as soon as it is ready: length of the head (4 bytes), head (JSON), body
 *   GET  /calls  what was asked and what was spared, by service: today, and over 30 days
 *
 * Several questions share one connection: a browser opens six at most to one address.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { SERVICES, type CallsAnswer, type Head } from '../../src/data/sources';
import { onNetwork, realPlace } from '../library/folder';
import { dataDir } from '../secrets';
import { Broker, NotListed, type Ask, type Reply } from './broker';
import { overHttps } from './net';
import { Store } from './store';

/** Answers can be asked for again: on Windows they stay on this PC, out of the folder that may follow a school account. */
export const sourcesDir = (): string =>
  !process.env.POLIS_DATA_DIR && process.platform === 'win32' && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Polis', 'sources') : path.join(dataDir(), 'sources');
const MOST_ASKS = 80;
const MOST_BODY = 8_000_000;
/** For one Polis, all people together. */
const MOST_WAITING = 600;

function openHere(): Broker {
  const dir = realPlace(sourcesDir());
  // SQLite's file gets damaged on a network drive. Without the store, Polis asks the services itself, as before.
  if (onNetwork(dir)) throw new Error('dossier réseau');
  return new Broker(new Store(dir), overHttps());
}

const names = (list: { service: string }[]) => list.map((c) => ({ ...c, name: SERVICES.find((s) => s.id === c.service)?.name ?? c.service })) as CallsAnswer['today'];

/** `open` is called at the first request only. */
export function sourcesRoute(open: () => Broker = openHere) {
  let broker: Broker | null | undefined;
  let waiting = 0;
  const say = (res: ServerResponse, status: number, body: object) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };
  return async (url: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (broker === undefined) {
      try { broker = open(); } catch (e) { broker = null; console.warn('Sources partagées non disponibles :', (e as Error).message); }
    }
    // The page then asks as it did before there was a store.
    if (!broker) return say(res, 404, { error: 'pas de réserve sur ce Polis' });
    const b = broker;
    const at = url.split('?')[0];
    try {
      if (at === '/calls' && req.method === 'GET') {
        const day = (back: number) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
        return say(res, 200, { today: names(b.store.counts(day(0))), month: names(b.store.counts(day(30))), kept: b.store.usage() } satisfies CallsAnswer);
      }
      if (at !== '/ask' || req.method !== 'POST') return say(res, 404, { error: 'inconnu' });
      const parts: Buffer[] = [];
      let size = 0;
      for await (const c of req) {
        if ((size += (c as Buffer).length) > MOST_BODY) return say(res, 413, { error: 'question trop longue' });
        parts.push(c as Buffer);
      }
      let job: { fresh?: unknown; asks?: unknown };
      try { job = JSON.parse(Buffer.concat(parts).toString()) as typeof job; } catch { return say(res, 400, { error: 'question illisible' }); }
      const asks = job?.asks as Ask[];
      const text = (v: unknown) => v === undefined || typeof v === 'string';
      if (!Array.isArray(asks) || !asks.length || asks.length > MOST_ASKS || asks.some((a) => typeof a?.url !== 'string' || !text(a.body) || !text(a.range))) return say(res, 400, { error: 'question illisible' });
      if (waiting + asks.length > MOST_WAITING) return say(res, 503, { error: 'trop de demandes à la fois' });
      const gone = new AbortController();
      res.on('close', () => gone.abort(new DOMException('page partie', 'AbortError')));
      const fresh = typeof job.fresh === 'number' ? job.fresh : undefined;
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      waiting += asks.length;
      await Promise.all(asks.map(async (a, i) => {
        let r: Reply;
        let why = '';
        try {
          r = await b.ask({ url: a.url, body: a.body, range: a.range }, { signal: gone.signal, fresh });
        } catch (e) {
          if (gone.signal.aborted) return;
          why = (e as Error).message;
          r = { status: e instanceof NotListed ? 403 : 502, type: 'text/plain; charset=utf-8', body: Buffer.from(why), state: 'passed' };
        } finally {
          waiting--;
        }
        if (res.destroyed) return;
        const head = Buffer.from(JSON.stringify({ i, status: r.status, type: r.type, state: r.state, at: r.at, part: r.contentRange, size: r.body.length } satisfies Head));
        const length = Buffer.alloc(4);
        length.writeUInt32BE(head.length);
        // One piece: two answers must not be mixed.
        res.write(Buffer.concat([length, head]));
        res.write(r.body);
      }));
      res.end();
    } catch (e) {
      if (res.headersSent) res.destroy(); else say(res, 500, { error: (e as Error).message });
    }
  };
}
