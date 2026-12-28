/**
 * Extracts prepared for Paris and the 24 towns of Nantes Métropole by scripts/city-extracts.mjs: sale prices of flats, types of
 * urban form, INSEE squares of 2021. Each file is fetched when a map asks for it, never before. Beyond the two territories
 * they know nothing: `beyond` and `beyondShapes` give that ground, to be drawn as missing.
 */

import { differenceD, FillRule, inflatePathsD, JoinType, EndType } from 'clipper2-ts';
import { cityOf } from '../../data/cities';
import { merged, toPolys } from '../../map-layers/geometry';
import { signedArea, type Frame, type Pt } from '../../volume/frame';
import type { Box, Poly } from '../geo';
import formes from './formes.json?url';
import limites from './limites.json?url';
import population from './population-2021.json?url';
import prix from './prix.json?url';

/** Corners in 1e-5 degree, each as the step from the last. */
export type Packed = number[];
export interface Limits { margin: number; paris: Packed[][]; nantes: Packed[][] }
/** Section, median (€/m²) or null, sales (-1: from 1 to 10, 0: none), shapes. */
export type Section = [string, number | null, number, Packed[][]];
export interface Prices { from: string; to: string; sales: number; sections: Section[] }
/** Class, mean height (m), built, sealed and planted ground (%), trees in the planted part (%), outer ring then its holes. */
export type Form = [string, number, number, number, number, number, Packed[]];
export interface Forms { items: Form[] }
export interface Squares { fields: string[]; squares: number[][] }

const FILES = { formes, limites, population, prix };
interface Kinds { formes: Forms; limites: Limits; population: Squares; prix: Prices }
const kept = new Map<string, Promise<unknown>>();
/** One reading for all the maps. A failed one is forgotten. */
export function extract<K extends keyof Kinds>(name: K): Promise<Kinds[K]> {
  const known = kept.get(name);
  if (known) return known as Promise<Kinds[K]>;
  const got = (async () => {
    const res = await fetch(FILES[name], { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`fichier de Polis illisible (HTTP ${res.status})`);
    return res.json() as Promise<Kinds[K]>;
  })();
  kept.set(name, got);
  got.catch(() => kept.delete(name));
  return got;
}

/** Towns the extracts were made for. */
export const prepared = (codeInsee: string | null): boolean => !!codeInsee && (/^75(056|1[012]\d)$/.test(codeInsee) || cityOf(codeInsee)?.name.startsWith('Nantes') === true);

const DEG = 1e-5;
export function unpack(p: Packed, frame: Frame): Pt[] {
  let [x, y] = [0, 0];
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; out.push(frame.toLocal([x * DEG, y * DEG])); }
  return out;
}
/** Does it come near the box? Its first corner and size are not enough: the whole ring is read, but only once in whole numbers. */
export function meets(p: Packed, frame: Frame, b: Box): boolean {
  const [w, s] = frame.toLonLat([b.x0, b.y0]).map((v) => v / DEG);
  const [e, n] = frame.toLonLat([b.x1, b.y1]).map((v) => v / DEG);
  let [x, y, x0, y0, x1, y1] = [0, 0, Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) { x += p[i]; y += p[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 >= w && x0 <= e && y1 >= s && y0 <= n;
}

const rect = (b: Box): Poly => ({ ring: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], holes: [] });
/** Ground of the view outside both territories, `more` metres past their outline. The towns are joined first: no gap between two of them. */
export function beyond(l: Limits, frame: Frame, view: Box, more = 0): Poly[] {
  const near = { x0: view.x0 - 3000, y0: view.y0 - 3000, x1: view.x1 + 3000, y1: view.y1 + 3000 };
  const towns = [...l.paris, ...l.nantes].filter((p) => meets(p[0], frame, near)).map((p): Poly => ({ ring: unpack(p[0], frame), holes: [] }));
  // Outlines were simplified: a few metres close the seams.
  const land = inflatePathsD(merged(towns), 12 + more, JoinType.Round, EndType.Polygon);
  return toPolys(differenceD(merged([rect(view)]), land, FillRule.NonZero)).filter((p) => p.ring.length > 2);
}
/** Ground of the view that no shape covers. Hairs and specks (under 2,000 m²) between shapes are not a gap. */
export function beyondShapes(polys: Poly[], view: Box, hair = 4): Poly[] {
  if (!polys.length) return [rect(view)];
  const land = inflatePathsD(merged(polys), hair, JoinType.Miter, EndType.Polygon);
  return toPolys(differenceD(merged([rect(view)]), land, FillRule.NonZero)).filter((p) => Math.abs(signedArea(p.ring)) > 2000);
}
