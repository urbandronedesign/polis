/**
 * INSEE's 200 m squares (Filosofi 2015), served by IGN. What the figures mean was read in INSEE's
 * own documentation (insee.fr/fr/statistiques/4176290):
 * - people are those of tax households: care homes, hostels and homeless people are not counted;
 * - the number of residents is real in every square. Every other figure of a square with fewer than
 *   11 households is an estimate, spread from a group of squares, and flagged;
 * - the file holds inhabited squares only, so an absent square means no tax household there.
 * In Paris and Nantes Métropole the squares are those of 2021, cut out of INSEE's own file (scripts/city-extracts.mjs), with the
 * same reservations. Elsewhere IGN's service still gives 2015: the year is said each time, the two are never mixed in one map.
 */

import type { Geometry } from '../../../data/apicarto';
import { polygons, signedArea, type Frame, type Pt } from '../../../volume/frame';
import { fetchContext, type ContextData } from '../../data';
import { areaIn, type Box, type Poly } from '../../geo';
import { beyond, extract, prepared, type Squares } from '../../extracts';
import { fromLaea } from '../../extracts/laea';
import type { ThemeRequest } from '../../theme';

const LAYER = 'INSEE.FILOSOFI.INDICATORS:carreaux_200m';
const FIELDS = [
  'ind', 'men', 'ind_0_3', 'ind_4_5', 'ind_6_10', 'ind_11_17', 'ind_65_79', 'ind_80p', 'men_1ind', 'men_5ind', 'men_prop',
  'log_av45', 'log_45_70', 'log_70_90', 'log_ap90', 'ind_snv',
] as const;
export type Field = (typeof FIELDS)[number];

/** The European grid keeps areas: every square is 4 hectares. */
export const HECTARES = 4;
/** The service's own limit for one answer; the largest sheet shows about 1,400 squares. */
const MOST = 5000;

export interface Square extends Record<Field, number | null> {
  poly: Poly;
  /** All figures but `ind` are INSEE estimates. */
  estimated: boolean;
}
export type Edition = 2015 | 2021;
export interface PopData { squares: Square[]; base: ContextData; /** Default: 2015. */ year?: Edition }

