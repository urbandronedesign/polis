/**
 * The free public services, reached through the local server so that the page
 * never meets a CORS wall. The one list of them, for development and for the app.
 */

import http from 'node:http';
import https from 'node:https';
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http';

export const SERVICES: Record<string, string> = {
  '/api/apicarto': 'https://apicarto.ign.fr', // GPU (zoning) + cadastre
  '/api/geocode': 'https://data.geopf.fr', // BAN / IGN geocoder
  '/api/ollama': 'http://127.0.0.1:11434', // local LLM
  '/api/alti': 'https://data.geopf.fr', // RGE ALTI ground levels
  '/api/georisques': 'https://georisques.gouv.fr',
  '/api/overpass': 'https://overpass-api.de', // OSM: nearby transit stops…
  '/api/overpass-fallback': 'https://overpass.kumi.systems', // …and its mirror
  '/api/openmeteo-archive': 'https://archive-api.open-meteo.com',
  '/api/openmeteo-air': 'https://air-quality-api.open-meteo.com',
};

/** The lab's model server (lab.ts): its address is never told to the page. */
export const PRIVATE = '/api/llm';

/** What concerns one connection only, or this computer only: never passed on. Referer (the page's
 *  local address) is: Overpass refuses browsers that send none (406). */
const DROP = /^(?:host|connection|keep-alive|proxy-.*|te|trailer|transfer-encoding|upgrade|expect|cookie|set-cookie|origin|sec-.*|x-polis-.*)$/i;
const passOn = (headers: IncomingMessage['headers']): OutgoingHttpHeaders =>
  Object.fromEntries(Object.entries(headers).filter(([name, v]) => v !== undefined && !DROP.test(name)));

/** `path` is what follows the service's prefix, query included. `body` replaces the page's, when it was read before. */
export function forward(target: string, path: string, req: IncomingMessage, res: ServerResponse, hidden = false, body?: Buffer): void {
  const base = new URL(target);
  const headers = passOn(req.headers);
  // A body of unknown length must stay chunked.
  if (body) headers['content-length'] = body.length;
  else if (req.headers['transfer-encoding']) headers['transfer-encoding'] = 'chunked';
  const up = (base.protocol === 'https:' ? https : http).request({
    protocol: base.protocol, hostname: base.hostname, port: base.port, agent: false,
    method: req.method, path: path.startsWith('/') ? path : `/${path}`, headers,
  });
  up.on('response', (r) => {
    const back = passOn(r.headers);
    delete back.location; // the page would follow it with its key (session.ts), or see a private address
    try {
      res.writeHead(r.statusCode ?? 502, back);
    } catch { // a status or header no server should send
      r.destroy();
      return fail();
    }
    r.on('error', () => res.destroy());
    r.pipe(res);
  });
  const fail = () => {
    if (res.headersSent) return void res.destroy();
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end(`${hidden ? 'Le serveur de l’assistant' : base.host} ne répond pas.`);
  };
  up.on('error', fail);
  res.on('close', () => up.destroy()); // the page gave up: stop there too
  if (body) up.end(body);
  else req.pipe(up);
}
