/**
 * Private map services the person has access to. Shared by the page and the local server: no browser code here.
 *
 *   service  a provider of the catalogue (providers.ts). The page asks it directly, with the person's key: several of them
 *            forbid any program in between.
 *   xyz/wms  a server of the person or of their school. The local server asks it, because such servers seldom answer
 *            another page, and so that its password never reaches the page.
 */

import { isPrivateAddress } from '../chat/address';

export const AUTHS = ['none', 'query', 'header', 'bearer', 'basic'] as const;
export type Auth = (typeof AUTHS)[number];
export interface Service { kind: 'service'; key: string }
export interface Own {
  kind: 'xyz' | 'wms';
  name: string;
  /** xyz: an address with {z} {x} {y}. wms: the address of the service. */
  url: string;
  layers: string;
  version: '1.3.0' | '1.1.1';
  /** What must be shown with the map. */
  credit: string;
  auth: Auth;
  /** Name of the parameter or header that carries the key; the user's name for `basic`. */
  field: string;
  secret: string;
}
export type Entry = Service | Own;
/** What the page is told: never the secret. */
export type Shown = { id: string; hasKey: boolean } & ({ kind: 'service' } | Omit<Own, 'secret'>);
export interface ConnectorsState { list: Shown[]; encrypted: boolean }

export class Refusal extends Error {}

/** A parameter that holds a key, in an address. */
const KEYED = /(?:^|[?&])[^=&?]*(?:key|token|secret|passw|signature|credential|auth)[^=&]*=[^&]/i;
/** A name of header the person may choose. None that changes how the request itself is read. */
const HEADER = /^(?!(?:host|connection|content-.*|transfer-encoding|cookie|te|trailer|upgrade|expect|keep-alive|proxy-.*)$)[a-z][a-z\d-]{0,60}$/i;
const OWS = /^(?:service|request|version|layers|styles|crs|srs|bbox|width|height|format|transparent)$/i;

const line = (v: unknown, most: number): string => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, most) : '');

/** Checked by the server before it keeps it. `before`: what it replaces. */
export function checkService(given: Record<string, unknown>, check: (key: string) => string | null): Service {
  const key = typeof given.key === 'string' ? given.key.trim() : '';
  if (!/^[\w.~-]{8,600}$/.test(key)) throw new Refusal('Cette clé contient des espaces ou des caractères inattendus : copiez-la de nouveau.');
  const wrong = check(key);
  if (wrong) throw new Refusal(wrong);
  return { kind: 'service', key };
}

export function checkOwn(given: Record<string, unknown>, before?: Own): Own {
  const kind = given.kind === 'wms' ? 'wms' : 'xyz';
  const url = checkAddress(kind, typeof given.url === 'string' ? given.url.trim() : '');
  const auth = AUTHS.find((a) => a === given.auth) ?? 'none';
  const field = auth === 'none' || auth === 'bearer' ? '' : line(given.field, 100);
  if (auth === 'query' && !/^[\w.-]{1,60}$/.test(field)) throw new Refusal('Donnez le nom du paramètre de la clé, par exemple « apikey ».');
  if (auth === 'query' && (/^[xyz]$/i.test(field) || OWS.test(field))) throw new Refusal('Ce nom de paramètre sert déjà à demander la carte.');
  if (auth === 'header' && !HEADER.test(field)) throw new Refusal('Ce nom d’en-tête ne peut pas servir. Exemple : X-Api-Key.');
  if (auth === 'basic' && (!field || field.includes(':'))) throw new Refusal('Donnez le nom d’utilisateur, sans « : ».');
  let secret = typeof given.secret === 'string' ? given.secret : '';
  if (secret && (auth === 'basic' ? !/^[^\p{Cc}]{1,500}$/u.test(secret) : !/^[\x21-\x7e]{1,2000}$/.test(secret))) throw new Refusal('Cette clé contient des caractères inattendus : copiez-la de nouveau.');
  // A secret is for one server only: never sent to another without being given again.
  if (!secret && before && before.auth === auth && before.field === field && origin(before.url) === origin(url)) secret = before.secret;
  if (auth === 'none') secret = '';
  else if (!secret) throw new Refusal(auth === 'basic' ? 'Donnez le mot de passe.' : 'Donnez la clé.');
  const layers = line(given.layers, 500);
  return { kind, name: line(given.name, 80) || new URL(sample(url)).hostname, url, layers, version: given.version === '1.1.1' ? '1.1.1' : '1.3.0', credit: line(given.credit, 200), auth, field, secret };
}

