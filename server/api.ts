/**
 * Everything the page asks of this computer, under /api, behind the session (session.ts); and /mcp/ for Claude (mcp.ts).
 * Used as is by the development server (vite.config.ts) and by the app (serve.ts).
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { createAssistant } from './assistant';
import { blenderRoute } from './blender';
import { connectorsRoute } from './connectors';
import { BadRequest, getReglementPdf, parseReglementRequest } from './gpuArchive';
import type { Lab } from './lab';
import { labOllama } from './labOllama';
import { libraryDir } from './library/folder';
import { openLibrary, placeOf } from './library/place';
import { libraryRoute } from './library/route';
import { linkedRoute } from './linked';
import { createMcp } from './mcp';
import { forward, PRIVATE, SERVICES } from './proxy';
import { keyRoute, KeyStore } from './secrets';
import { createSession } from './session';
import { sourcesRoute } from './sources/route';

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

/** `services` is replaced in tests only. With `lab`, its gate has already let the request in. */
export function createApi(services = SERVICES, store = new KeyStore(), lab?: Lab, { assistant = createAssistant(lab ? new KeyStore(null) : undefined, { lab: !!lab }), mcp = lab ? null : createMcp(), session = createSession(), library = lab ? null : libraryRoute(() => openLibrary(libraryDir()), () => placeOf(libraryDir()), libraryDir), sources = sourcesRoute(), linked = lab ? null : linkedRoute(), connectors = lab ? null : connectorsRoute() } = {}) {
  const guard = lab ? (_q: IncomingMessage, _s: ServerResponse, next: () => void) => next() : session.guard;
  const about: Route = async (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(lab?.about ?? { lab: false }));
  };
  const ticket: Route = async (_req, res, query) => {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ticket: session.ticket(query.get('for') ?? '') }));
  };
  if (lab) services = { ...services, ...lab.services };
  const routes: Record<string, Route> = { '/api/lab': about, '/api/secret/cesium': keyRoute(lab?.keys ?? (() => store)), '/api/gpu-reglement': reglement, '/api/blender': blenderRoute({ shared: !!lab }), ...(lab ? {} : { '/api/ticket': ticket }) };
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const url = req.url ?? '/';
    // For Claude's program, which is no page: it has its own token (mcp.ts).
    if (mcp && url.startsWith('/mcp/')) return mcp.program(url, req, res);
    if (!/^\/api(?:[/?]|$)/i.test(url)) return void ((!lab && session.door(req, res)) || next());
    guard(req, res, () => {
      const cut = url.indexOf('?');
      const path = cut < 0 ? url : url.slice(0, cut);
      if (library && (path === '/api/library' || path.startsWith('/api/library/'))) return void library(url.slice('/api/library'.length), req, res);
      if (linked && path.startsWith('/api/linked/')) return void linked(url.slice('/api/linked'.length), req, res);
      if (path.startsWith('/api/sources/')) return void sources(url.slice('/api/sources'.length), req, res);
      if (connectors && (path === '/api/connectors' || path.startsWith('/api/connectors/'))) return void connectors(path.slice('/api/connectors'.length), req, res);
      if (Object.hasOwn(routes, path)) return void routes[path](req, res, new URLSearchParams(cut < 0 ? '' : url.slice(cut)));
      if (path === '/api/assistant' || path.startsWith('/api/assistant/')) return void assistant(url.slice('/api/assistant'.length), req, res);
      if (mcp && (path === '/api/mcp' || path.startsWith('/api/mcp/'))) return mcp.page(url.slice('/api/mcp'.length), req, res);
      const prefix = path.split('/', 3).join('/');
      if (lab && prefix === '/api/ollama') return void labOllama(services[prefix], url.slice(prefix.length), req, res);
      if (Object.hasOwn(services, prefix)) return forward(services[prefix], url.slice(prefix.length), req, res, prefix === PRIVATE);
      res.statusCode = 404;
      res.end();
    });
  };
}
