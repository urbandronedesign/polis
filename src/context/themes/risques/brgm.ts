/**
 * Géorisques layers served by BRGM (mapsref.brgm.fr): open, no key, readable from a browser.
 * It stayed up on days when georisques.gouv.fr was closed. Its traps, all met in December 2026:
 * - on closing days a web page comes back with HTTP 200;
 * - "no object" is an empty body, which a cut connection also gives: asked again in XML;
 * - flood layers turn blank, without a word, outside a range of scales: see `RES`;
 * - some layers exist as pictures only. Asked in SVG, they come back as exact outlines.
 */

import type { Geometry } from '../../../data/apicarto';
import { polygons, type Frame, type Pt } from '../../../volume/frame';
import type { Box, Poly } from '../../geo';
import { boxOf, middle, nest, visible } from './shapes';

const HOST = 'https://mapsref.brgm.fr/wxs/georisques';
const MOST = 20_000;

/** Text of an answer, or an error: a web page is never data, whatever its status. */
export async function ask(url: string, who = 'Géorisques (BRGM)'): Promise<string> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${who} répond HTTP ${res.status}`);
  const text = await res.text();
  if (/^\s*<(!doctype html|html)/i.test(text)) throw new Error(`${who} répond par une page web : service sans doute fermé`);
  return text;
}

export interface Raw { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> }

export function readFeatures(text: string, who = 'Géorisques (BRGM)'): Raw[] {
  let json: { type?: string; features?: Raw[] } | null = null;
  try { json = JSON.parse(text); } catch { /* said below */ }
  if (json?.type !== 'FeatureCollection' || !Array.isArray(json.features)) throw new Error(`réponse inattendue de ${who}`);
  if (json.features.some((f) => !f.geometry)) throw new Error(`objet sans contour dans la réponse de ${who}`);
  return json.features;
}

/** Every object of a layer meeting the box. */
export async function features(service: 'risques' | 'georisques_dl', layer: string, frame: Frame, b: Box): Promise<Raw[]> {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  const url = `${HOST}/${service}?${new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', SRSNAME: 'EPSG:4326', TYPENAMES: `ms:${layer}`,
    BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326`,
  })}`;
  const text = await ask(`${url}&COUNT=${MOST}&OUTPUTFORMAT=${encodeURIComponent('application/json; subtype=geojson; charset=utf-8')}`);
  if (text.trim()) {
    const all = readFeatures(text);
    if (all.length >= MOST) throw new Error('trop d’objets : choisissez une feuille plus petite');
    return all;
  }
  const xml = await ask(`${url}&COUNT=1`);
  if (!/<wfs:FeatureCollection[^>]*\snumberReturned="0"/.test(xml) || !xml.trimEnd().endsWith('</wfs:FeatureCollection>')) throw new Error('réponse vide de Géorisques (BRGM), non confirmée');
  return [];
}

export const shapesOf = (f: Raw, frame: Frame): Poly[] => polygons(f.geometry as Geometry, frame);

// ---- Layers that exist as pictures only ----

