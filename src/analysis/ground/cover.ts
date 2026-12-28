/**
 * What covers the ground: IGN's CoSIA map (a program that reads the summer aerial photographs), counted on the parcel, its
 * block and 200 m around. Seen from above: what lies under a tree is not known and is never given another name. Pure.
 */

import type { Klass } from '../../context/classes';
import type { Poly } from '../../context/geo';
import { centre, contour, gridOver, paint, type Grid } from '../../context/themes/environnement/shared';
import type { Pt } from '../../volume/frame';

/** Half side of the square read, and its cell (m). The map is made at 20 cm, its outlines smoothed by about 1 m. */
export const REACH = 200;
export const CELL = 0.5;
export const SIDE = (2 * REACH) / CELL;

/**
 * Colours of IGN's own legend for CoSIA, checked on its service on 27 December 2026, and `right`: of 100 m² given this name,
 * how many have it in IGN's own check (all France, flights of 2017 to 2023, « Descriptif de contenu » 1.0, December 2025, annex 8).
 */
export const COSIA: { name: string; rgb: [number, number, number]; is: CoverId; right: number | null }[] = [
  { name: 'Bâtiment', rgb: [206, 112, 121], is: 'bati', right: 91.4 },
  { name: 'Zone imperméable', rgb: [166, 170, 183], is: 'revetu', right: 84.7 },
  { name: 'Zone perméable', rgb: [152, 119, 82], is: 'mineral', right: 78.5 },
  { name: 'Piscine', rgb: [98, 208, 255], is: 'eau', right: 71.7 },
  { name: 'Sol nu', rgb: [187, 176, 150], is: 'mineral', right: 85.1 },
  { name: 'Surface eau', rgb: [51, 117, 161], is: 'eau', right: 96.1 },
  { name: 'Neige', rgb: [233, 239, 254], is: 'autre', right: 86.6 },
  { name: 'Conifère', rgb: [18, 100, 33], is: 'arbres', right: 82.0 },
  { name: 'Feuillu', rgb: [76, 145, 41], is: 'arbres', right: 86.6 },
  { name: 'Broussaille', rgb: [181, 195, 53], is: 'plante', right: 58.1 },
  { name: 'Vigne', rgb: [176, 130, 144], is: 'plante', right: 93.8 },
  { name: 'Pelouse', rgb: [140, 215, 106], is: 'plante', right: 68.5 },
  { name: 'Culture', rgb: [222, 207, 85], is: 'plante', right: 85.4 },
  { name: 'Terre labourée', rgb: [208, 163, 73], is: 'mineral', right: 61.9 },
  { name: 'Serre', rgb: [185, 226, 212], is: 'bati', right: 61.6 },
  { name: 'Coupe', rgb: [223, 139, 82], is: 'autre', right: null },
  { name: 'Autre', rgb: [34, 34, 34], is: 'autre', right: null },
];

export type CoverId = 'bati' | 'revetu' | 'mineral' | 'plante' | 'arbres' | 'eau' | 'autre';
/** Told apart by lightness as much as by hue. Trees carry a hatch: the ground is hidden. */
export const COVERS: (Klass & { id: CoverId; short: string })[] = [
  { id: 'bati', label: 'Bâti', short: 'bâti', fill: '#6d6a66' },
  { id: 'revetu', label: 'Sol revêtu, étanche (bitume, béton, dalle)', short: 'revêtu', fill: '#bdb9b0' },
  { id: 'mineral', label: 'Sol nu ou minéral, en partie perméable (terre, gravier)', short: 'nu ou minéral', fill: '#e6c98a' },
  { id: 'plante', label: 'Plantes au sol (herbe, arbustes)', short: 'plantes au sol', fill: '#a9d98f' },
  { id: 'arbres', label: 'Arbres : le sol dessous n’est pas vu', short: 'sous les arbres : sol inconnu', fill: '#3f8f4a', hatch: { color: '#1f5c2b', kind: 'dots' } },
  { id: 'eau', label: 'Eau', short: 'eau', fill: '#7fb4d6' },
  { id: 'autre', label: 'Non classé', short: 'non classé', fill: '#ede9de', unknown: true },
];
export const coverOf = (id: CoverId) => COVERS.find((c) => c.id === id)!;

export const frame = (): Grid => gridOver({ x0: -REACH, y0: -REACH, x1: REACH, y1: REACH }, CELL);

