/** Requests of the transport maps. Every doubt is an error: a hole in an answer would read as "no stop here". */

import type { Frame } from '../../../volume/frame';
import { firstAnswer } from '../../../data/hedge';
import type { Box } from '../../geo';

const kept = new Map<string, Promise<unknown>>();
/** Shared by the maps while Polis runs; a failure is never kept. */
export function once<T>(key: string, get: () => Promise<T>): Promise<T> {
  let p = kept.get(key) as Promise<T> | undefined;
  if (!p) {
    p = get();
    kept.set(key, p);
    p.catch(() => kept.delete(key));
  }
  return p;
}

export async function json(who: string, url: string, init: RequestInit = {}): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000), ...init });
  if (!res.ok) throw new Error(`${who} : réponse HTTP ${res.status}`);
  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${who} : réponse illisible ou coupée`);
  }
}

/** South, west, north, east. */
export function bounds(frame: Frame, b: Box): [number, number, number, number] {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  return [+s.toFixed(6), +w.toFixed(6), +n.toFixed(6), +e.toFixed(6)];
}

const IDFM = 'https://data.iledefrance-mobilites.fr/api/explore/v2.1/catalog/datasets';
export type Row = Record<string, unknown>;

/** Every record that matches. The export has no size limit, unlike the paged list. */
export async function idfmAll(dataset: string, where: string, select: string): Promise<Row[]> {
  const got = await json('Île-de-France Mobilités', `${IDFM}/${dataset}/exports/json?${new URLSearchParams({ where, select })}`);
  if (!Array.isArray(got)) throw new Error('Île-de-France Mobilités : réponse inattendue');
  return got as Row[];
}

export async function idfmGroups(dataset: string, where: string, select: string, group: string): Promise<Row[]> {
  const got = (await json('Île-de-France Mobilités', `${IDFM}/${dataset}/records?${new URLSearchParams({ where, select, group_by: group, limit: '20000' })}`)) as { total_count?: number; results?: Row[] };
  if (!Array.isArray(got.results) || got.results.length !== got.total_count) throw new Error('Île-de-France Mobilités : réponse incomplète');
  return got.results;
}

export async function idfmAbout(dataset: string): Promise<string> {
  const got = (await json('Île-de-France Mobilités', `${IDFM}/${dataset}`)) as { metas?: { default?: { description?: string } } };
  return got.metas?.default?.description ?? '';
}

/** For `in ('…')`: identifiers only. */
export const quoted = (ids: Iterable<string>): string => [...new Set(ids)].filter((i) => /^[\w:.-]+$/.test(i)).map((i) => `'${i}'`).join(',');
export const chunks = <T>(all: T[], n: number): T[][] => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, (i + 1) * n));

export interface OsmTags { [k: string]: string }
export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: OsmTags;
  geometry?: ({ lat: number; lon: number } | null)[];
}
export interface OsmAnswer { elements: OsmElement[]; day: string }

/** Overpass says 200 even when it gave up half-way: the reason is then in `remark`. */
export function osmAnswer(j: unknown): OsmAnswer {
  const a = j as { elements?: OsmElement[]; remark?: string; osm3s?: { timestamp_osm_base?: string } } | null;
  const day = a?.osm3s?.timestamp_osm_base?.slice(0, 10);
  if (!Array.isArray(a?.elements) || !day) throw new Error('OpenStreetMap : réponse inattendue');
  if (a.remark) throw new Error('OpenStreetMap : réponse incomplète');
  return { elements: a.elements, day: day.split('-').reverse().join('/') };
}

export async function overpass(query: string): Promise<OsmAnswer> {
  // Same two servers as src/data/transport.ts, through the local server.
  return firstAnswer(['/api/overpass', '/api/overpass-fallback'].map((base) => async (signal) =>
    osmAnswer(await json('OpenStreetMap', `${base}/api/interpreter`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: query, signal }))));
}

const IDF = new Set(['75', '77', '78', '91', '92', '93', '94', '95']);
/** Whether the whole box is in Île-de-France: its operator's data stops at the border. */
export async function inIdf(frame: Frame, b: Box): Promise<boolean> {
  const [s, w, n, e] = bounds(frame, b);
  const [x, y] = [(w + e) / 2, (s + n) / 2];
  const at = [[x, y], [w, s], [e, s], [e, n], [w, n], [x, s], [e, y], [x, n], [w, y]];
  const all = await Promise.all(at.map(([lon, lat]) => json('Découpage administratif', `https://geo.api.gouv.fr/communes?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&fields=codeDepartement`)));
  return all.every((c) => {
    if (!Array.isArray(c)) throw new Error('Découpage administratif : réponse inattendue');
    return IDF.has((c[0] as { codeDepartement?: string } | undefined)?.codeDepartement ?? '');
  });
}
