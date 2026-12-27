/**
 * Everything the page asks of this computer, under /api, behind `onlyPolisPage`.
 * Used as is by the development server (vite.config.ts) and by the app (serve.ts).
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchDocument, Refused } from './documentFetch';
import { BadRequest, getReglementPdf, parseReglementRequest } from './gpuArchive';
import { onlyPolisPage } from './guard';
import { forward, SERVICES } from './proxy';
import { keyRoute, KeyStore } from './secrets';

type Route = (req: IncomingMessage, res: ServerResponse, query: URLSearchParams) => Promise<void>;

/** The règlement PDF of a GPU document: ?gpuDocId, plus &partition &nomfic
 *  (from the zone) to read its file directly instead of the PLU archive. */
const reglement: Route = async (_req, res, query) => {
  try {
    const { pdf, filename } = await getReglementPdf(parseReglementRequest(query));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Reglement-Filename', encodeURIComponent(filename));
    res.end(pdf);
  } catch (e) {
    res.statusCode = e instanceof BadRequest ? 400 : 502;
    res.end('gpu-reglement: ' + (e as Error).message);
  }
};

/** A règlement on a public web site: ?url. */
const document: Route = async (_req, res, query) => {
  try {
    const { type, body } = await fetchDocument(query.get('url') ?? '');
    res.setHeader('Content-Type', type);
    // Someone else's page: if opened directly, it must not run as Polis.
    res.setHeader('Content-Security-Policy', 'sandbox');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(body);
  } catch (e) {
    res.statusCode = e instanceof Refused ? 400 : 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end((e as Error).message);
  }
};

/** `services` is replaced in tests only. */
export function createApi(services = SERVICES, store = new KeyStore()) {
  const routes: Record<string, Route> = { '/api/secret/cesium': keyRoute(store), '/api/gpu-reglement': reglement, '/api/fetch': document };
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const url = req.url ?? '/';
    if (!/^\/api(?:[/?]|$)/i.test(url)) return next();
    onlyPolisPage(req, res, () => {
      const cut = url.indexOf('?');
      const path = cut < 0 ? url : url.slice(0, cut);
      if (Object.hasOwn(routes, path)) return void routes[path](req, res, new URLSearchParams(cut < 0 ? '' : url.slice(cut)));
      const prefix = path.split('/', 3).join('/');
      if (Object.hasOwn(services, prefix)) return forward(services[prefix], url.slice(prefix.length), req, res);
      res.statusCode = 404;
      res.end();
    });
  };
}