/** Mainland France with Corsica, Martinique, La Réunion: INSEE publishes no square elsewhere. */
const COVERED = [[-5.5, 41, 9.8, 51.3], [-61.3, 14.3, -60.7, 15], [55.1, -21.5, 55.9, -20.8]];
export const covered = (lon: number, lat: number): boolean => COVERED.some(([w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n);

/** Throws on anything but a full, well-formed answer. */
export function parseSquares(json: unknown, frame: Frame): Square[] {
  const j = json as { features?: { geometry: Geometry | null; properties: Record<string, unknown> }[]; numberMatched?: number } | null;
  if (!Array.isArray(j?.features) || typeof j.numberMatched !== 'number') throw new Error('réponse inattendue de l’IGN');
  if (j.features.length !== j.numberMatched) throw new Error('réponse incomplète de l’IGN');
  return j.features.map(({ geometry, properties: p }) => {
    const poly = geometry ? polygons(geometry, frame)[0] : undefined;
    const flag = p?.i_car_est;
    if (!poly || (flag !== 0 && flag !== 1)) throw new Error('carré INSEE illisible');
    const values = Object.fromEntries(FIELDS.map((f) => {
      const v = p[f];
      if (v !== null && !(typeof v === 'number' && Number.isFinite(v) && v >= 0)) throw new Error(`carré INSEE illisible (${f})`);
      return [f, v];
    })) as Record<Field, number | null>;
    return { ...values, poly, estimated: flag === 1 };
  });
}

/** Squares of the extract that meet the view. Lines: [east, north, estimated, ...FIELDS], in steps of 200 m. */
export function squares2021(e: Squares, frame: Frame, view: Box): Square[] {
  if (e.fields.slice(3).join() !== FIELDS.join()) throw new Error('extrait de population illisible');
  return e.squares.flatMap(([x, y, estimated, ...v]) => {
    const corner = (i: number, j: number) => frame.toLocal(fromLaea((x + i) * 200, (y + j) * 200));
    const [cx, cy] = corner(0.5, 0.5);
    if (cx < view.x0 - 200 || cx > view.x1 + 200 || cy < view.y0 - 200 || cy > view.y1 + 200) return [];
    const ring = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    return [{ ...Object.fromEntries(FIELDS.map((f, i) => [f, v[i]])) as Record<Field, number>, poly: { ring, holes: [] }, estimated: estimated === 1 }];
  });
}
/** 2021 when the whole view lies in the extract: a square that is not in it would read as "nobody lives here". */
async function choose(r: ThemeRequest): Promise<{ squares: Square[]; year: Edition }> {
  if (prepared(r.codeInsee)) {
    const [limits, e] = await Promise.all([extract('limites'), extract('population')]);
    if (!beyond(limits, r.frame, r.view, limits.margin - 200).length) return { squares: squares2021(e, r.frame, r.view), year: 2021 };
  }
  return { squares: await fetchSquares(r.frame, r.view), year: 2015 };
}

async function fetchSquares(frame: Frame, view: Box): Promise<Square[]> {
  const [w, s] = frame.toLonLat([view.x0, view.y0]);
  const [e, n] = frame.toLonLat([view.x1, view.y1]);
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: LAYER, OUTPUTFORMAT: 'application/json',
    SRSNAME: 'EPSG:4326', COUNT: String(MOST), PROPERTYNAME: ['i_car_est', ...FIELDS, 'geom'].join(','),
    BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326`,
  });
  const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`l’IGN répond HTTP ${res.status}`);
  return parseSquares(await res.json().catch(() => null), frame);
}

/** The population maps share one answer. A failed one is forgotten. */
let last: { key: string; got: ReturnType<typeof choose> } | null = null;

export async function loadPopulation(r: ThemeRequest): Promise<PopData> {
  const { frame, view, lon, lat, codeInsee } = r;
  if (!covered(lon, lat)) throw new Error('l’INSEE ne publie pas ces carrés pour ce territoire');
  const key = JSON.stringify([lon, lat, view, codeInsee]);
  if (last?.key !== key) last = { key, got: choose(r) };
  const mine = last;
  try {
    // Buildings and water are already in memory: the sheet asked for them first.
    const [got, base] = await Promise.all([mine.got, fetchContext(frame, view, 0)]);
    return { ...got, base };
  } catch (e) {
    if (last === mine) last = null;
    throw e;
  }
}

const inside = (r: Pt[], [x, y]: Pt): boolean => r.reduce((odd, [ax, ay], i) => {
  const [bx, by] = r[(i + 1) % r.length];
  return ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax) ? !odd : odd;
}, false);
export const squareAt = (all: Square[], p: Pt): Square | undefined => all.find((s) => inside(s.poly.ring, p));

/** Part of a square that the sheet shows, from 0 to 1. */
export const shown = (s: Square, view: Box): number => Math.min(1, areaIn(s.poly, view) / Math.abs(signedArea(s.poly.ring)));

export const sum = (s: Square, fields: Field[]): number | null =>
  fields.reduce<number | null>((a, f) => (a === null || s[f] === null ? null : a + s[f]!), 0);

/** Total of `top` over total of `under` on the sheet, cut squares counted for the part shown. Null when nothing is known. */
export function ratio(all: Square[], view: Box, top: Field[], under: Field): number | null {
  let [a, b] = [0, 0];
  for (const s of all) {
    const [t, u] = [sum(s, top), s[under]];
    if (t === null || u === null) continue;
    const part = shown(s, view);
    a += t * part;
    b += u * part;
  }
  return b > 0 ? a / b : null;
}

export const residents = (all: Square[], view: Box): number => all.reduce((a, s) => a + (s.ind ?? 0) * shown(s, view), 0);