/** 1-based index in `COSIA`, 0 = no picture there. Pixels between two colours take the class of a neighbour, never that of a third colour they happen to look like. */
export function readColours(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const doubt: number[] = [];
  for (let i = 0; i < out.length; i++) {
    if (rgba[4 * i + 3] < 128) continue;
    const k = COSIA.findIndex(({ rgb }) => rgb.every((v, c) => Math.abs(v - rgba[4 * i + c]) <= 6));
    if (k >= 0) out[i] = k + 1; else { out[i] = 255; doubt.push(i); }
  }
  for (let left = doubt, turn = 0; left.length && turn < 6; turn++) {
    const next: [number, number][] = [];
    const still: number[] = [];
    for (const i of left) {
      const [x, y] = [i % w, Math.floor(i / w)];
      let [best, gap] = [0, Infinity];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const [a, b] = [x + dx, y + dy];
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const k = out[b * w + a];
        if (!k || k === 255) continue;
        const d = COSIA[k - 1].rgb.reduce((s, v, c) => s + (v - rgba[4 * i + c]) ** 2, 0);
        if (d < gap) [best, gap] = [k, d];
      }
      if (best) next.push([i, best]); else still.push(i);
    }
    for (const [i, k] of next) out[i] = k;
    left = still;
  }
  // A colour IGN's legend does not have.
  for (let i = 0; i < out.length; i++) if (out[i] === 255) out[i] = COSIA.length;
  return out;
}

/** Runs of equal cells as text: 30 kB instead of 640. */
export function pack(a: Uint8Array): string {
  const out: string[] = [];
  for (let i = 0; i < a.length;) { let j = i; while (j < a.length && a[j] === a[i]) j++; out.push(`${a[i].toString(36)}${(j - i).toString(36)}`); i = j; }
  return out.join(' ');
}
export function unpack(s: string, size: number): Uint8Array {
  const out = new Uint8Array(size);
  let i = 0;
  for (const r of s.split(' ')) { const n = parseInt(r.slice(1), 36); out.fill(parseInt(r[0], 36), i, i + n); i += n; }
  if (i !== size) throw new Error('réponse gardée incomplète');
  return out;
}

const mask = (polys: Poly[]): Uint8Array => { const g = frame(); paint(g, polys, 1); return Uint8Array.from(g.z); };

/** Roads for cars part the blocks; paths, stairs and private ways do not. */
const NOT_A_LIMIT = /sentier|chemin|escalier|piste cyclable|empierrée|bac/i;
/**
 * The block: ground around the parcel up to the edge of the roadways, pavements included. Null when it runs past the
 * square read: a cut block would give false shares.
 */