const R = 6378137;
const RAD = Math.PI / 180;
const mercator = ([lon, lat]: [number, number]): Pt => [lon * RAD * R, Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) * R];
const lonLat = ([x, y]: Pt): [number, number] => [x / R / RAD, (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / RAD];

export interface Drawn { color: string; polys: Poly[] }
interface Grid { x0: number; y1: number; w: number; h: number; m: number }

function grid(frame: Frame, b: Box): Grid {
  const [x0, y0] = mercator(frame.toLonLat([b.x0, b.y0]));
  const [x1, y1] = mercator(frame.toLonLat([b.x1, b.y1]));
  const m = Math.max(0.5, (x1 - x0) / 4000, (y1 - y0) / 4000); // the service refuses more than 4096 px
  return { x0, y1, w: Math.ceil((x1 - x0) / m), h: Math.ceil((y1 - y0) / m), m };
}
const mapUrl = (layers: string, g: Grid): string => `${HOST}/risques?${new URLSearchParams({
  SERVICE: 'WMS', VERSION: '1.3.0', CRS: 'EPSG:3857', STYLES: '', LAYERS: layers, FORMAT: 'image/svg+xml', TRANSPARENT: 'TRUE',
  WIDTH: String(g.w), HEIGHT: String(g.h), BBOX: [g.x0, g.y1 - g.h * g.m, g.x0 + g.w * g.m, g.y1].join(','),
  // Declares a fine print, so that the service believes the scale is 1:60 000, where every flood layer is drawn.
  MAP_RESOLUTION: String(Math.round((0.0254 * 60_000) / g.m)),
})}`;

/** Outlines of an SVG map. `kind`: filled areas, or lines closed on themselves (perimeters). */
export function readDrawing(svg: string, w: number, h: number, kind: 'fill' | 'stroke', toLocal: (px: Pt) => Pt): Drawn[] {
  if (!/^\s*(<\?xml[^>]*>\s*)?<svg\s/.test(svg) || !svg.includes(`viewBox="0 0 ${w} ${h}"`) || !svg.trimEnd().endsWith('</svg>')) {
    throw new Error('réponse inattendue de Géorisques (BRGM)');
  }
  const out: Drawn[] = [];
  for (const [, style, d] of svg.matchAll(/<path style="([^"]*)" d="([^"]*)"/g)) {
    const color = new RegExp(`(?:^|[\\s;])${kind}:rgb\\(([^)]*)\\)`).exec(style)?.[1];
    if (!color) continue;
    if (/[^MLZ\d\s.eE+-]/.test(d)) throw new Error('tracé inconnu dans la réponse de Géorisques (BRGM)');
    const rings = d.split('M').slice(1).map((part) => {
      const v = part.replace(/[LZ]/g, ' ').trim().split(/\s+/).map(Number);
      const r: Pt[] = [];
      for (let i = 0; i + 1 < v.length; i += 2) r.push(toLocal([v[i], v[i + 1]]));
      return r;
    });
    const polys = nest(rings);
    if (polys.length) out.push({ color: color.split(',').map((c) => Math.round(parseFloat(c) * 2.55)).join(','), polys });
  }
  return out;
}

/** What the service draws in the box, as outlines with their colour. */
export async function drawing(layers: string, frame: Frame, b: Box, kind: 'fill' | 'stroke' = 'fill'): Promise<Drawn[]> {
  const g = grid(frame, b);
  const svg = await ask(`${mapUrl(layers, g)}&REQUEST=GetMap`);
  return readDrawing(svg, g.w, g.h, kind, ([x, y]) => frame.toLocal(lonLat([g.x0 + x * g.m, g.y1 - y * g.m]))).filter((x) => visible(x.polys, b));
}

const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" };
/** Plain text of an XML value. Some departments sent their accents encoded twice. */
export function plain(s: string): string {
  const t = s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e: string) => ENTITY[e]);
  let out = t;
  if (/[ÃÂ][\u0080-\u00bf]/.test(t) && [...t].every((c) => c.charCodeAt(0) < 256)) {
    try { out = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(t, (c) => c.charCodeAt(0))); } catch { /* keep as sent */ }
  }
  return out.replace(/'/g, '’').replace(/\s+/g, ' ').trim();
}

/** `box`: west, south, east, north in degrees. */
export interface Fact { box: [number, number, number, number] | null; v: Record<string, string> }

export function readFacts(xml: string): Fact[] {
  if (!/<msGMLOutput[\s>]/.test(xml) || !xml.trimEnd().endsWith('</msGMLOutput>')) throw new Error('réponse inattendue de Géorisques (BRGM)');
  return [...xml.matchAll(/<(\w+)_feature>([\s\S]*?)<\/\1_feature>/g)].map(([, , body]) => {
    const c = /<gml:coordinates>([^<]*)</.exec(body)?.[1].trim().split(/[\s,]+/).map(Number);
    const known = c?.length === 4 && c.every(Number.isFinite) ? (c as [number, number, number, number]) : null;
    // The service gives boxes in the projection of the map asked for.
    const metric = /<gml:Box srsName="EPSG:3857"/.test(body);
    return {
      box: known && metric ? [...lonLat([known[0], known[1]]), ...lonLat([known[2], known[3]])] : known,
      v: Object.fromEntries([...body.matchAll(/<(\w+)>([^<]*)<\/\1>/g)].map(([, k, x]) => [k, plain(x)])),
    };
  });
}

