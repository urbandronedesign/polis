/**
 * Fetches a règlement (PDF, HTML or text) from a public web site for the page,
 * which cannot do it itself (no CORS headers there). Never reaches this computer
 * or the local network: the address is checked at connection time, on every redirect.
 */

import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

export class Refused extends Error {}

const v4 = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) v4.addSubnet(net, bits, 'ipv4');
const v6 = new BlockList();
v6.addSubnet('2000::', 3, 'ipv6'); // the only public range…
const v6Tunnels = new BlockList();
for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]] as const) v6Tunnels.addSubnet(net, bits, 'ipv6'); // …minus what can wrap a private IPv4

export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !v4.check(ip, 'ipv4');
  if (kind === 6) return v6.check(ip, 'ipv6') && !v6Tunnels.check(ip, 'ipv6');
  return false;
}

export interface Limits {
  maxBytes: number;
  timeoutMs: number;
  /** Replaced in tests only. */
  allowed: (ip: string) => boolean;
  ports: string[];
}
const LIMITS: Limits = { maxBytes: 150e6, timeoutMs: 120_000, allowed: isPublicAddress, ports: [''] };
const PRIVATE = 'adresse locale ou privée, refusée';

function checkUrl(raw: string, base: string | undefined, limits: Limits): URL {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    throw new Refused('adresse non valide');
  }
  if (!/^https?:$/.test(url.protocol)) throw new Refused('seules les adresses http et https sont acceptées');
  if (url.username || url.password) throw new Refused('adresse avec identifiant, refusée');
  if (!limits.ports.includes(url.port)) throw new Refused('port non standard, refusé');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !limits.allowed(host)) throw new Refused(PRIVATE); // no DNS lookup happens for these
  return url;
}

function request(url: URL, signal: AbortSignal, limits: Limits): Promise<http.IncomingMessage> {
  // The addresses checked here are the ones used to connect.
  const lookup: LookupFunction = (host, options, done) => {
    dns.lookup(host, { ...options, all: true }, (err, found) => {
      if (err) return done(err, '', 0);
      const bad = !found.length || found.some((a) => !limits.allowed(a.address));
      if (bad) return done(new Refused(PRIVATE), '', 0);
      if (options.all) (done as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, found);
      else done(null, found[0].address, found[0].family);
    });
  };
  return new Promise((resolve, reject) => {
    (url.protocol === 'https:' ? https : http)
      .get(url, { lookup, signal, agent: false, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'identity', Accept: 'application/pdf,text/html,text/plain' } }, resolve)
      .on('error', reject);
  });
}

async function bodyOf(res: http.IncomingMessage, max: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of res) {
    size += (c as Buffer).length;
    if (size > max) throw new Refused('document trop volumineux');
    chunks.push(c as Buffer);
  }
  const raw = Buffer.concat(chunks);
  const opts = { maxOutputLength: max };
  switch (res.headers['content-encoding']) {
    case 'gzip': return gunzipSync(raw, opts);
    case 'deflate': return inflateSync(raw, opts);
    case 'br': return brotliDecompressSync(raw, opts);
    default: return raw;
  }
}

export async function fetchDocument(target: string, options: Partial<Limits> = {}): Promise<{ type: string; body: Buffer }> {
  const limits = { ...LIMITS, ...options };
  const signal = AbortSignal.timeout(limits.timeoutMs);
  let url = checkUrl(target, undefined, limits);
  for (let hop = 0; hop <= 5; hop++) {
    const res = await request(url, signal, limits);
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && res.headers.location) {
      res.destroy();
      url = checkUrl(res.headers.location, url.href, limits);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      throw new Error(`le site a répondu ${status}`);
    }
    const body = await bodyOf(res, limits.maxBytes);
    if (body.subarray(0, 1024).includes('%PDF-')) return { type: 'application/pdf', body };
    const type = (res.headers['content-type'] ?? '').toLowerCase();
    if (!/^(?:text\/html|text\/plain|application\/xhtml\+xml)\b/.test(type)) throw new Refused('ce lien ne mène ni à un PDF, ni à une page, ni à un texte');
    return { type, body };
  }
  throw new Refused('trop de redirections');
}
