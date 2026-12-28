/** One question to one public service: nothing but https, no private address, no redirection followed blindly, no answer without end. */

import { lookup as systemLookup } from 'node:dns';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createGunzip } from 'node:zlib';

export interface Sent { url: URL; body?: string; range?: string; etag?: string; modified?: string }
export interface Received {
  status: number;
  type: string;
  body: Buffer;
  etag?: string;
  modified?: string;
  contentRange?: string;
  /** Seconds asked for by the service. */
  wait?: number;
}
export interface Limits { most: number; signal: AbortSignal; allowed(u: URL): boolean }
export type Net = (sent: Sent, limits: Limits) => Promise<Received>;

const closed = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) closed.addSubnet(net, bits);
/** Apart: in one list, "::/3" would also cover every IPv4 address, written ::ffff:a.b.c.d. */
const closed6 = new BlockList();
// Only 2000::/3 is public; inside it, what stands for an IPv4 address or for examples.
for (const [net, bits] of [['::', 3], ['4000::', 2], ['8000::', 1], ['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const) closed6.addSubnet(net, bits, 'ipv6');
export const isPublic = (ip: string): boolean => {
  const v4 = /^::ffff:([\d.]+)$/i.exec(ip)?.[1] ?? ip;
  const kind = isIP(v4);
  return kind === 4 ? !closed.check(v4) : kind === 6 && !closed6.check(v4, 'ipv6');
};

/** The name is looked up once, and the connection goes to the address that was checked. */
export const publicLookup = (real: typeof systemLookup = systemLookup): LookupFunction => (name, options, done) => {
  real(name, { ...options, all: true }, (e, found) => {
    if (e) return done(e, []);
    const list = found as { address: string; family: number }[];
    if (!list.length || list.some((a) => !isPublic(a.address))) return done(Object.assign(new Error(`${name} : adresse non publique`), { code: 'EPRIVATE' }), []);
    if (options.all) done(null, list); else done(null, list[0].address, list[0].family);
  });
};

/** Says what it is: a service must be able to recognise it, and to refuse it. */
const AGENT = 'Polis (outil pédagogique, usage local)'.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
const IDLE = 60_000;
/** A service that sends a few bytes a minute is never idle: the whole answer has its own limit. */
const WHOLE = 10 * 60_000;
const MOVES = 3;

const agent = new https.Agent({ keepAlive: true, maxSockets: 8 });

export const overHttps = (lookup: LookupFunction = publicLookup()): Net => {
  const once = (sent: Sent, { most, signal }: Limits) => new Promise<Received & { to?: string }>((done, fail) => {
    const headers: Record<string, string> = { 'User-Agent': AGENT, Accept: '*/*', 'Accept-Encoding': sent.range ? 'identity' : 'gzip' };
    if (sent.range) headers.Range = sent.range;
    if (sent.etag) headers['If-None-Match'] = sent.etag;
    if (sent.modified) headers['If-Modified-Since'] = sent.modified;
    if (sent.body !== undefined) Object.assign(headers, { 'Content-Type': sent.url.hostname === 'apicarto.ign.fr' ? 'application/json' : 'text/plain', 'Content-Length': String(Buffer.byteLength(sent.body)) });
    const req = https.request(sent.url, { method: sent.body === undefined ? 'GET' : 'POST', headers, lookup, agent, signal, timeout: IDLE });
    const late = setTimeout(() => { fail(new Error('réponse trop lente')); req.destroy(); }, WHOLE);
    late.unref();
    req.on('close', () => clearTimeout(late));
    req.on('timeout', () => req.destroy(Object.assign(new Error('le service ne répond pas'), { code: 'ETIMEDOUT' })));
    req.on('error', fail);
    req.on('response', (r) => {
      const h = r.headers;
      const encoding = h['content-encoding'];
      const stream = encoding === 'gzip' ? r.pipe(createGunzip()) : r;
      const [parts, given]: [Buffer[], number] = [[], Number(h['content-length'] ?? NaN)];
      let size = 0;
      const stop = (why: string) => { req.destroy(); fail(new Error(why)); };
      if (encoding && encoding !== 'gzip' && encoding !== 'identity') return stop('codage inconnu');
      if (given > most) return stop('réponse trop lourde');
      r.on('error', fail);
      // A connection cut half-way: never taken for a whole answer.
      r.on('aborted', () => fail(new Error('réponse coupée')));
      stream.on('error', fail);
      stream.on('data', (c: Buffer) => { if ((size += c.length) > most) stop('réponse trop lourde'); else parts.push(c); });
      stream.on('end', () => {
        if (!r.complete || (!encoding && Number.isFinite(given) && given !== size)) return fail(new Error('réponse coupée'));
        const after = h['retry-after'];
        const wait = after === undefined ? undefined : /^\d+$/.test(after) ? Number(after) : Math.max(0, (Date.parse(after) - Date.now()) / 1000);
        done({
          status: r.statusCode ?? 0, type: h['content-type'] ?? '', body: Buffer.concat(parts), etag: h.etag, modified: h['last-modified'], contentRange: h['content-range'],
          ...(wait !== undefined && Number.isFinite(wait) ? { wait } : {}), to: h.location,
        });
      });
    });
    req.end(sent.body);
  });
  return async (sent, limits) => {
    for (let url = sent.url, moves = 0; ; moves++) {
      if (url.protocol !== 'https:' || (url.port && url.port !== '443') || !limits.allowed(url)) throw new Error('adresse hors de la liste');
      const { to, ...got } = await once({ ...sent, url }, limits);
      if (got.status < 300 || got.status > 399 || got.status === 304) return got;
      // A closed service sends to a page of its own: outside the list, so a failure. Never followed with a body.
      if (!to || moves >= MOVES || sent.body !== undefined || !URL.canParse(to, url)) throw new Error('le service renvoie ailleurs');
      url = new URL(to, url);
      if (!limits.allowed(url)) throw new Error('le service renvoie ailleurs : sans doute fermé');
    }
  };
};