const FACTS = 2000;
/** Attributes of the objects drawn: all those in the box, or those under one point. */
export async function facts(layer: string, frame: Frame, b: Box, at?: Pt): Promise<Fact[]> {
  const g = grid(frame, b);
  let [i, j] = [Math.floor(g.w / 2), Math.floor(g.h / 2)];
  if (at) {
    const [x, y] = mercator(frame.toLonLat(at));
    [i, j] = [Math.floor((x - g.x0) / g.m), Math.floor((g.y1 - y) / g.m)];
  }
  const all = readFacts(await ask(`${mapUrl(layer, g)}&REQUEST=GetFeatureInfo&QUERY_LAYERS=${layer}&INFO_FORMAT=application/vnd.ogc.gml&FEATURE_COUNT=${FACTS}&I=${i}&J=${j}&RADIUS=${at ? 0.5 : 'bbox'}`));
  if (all.length >= FACTS) throw new Error('trop de zones : choisissez une feuille plus petite');
  return all;
}

// ---- Zones of the risk prevention plans (PPR) ----

export interface Zone {
  /** National file number of the plan. */
  id: string;
  plan: string;
  state: string;
  date: string;
  /** Official name; empty when the base gives none or when it could not be tied to the outline. */
  name: string;
  code: string;
  /** Kind of rule in the national base ("Prescriptions", "Interdiction"…). */
  type: string;
  url: string;
  polys: Poly[];
}

/** Colours in which the service draws each kind of rule. */
const TYPES: Record<string, string> = { '0,0,255': 'Prescriptions', '255,96,96': 'Interdiction', '224,0,0': 'Interdiction stricte' };
export const typeOf = (color: string): string => TYPES[color] ?? '';

export const zoneOf = (d: Drawn, f?: Fact): Zone => ({
  id: f?.v.id_gaspar ?? '', plan: f?.v.nom_ppr ?? '', state: f?.v.etat ?? '',
  date: f?.v.date_approbation || f?.v.date_application_anticipee || '', name: f?.v.libelle_zone ?? '', code: f?.v.code_zone_reglement ?? '',
  type: f?.v.libelle_reglement_standardise || typeOf(d.color), url: f?.v.url_reglement_zone ?? '', polys: d.polys,
});

/** Which attributes may belong to an outline: same kind of rule, and the outline within the object's own box. */
export function candidates(d: Drawn, all: Fact[], frame: Frame, b: Box): Fact[] {
  const o = boxOf(d.polys);
  const t = typeOf(d.color);
  const [x0, y0, x1, y1] = [Math.max(o.x0, b.x0), Math.max(o.y0, b.y0), Math.min(o.x1, b.x1), Math.min(o.y1, b.y1)];
  return all.filter(({ box, v }) => {
    if (t && v.libelle_reglement_standardise !== t) return false;
    if (!box) return true;
    const [p, q] = [frame.toLocal([box[0], box[1]]), frame.toLocal([box[2], box[3]])];
    return x0 >= p[0] - 2 && y0 >= p[1] - 2 && x1 <= q[0] + 2 && y1 <= q[1] + 2;
  });
}
const same = (a: Fact, b: Fact): boolean => ['id_gaspar', 'libelle_zone', 'code_zone_reglement'].every((k) => a.v[k] === b.v[k]);

const QUESTIONS = 40;
export async function zones(layer: string, frame: Frame, b: Box): Promise<Zone[]> {
  const drawn = await drawing(layer, frame, b);
  if (!drawn.length) return [];
  const all = await facts(layer, frame, b);
  const out: Zone[] = [];
  let asked = 0;
  // Names come apart from the outlines. When several could fit, the service is asked what stands at a point of the outline.
  for (const [n, d] of drawn.entries()) {
    let fit = candidates(d, all, frame, b);
    if (!(fit.length && fit.every((f) => same(f, fit[0]))) && asked < QUESTIONS) {
      const at = middle(d.polys, b);
      if (at) {
        asked++;
        const under = await facts(layer, frame, b, at.at);
        const both = fit.filter((f) => under.some((u) => same(u, f)));
        fit = both.length ? both : under;
      }
    }
    // Two plans one over the other. Both answers list the same objects in the same order (checked on six towns).
    if (all.length === drawn.length && fit.some((f) => same(f, all[n]))) fit = [all[n]];
    out.push(zoneOf(d, fit.length && fit.every((f) => same(f, fit[0])) ? fit[0] : undefined));
  }
  return out;
}
