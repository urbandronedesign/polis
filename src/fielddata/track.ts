/** Routes and points from GPX, KML and GeoJSON, and the place where someone was at an hour. Text only: nothing in these files is run or fetched. Pure. */

import { Refused } from '../chat/files/kinds';
import { goodPlace, metres, round7, type LonLat } from './geo';

export interface TrackPoint { at: LonLat; /** World time, ms. */ t: number | null }
export interface Route { name: string; points: TrackPoint[] }
export interface Spot { at: LonLat; name: string; text: string; t: number | null; more?: Record<string, string> }
export interface Geo { routes: Route[]; spots: Spot[] }

const MOST = 200_000;
const PLACES = 1000;
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ' };
const char = (n: number) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n < 0xe000) ? String.fromCodePoint(n) : '');
/** Tags taken out, then the few usual entities put back. What comes out is only ever shown as text. */
export const plain = (s: string, most = 2000): string => s.slice(0, most * 4).replace(/<[^>]{0,2000}>/g, ' ')
  .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{1,8}));/gi, (_, hex: string, dec: string, name: string) => (name ? ENTITY[name] ?? '' : char(hex ? parseInt(hex, 16) : +dec)))
  .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, most);

const time = (s: string | undefined): number | null => { const t = s && /^\s*\d{4}-\d\d-\d\dT/.test(s) ? Date.parse(s.trim()) : NaN; return Number.isFinite(t) ? t : null; };