export function blockAround(parcel: Poly[], streets: { line: Pt[]; width: number | null; nature: string | null }[]): Uint8Array | null {
  const g = frame();
  for (const s of streets) {
    if (NOT_A_LIMIT.test(s.nature ?? '')) continue;
    const half = Math.max(1.5, (s.width ?? 4) / 2);
    for (let i = 1; i < s.line.length; i++) {
      const [a, b] = [s.line[i - 1], s.line[i]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (!l) continue;
      // A little longer at both ends: pieces of a bent street leave no gap.
      const [u, v] = [((b[0] - a[0]) / l) * half, ((b[1] - a[1]) / l) * half];
      paint(g, [{ ring: [[a[0] - u - v, a[1] - v + u], [b[0] + u - v, b[1] + v + u], [b[0] + u + v, b[1] + v - u], [a[0] - u + v, a[1] - v - u]], holes: [] }], 1);
    }
  }
  const own = mask(parcel);
  const out = new Uint8Array(own.length);
  const todo: number[] = [];
  own.forEach((v, i) => { if (v && !g.z[i]) { out[i] = 1; todo.push(i); } });
  while (todo.length) {
    const i = todo.pop()!;
    const [x, y] = [i % g.w, Math.floor(i / g.w)];
    if (!x || !y || x === g.w - 1 || y === g.h - 1) return null;
    for (const j of [i - 1, i + 1, i - g.w, i + g.w]) if (!out[j] && !g.z[j]) { out[j] = 1; todo.push(j); }
  }
  return out.some((v) => v) ? out : null;
}

export type Shares = { area: number; m2: Record<CoverId, number>; /** Of 100 m² of each name, how many are right in IGN's check. */ right: Partial<Record<CoverId, number>> };
/** Null when part of the zone has no picture. */
export function sharesOf(cls: Uint8Array, zone: Uint8Array): Shares | null {
  const n = new Float64Array(COSIA.length + 1);
  let [all, lost] = [0, 0];
  for (let i = 0; i < cls.length; i++) if (zone[i]) { all++; if (cls[i]) n[cls[i]]++; else lost++; }
  if (!all || lost > 0.01 * all) return null;
  const m2 = Object.fromEntries(COVERS.map((c) => [c.id, 0])) as Record<CoverId, number>;
  const good: Partial<Record<CoverId, number>> = {};
  COSIA.forEach((c, k) => { m2[c.is] += n[k + 1] * CELL * CELL; if (c.right !== null) good[c.is] = (good[c.is] ?? 0) + n[k + 1] * CELL * CELL * c.right; });
  const right = Object.fromEntries(Object.entries(good).filter(([id]) => m2[id as CoverId] > 0).map(([id, v]) => [id, Math.round(v / m2[id as CoverId])]));
  return { area: all * CELL * CELL, m2, right };
}

export type ZoneId = 'parcelle' | 'ilot' | 'autour';
export const ZONES: { id: ZoneId; name: string }[] = [{ id: 'parcelle', name: 'Parcelle' }, { id: 'ilot', name: 'Îlot' }, { id: 'autour', name: '200 m autour' }];
export function zonesOf(parcel: Poly[], streets: Parameters<typeof blockAround>[1] | null): Record<ZoneId, Uint8Array | null> {
  const g = frame();
  return { parcelle: mask(parcel), ilot: streets && blockAround(parcel, streets), autour: Uint8Array.from(g.z, (_, i) => +(Math.hypot(...centre(g, i)) <= REACH)) };
}

/** Outlines of each cover, to be drawn. */
export function areasOf(cls: Uint8Array): Record<CoverId, Poly | null> {
  const g = frame();
  const is = new Int8Array(COSIA.length + 1).fill(-1);
  COSIA.forEach((c, k) => { is[k + 1] = COVERS.findIndex((x) => x.id === c.is); });
  return Object.fromEntries(COVERS.map((c, k) => {
    for (let i = 0; i < g.z.length; i++) g.z[i] = +(is[cls[i]] === k);
    return [c.id, contour(g, 0.5, 1, 0.3)];
  })) as Record<CoverId, Poly | null>;
}

/** A second opinion on two of the figures, from other surveys of IGN: outlines of buildings, and vegetation of 3 m and more seen by laser. Percent. */
export interface Second { bati: number | null; arbres: number | null }
export const partOf = (own: Uint8Array, zone: Uint8Array): number => {
  let [all, n] = [0, 0];
  for (let i = 0; i < own.length; i++) if (zone[i]) { all++; n += own[i]; }
  return all ? (100 * n) / all : 0;
};
export const built = (polys: Poly[]): Uint8Array => mask(polys);

// --- the project ----------------------------------------------------------------

/** Surfaces typed by the student, m². Never read from a plan, never a figure of the règlement. */
export interface Entered { sol: number; dalle: number; revetu: number; mineral: number; toit: number }
export const NOTHING: Entered = { sol: 0, dalle: 0, revetu: 0, mineral: 0, toit: 0 };
export const FIELDS: { id: keyof Entered; label: string; on: 'libre' | 'emprise' }[] = [
  { id: 'sol', label: 'Planté directement dans le sol', on: 'libre' }, { id: 'dalle', label: 'Planté sur une dalle (parking, cave…)', on: 'libre' },
  { id: 'mineral', label: 'Gravier, terre, pavés à joints ouverts', on: 'libre' }, { id: 'revetu', label: 'Revêtu : dalle, bitume, béton', on: 'libre' },
  { id: 'toit', label: 'Toit planté', on: 'emprise' },
];
export interface Plan { area: number; /** Covered by the volumes, overhangs included. */ built: number; free: number; entered: Entered; /** Free ground without a description. */ left: number; /** Why the entries cannot be right. */ wrong: string | null }
export function planOf(parcelArea: number, covered: number, e: Entered): Plan {
  const free = Math.max(0, parcelArea - covered);
  const said = e.sol + e.dalle + e.mineral + e.revetu;
  const over = said - free;
  const m = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} m²`;
  return {
    area: parcelArea, built: covered, free, entered: e, left: Math.max(0, free - said),
    wrong: over > 0.5 ? `Les surfaces saisies dépassent le sol libre de ${m(over)}.` : e.toit > covered + 0.5 ? `Le toit planté dépasse l’emprise du projet (${m(covered)}).` : null,
  };
}