const sample = (url: string) => url.replace(/\{[xyz]\}/g, '1');
const origin = (url: string) => new URL(sample(url)).origin;

function checkAddress(kind: Own['kind'], url: string): string {
  const bare = sample(url);
  if (!url || url.length > 2000 || !URL.canParse(bare)) throw new Refusal('Adresse non valide. Elle commence par https://');
  const u = new URL(bare);
  if (!/^https?:$/.test(u.protocol)) throw new Refusal('L’adresse doit commencer par https://');
  if (u.username || u.password) throw new Refusal('Retirez le nom et le mot de passe de l’adresse : ils ont leur propre champ.');
  if (u.hash) throw new Refusal('Retirez de l’adresse ce qui suit le signe #.');
  if (KEYED.test(u.search)) throw new Refusal('Cette adresse contient une clé. Retirez-la de l’adresse et donnez-la dans son champ : elle y sera chiffrée.');
  if (u.protocol === 'http:' && !isPrivateAddress(u.origin)) throw new Refusal('Sur internet, l’adresse doit commencer par https:// : sinon votre clé serait lisible en route.');
  // Written in full, with ordinary slashes: otherwise the server could change from one image to the next.
  if (!/^https?:\/\/[^/\\{}]+\//i.test(url) && /[\\{}]/.test(url)) throw new Refusal('Le nom du serveur doit être écrit en entier, sans {s} ni autre repère.');
  if (kind === 'xyz') {
    if (!['{z}', '{x}', '{y}'].every((p) => url.includes(p))) throw new Refusal('L’adresse doit contenir {z}, {x} et {y}.');
    if (/\{(?![xyz]\})/.test(url)) throw new Refusal('Seuls les repères {z}, {x} et {y} sont compris.');
    return url;
  }
  if (/[{}]/.test(url)) throw new Refusal('L’adresse d’un service WMS ne contient pas de repère entre accolades.');
  for (const k of [...u.searchParams.keys()]) if (OWS.test(k)) u.searchParams.delete(k);
  return u.href;
}

const HALF = 20037508.342789244;
/** The square of a tile in EPSG:3857: west, south, east, north. */
export function square(z: number, x: number, y: number): [number, number, number, number] {
  const side = (2 * HALF) / 2 ** z;
  return [-HALF + x * side, HALF - (y + 1) * side, -HALF + (x + 1) * side, HALF - y * side];
}

/** The address of one tile, without the secret. */
export function tileAddress(o: Own, z: number, x: number, y: number): URL {
  if (o.kind === 'xyz') return new URL(o.url.replaceAll('{z}', String(z)).replaceAll('{x}', String(x)).replaceAll('{y}', String(y)));
  const u = new URL(o.url);
  const crs = o.version === '1.3.0' ? 'CRS' : 'SRS';
  for (const [k, v] of Object.entries({ SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: o.version, LAYERS: o.layers, STYLES: '', [crs]: 'EPSG:3857', BBOX: square(z, x, y).join(','), WIDTH: '512', HEIGHT: '512', FORMAT: 'image/png', TRANSPARENT: 'TRUE' })) u.searchParams.set(k, v);
  return u;
}

/** The secret goes in at the last moment, into a request that is never written anywhere. */
export function signed(o: Own, u: URL): { url: URL; headers: Record<string, string> } {
  const url = new URL(u);
  if (o.auth === 'query') url.searchParams.set(o.field, o.secret);
  return { url, headers: o.auth === 'header' ? { [o.field]: o.secret } : o.auth === 'bearer' ? { Authorization: `Bearer ${o.secret}` } : o.auth === 'basic' ? { Authorization: `Basic ${toBase64(`${o.field}:${o.secret}`)}` } : {} };
}
const toBase64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