function safeXml(xml: string, what: string): string {
  if (/<!(DOCTYPE|ENTITY)/i.test(xml)) throw new Refused(`Ce fichier ${what} contient des définitions qui peuvent bloquer l’ordinateur : il n’est pas lu. Exportez-le de nouveau depuis l’application d’origine.`);
  return xml.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
}
const attribute = (tag: string, name: string): string | undefined => new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
/** Blocks <name …>…</name> one after the other, without going back over the text. */
function* blocks(xml: string, name: string): Generator<{ head: string; body: string }> {
  const open = new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*)?>`, 'g');
  for (let m = open.exec(xml); m; m = open.exec(xml)) {
    if (m[0].endsWith('/>')) { yield { head: m[1] ?? '', body: '' }; continue; }
    const close = new RegExp(`</(?:\\w+:)?${name}\\s*>`, 'g');
    close.lastIndex = open.lastIndex;
    const end = close.exec(xml);
    if (!end) return;
    yield { head: m[1] ?? '', body: xml.slice(open.lastIndex, end.index) };
    open.lastIndex = close.lastIndex;
  }
}
const inner = (body: string, name: string): string => { for (const x of blocks(body, name)) return x.body; return ''; };
const twice = (s: string) => plain(plain(s, 8000));

const full = (n: number) => { if (n > MOST) throw new Refused(`Ce tracé a plus de ${MOST.toLocaleString('fr-FR')} points : exportez-en une partie.`); };

export function readGpx(text: string): Geo {
  const xml = safeXml(text, 'GPX');
  const point = (head: string, body: string): TrackPoint | null => {
    const at: LonLat = [Number(attribute(head, 'lon') ?? NaN), Number(attribute(head, 'lat') ?? NaN)];
    return goodPlace(at) ? { at: round7(at), t: time(inner(body, 'time')) } : null;
  };
  const list = (body: string, name: string) => { const out: TrackPoint[] = []; for (const x of blocks(body, name)) { const p = point(x.head, x.body); if (p) out.push(p); full(out.length); } return out; };
  const routes: Route[] = [];
  for (const t of blocks(xml, 'trk')) {
    const name = twice(inner(t.body.split(/<(?:\w+:)?trkseg/)[0], 'name'));
    // Two segments: the device lost its way in between. Nothing is said of what lies there.
    for (const s of blocks(t.body, 'trkseg')) routes.push({ name, points: list(s.body, 'trkpt') });
  }
  for (const r of blocks(xml, 'rte')) routes.push({ name: twice(inner(r.body.split(/<(?:\w+:)?rtept/)[0], 'name')), points: list(r.body, 'rtept') });
  const spots: Spot[] = [];
  for (const w of blocks(xml, 'wpt')) { const p = point(w.head, w.body); if (p) spots.push({ at: p.at, t: p.t, name: twice(inner(w.body, 'name')).slice(0, 120), text: twice(inner(w.body, 'desc') || inner(w.body, 'cmt')) }); if (spots.length >= PLACES) break; }
  return { routes: routes.filter((r) => r.points.length > 1), spots };
}

export function readKml(text: string): Geo {
  const xml = safeXml(text, 'KML');
  const coords = (s: string): LonLat[] => { const list = s.trim().split(/\s+/); full(list.length); return list.flatMap((c) => { const [x, y] = c.split(',').map(Number); return goodPlace([x, y]) ? [round7([x, y])] : []; }); };
  const out: Geo = { routes: [], spots: [] };
  for (const { body } of blocks(xml, 'Placemark')) {
    const name = twice(inner(body, 'name')).slice(0, 120);
    const t = time(inner(body, 'when'));
    for (const p of blocks(body, 'Point')) { const [at] = coords(inner(p.body, 'coordinates')); if (at && out.spots.length < PLACES) out.spots.push({ at, name, text: twice(inner(body, 'description')), t }); }
    for (const l of blocks(body, 'LineString')) { const points = coords(inner(l.body, 'coordinates')).map((at) => ({ at, t: null })); if (points.length > 1) out.routes.push({ name, points }); }
    for (const g of blocks(body, 'Track')) {
      const when = [...blocks(g.body, 'when')].map((x) => time(x.body));
      const points = [...blocks(g.body, 'coord')].flatMap((x, i) => { const [lon, lat] = x.body.trim().split(/\s+/).map(Number); return goodPlace([lon, lat]) ? [{ at: round7([lon, lat]), t: when[i] ?? null }] : []; });
      full(points.length);
      if (points.length > 1) out.routes.push({ name, points });
    }
  }
  return out;
}

/** `fix`: turns the coordinates of the file into degrees, or null for a place that cannot be. */
export function readGeoJson(json: unknown, fix: (p: [number, number]) => LonLat | null): Geo {
  const out: Geo = { routes: [], spots: [] };
  let deep = 0;
  const place = (c: unknown): LonLat | null => (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number' ? fix([c[0], c[1]]) : null);
  const walk = (g: unknown, props: Record<string, unknown>) => {
    if (typeof g !== 'object' || !g || ++deep > MOST) return;
    const { type, coordinates: c, geometry, geometries, features, properties } = g as Record<string, unknown>;
    if (type === 'FeatureCollection' && Array.isArray(features)) return features.forEach((f) => walk(f, {}));
    if (type === 'Feature') return walk(geometry, (properties ?? {}) as Record<string, unknown>);
    if (type === 'GeometryCollection' && Array.isArray(geometries)) return geometries.forEach((x) => walk(x, props));
    const more = Object.fromEntries(Object.entries(props).filter(([, v]) => ['string', 'number', 'boolean'].includes(typeof v)).slice(0, 40).map(([k, v]) => [plain(k, 60), plain(String(v), 1000)]));
    const pick = (...names: string[]) => { const k = Object.keys(more).find((x) => names.includes(x.toLowerCase())); return k ? more[k] : ''; };
    const name = pick('nom', 'name', 'titre', 'title', 'libelle').slice(0, 120);
    const times = (props.coordinateProperties as { times?: unknown[] } | undefined)?.times ?? props.coordTimes ?? props.times;
    const spot = (p: unknown) => { const at = place(p); if (at && out.spots.length < PLACES) out.spots.push({ at, name, text: pick('texte', 'text', 'description', 'desc', 'note', 'commentaire'), t: time(pick('time', 'date', 'heure', 'timestamp')), more }); };
    const line = (l: unknown) => { if (!Array.isArray(l)) return; full(l.length); const points = l.flatMap((p, i) => { const at = place(p); return at ? [{ at, t: Array.isArray(times) ? time(String(times[i])) : null }] : []; }); if (points.length > 1) out.routes.push({ name, points }); };
    if (type === 'Point') spot(c);
    else if (type === 'MultiPoint' && Array.isArray(c)) c.forEach(spot);
    else if (type === 'LineString') line(c);
    else if (type === 'MultiLineString' && Array.isArray(c)) c.forEach(line);
  };
  walk(json, {});
  return out;
}

/** A device writes a point every few seconds: beyond ten minutes, where the person was is not known. */
export const GAP = 10 * 60_000;
export interface OnTrack { at: LonLat; /** Metres. */ error: number }
/** Where the walk was at this instant. Null outside it, and in a long hole. */
export function onTrack(routes: Route[], t: number): OnTrack | null {
  let best: OnTrack | null = null;
  for (const { points } of routes) {
    const p = points.filter((x): x is { at: LonLat; t: number } => x.t !== null);
    if (p.length < 2 || t < p[0].t - 60_000 || t > p[p.length - 1].t + 60_000) continue;
    let [lo, hi] = [0, p.length - 1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].t <= t) lo = m; else hi = m; }
    const [a, b] = [p[lo], p[hi]];
    const span = b.t - a.t;
    if (span > GAP) { const near = t - a.t < 60_000 ? a : b.t - t < 60_000 ? b : null; if (!near) continue; }
    const k = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
    const at: LonLat = [a.at[0] + (b.at[0] - a.at[0]) * k, a.at[1] + (b.at[1] - a.at[1]) * k];
    // A phone in a street is right to about 10 m; between two far points the person may have gone round.
    const error = Math.round(10 + Math.min(k, 1 - k) * metres(a.at, b.at) + Math.max(0, p[0].t - t, t - p[p.length - 1].t) / 1000);
    if (!best || error < best.error) best = { at: round7(at), error };
  }
  return best;
}
export const span = (routes: Route[]): [number, number] | null => {
  const t = routes.flatMap((r) => r.points.flatMap((p) => p.t ?? [])).sort((a, b) => a - b);
  return t.length > 1 ? [t[0], t[t.length - 1]] : null;
};
/** Fewer points for the same line: what is kept in the project. `off`: metres. */
export function lighter(points: LonLat[], off = 1.5): LonLat[] {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const kx = 111320 * Math.cos((points[0][1] * Math.PI) / 180);
  const xy = points.map((p) => [p[0] * kx, p[1] * 111200]);
  const todo: [number, number][] = [[0, points.length - 1]];
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [dx, dy] = [xy[b][0] - xy[a][0], xy[b][1] - xy[a][1]];
    const l2 = dx * dx + dy * dy;
    let [far, at] = [0, -1];
    for (let i = a + 1; i < b; i++) {
      const k = l2 ? Math.min(1, Math.max(0, ((xy[i][0] - xy[a][0]) * dx + (xy[i][1] - xy[a][1]) * dy) / l2)) : 0;
      const d = Math.hypot(xy[i][0] - xy[a][0] - k * dx, xy[i][1] - xy[a][1] - k * dy);
      if (d > far) [far, at] = [d, i];
    }
    if (far > off) { keep[at] = 1; todo.push([a, at], [at, b]); }
  }
  return points.filter((_, i) => keep[i]);
}
