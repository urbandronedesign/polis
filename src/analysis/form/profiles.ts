/**
 * Measured profiles of the streets that touch the parcel: every few metres, square to the middle line, the first wall on each
 * side, its height, the trees and the slope. A width is given only when both sides exist, and says when it is met at a slant.
 * Pure.
 */

import type { MapBuilding, Street } from '../../context/data';
import { joinLines } from '../../context/geo';
import type { Pt } from '../../volume/frame';
import type { Plot } from './load';
import { createWalls, type Shape, type Walls } from './walls';

/** Nothing built this far from the middle, and a street there: one looks down a side street (m). */
const DEEP = 12;
/** Between two profiles (m). */
export const EVERY = 5;
/** Length looked at on each side of the parcel's own front (m). */
export const REACH = 60;
/** How far a front is looked for from the middle of the street (m). */
export const FAR = 40;
/** A wall turned more than this from the street: the width is measured at a slant. */
export const SLANT = 15;
/** The street turns more than this over 20 m: there is no single square direction. */
export const BEND = 12;
/**
 * The cadastre places fronts better than BD TOPO, which knows the heights: when both show a wall within this distance (m), the
 * cadastre says where. Measured on 27 December 2026 against IGN's LiDAR: median gap on rue Paul Bellamy 3.4 m with BD TOPO, 2.0 m
 * with the cadastre, eaves included; rue Boileau 2.1 against 2.0; rue Rubens 1.4 against 0.9; rue Sedaine (Paris) 0.3 against 0.2.
 */
const SAME = 4;
/** A wall this far behind the edge of its parcel is set back: a garden or a forecourt lies between. */
export const RECESS = 1.5;

export interface Side {
  /** Middle line to the first building (m). */
  wall: number | null;
  /** The same as BD TOPO places it: what the drawings of the workshop show. */
  model: number | null;
  /** Middle line to the edge of the parcels: end of the public ground (m). */
  edge: number | null;
  /** Ground to gutter, m. Null: no wall, or height not given. */
  height: number | null;
  /** Building met. */
  id?: string;
  /** Degrees between the wall and the street. */
  slant: number;
  /** Another street leaves here. */
  crossing: boolean;
}
export interface Tree { /** Metres to the right of the middle line, looking along the street. */ x: number; height: number | null; crown: number | null; doubtful: boolean; at: Pt }
export type Doubt = 'oblique' | 'virage' | 'carrefour' | 'ouvert' | 'dessous';
export interface Profile {
  /** Metres along the street, 0 opposite the middle of the parcel's front. */
  s: number;
  at: Pt;
  /** To the right, looking along the street. */
  right: Pt;
  left: Side;
  rightSide: Side;
  /** Wall to wall; null unless both exist. */
  width: number | null;
  /** Parcel edge to parcel edge. */
  ground: number | null;
  /** Mean height of the two sides over the width; null unless both heights are known. */
  ratio: number | null;
  /** Along the street, %, over 20 m. */
  slope: number | null;
  doubts: Doubt[];
  trees: Tree[];
}
export interface Stretch {
  name: string | null;
  /** Middle line followed, as measured. */
  line: Pt[];
  profiles: Profile[];
  /** Metres of the parcel's own edge on this street. */
  frontage: number;
}

const add = (p: Pt, u: Pt, d: number): Pt => [p[0] + u[0] * d, p[1] + u[1] * d];
const len = (l: Pt[]): number[] => l.reduce<number[]>((t, p, i) => [...t, i ? t[i - 1] + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0], []);

function pointAt(l: Pt[], d: number[], s: number): Pt {
  let i = 1;
  while (i < l.length - 1 && d[i] < s) i++;
  const t = (s - d[i - 1]) / (d[i] - d[i - 1] || 1);
  return [l[i - 1][0] + (l[i][0] - l[i - 1][0]) * t, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * t];
}
const unit = (a: Pt, b: Pt): Pt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const turn = (u: Pt, v: Pt): number => (Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) * 180) / Math.PI;

/** Distance along the ray to a line, null when it is not crossed. */
function crossLine(p: Pt, u: Pt, l: Pt[], most: number): number | null {
  let best: number | null = null;
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]];
    const [wx, wy] = [b[0] - a[0], b[1] - a[1]];
    const den = u[0] * wy - u[1] * wx;
    if (Math.abs(den) < 1e-9) continue;
    const [ox, oy] = [a[0] - p[0], a[1] - p[1]];
    const d = (ox * wy - oy * wx) / den;
    const s = (ox * u[1] - oy * u[0]) / den;
    if (d >= 0 && d <= most && s >= 0 && s <= 1 && (best === null || d < best)) best = d;
  }
  return best;
}

const offLine = (p: Pt, l: Pt[]): number => l.reduce((m, b, i) => {
  if (!i) return m;
  const a = l[i - 1];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.min(m, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
}, Infinity);

/** Edge of the parcel facing a street, metre by metre, and the point of the street met. No other parcel may lie between. */
function facing(parcel: Pt[], plots: Plot[], streets: Street[]): Map<string, { m: number; at: Pt[] }> {
  const land = createWalls(plots);
  const found = new Map<string, { m: number; at: Pt[] }>();
  const near = streets.map((s, i) => ({ s, i })).filter(({ s }) => s.line.some((p) => parcel.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 150)));
  for (let i = 0; i < parcel.length; i++) {
    const [a, b] = [parcel[i], parcel[(i + 1) % parcel.length]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.5) continue;
    const u = unit(a, b);
    const out: Pt = [u[1], -u[0]];
    for (let k = 0.5; k < l; k++) {
      const p = add(add(a, u, k), out, 0.4);
      let best: { d: number; key: string } | null = null;
      for (const { s, i: n } of near) {
        const d = crossLine(p, out, s.line, 30);
        if (d !== null && (!best || d < best.d)) best = { d, key: s.name ?? `#${n}` };
      }
      if (!best) continue;
      let free = true;
      for (let t = 0; t < best.d && free; t += 1) free = land.at(add(p, out, t)) < 0;
      if (!free) continue;
      const f = found.get(best.key) ?? { m: 0, at: [] };
      f.m++;
      f.at.push(add(p, out, best.d));
      found.set(best.key, f);
    }
  }
  return found;
}

function look(walls: Walls, fronts: Walls | null, land: Walls, all: MapBuilding[], owner: number[], others: Street[], p: Pt, u: Pt, along: Pt): Side {
  const hit = walls.meet(p, u, FAR);
  const drawn = hit && fronts?.meet(p, u, FAR);
  const front = drawn && Math.abs(drawn.d - hit.d) <= SAME ? drawn : hit;
  const edge = land.meet(p, u, FAR);
  const crossed = others.reduce<number>((m, s) => Math.min(m, crossLine(add(p, u, 1), u, s.line, FAR) ?? Infinity), Infinity) + 1;
  // Looking down a side street: it runs along the ray, so that it is never crossed.
  const down = !(front && front.d < DEEP) && others.some((s) => offLine(add(p, u, DEEP), s.line) < 5);
  const b = hit ? all[owner[hit.of]] : null;
  const slant = front ? turn(along, front.along) : 0;
  return {
    wall: front?.d ?? null, model: hit?.d ?? null, edge: edge && (!front || edge.d < front.d + 4) ? edge.d : null, height: b?.height || null, id: b?.id,
    slant: Math.min(slant, 180 - slant), crossing: down || crossed < Math.min(front?.d ?? FAR, edge?.d ?? FAR),
  };
}

export interface Input {
  parcel: Pt[];
  plots: Plot[];
  buildings: MapBuilding[];
  streets: Street[];
  /** Buildings drawn by the cadastre, when received. */
  fronts?: Shape[] | null;
  trees: { at: Pt; height: number | null; crown: number | null; doubtful: boolean }[];
  /** Altitude, or null outside the ground loaded. */
  level(p: Pt): number | null;
}

export function streetsOf(o: Input): Stretch[] {
  // A canopy or a kiosk is no street front.
  const solid = o.buildings.filter((b) => !b.light && !(b.height !== null && b.height < 2.5));
  const owner: number[] = [];
  const walls = createWalls(solid.flatMap((b, i) => b.polys.map((p) => { owner.push(i); return p; })));
  const land = createWalls(o.plots);
  const fronts = o.fronts?.length ? createWalls(o.fronts) : null;
  return [...facing(o.parcel, o.plots, o.streets)].filter(([, f]) => f.m >= 3).sort((a, b) => b[1].m - a[1].m).map(([key, f]): Stretch => {
    const mine = key.startsWith('#') ? [o.streets[Number(key.slice(1))]] : o.streets.filter((s) => s.name === key);
    const others = o.streets.filter((s) => !mine.includes(s));
    const mid: Pt = f.at[f.at.length >> 1];
    const lines = joinLines(mine.map((s) => s.line));
    // The piece that passes before the parcel (a street of two carriageways has several).
    const best = lines.map((l) => {
      const d = len(l);
      let at = { s: 0, off: Infinity };
      for (let s = 0; s <= d[d.length - 1]; s++) { const q = pointAt(l, d, s); const off = Math.hypot(q[0] - mid[0], q[1] - mid[1]); if (off < at.off) at = { s, off }; }
      return { l, d, ...at };
    }).sort((a, b) => a.off - b.off)[0];
    const { l, d, s: s0 } = best;
    const end = d[d.length - 1];
    const half = REACH + f.m / 2;
    const profiles: Profile[] = [];
    for (let k = -Math.floor(half / EVERY); k <= Math.floor(half / EVERY); k++) {
      const s = s0 + k * EVERY;
      if (s < 1 || s > end - 1) continue;
      const at = pointAt(l, d, s);
      const [before, after] = [pointAt(l, d, Math.max(0, s - 5)), pointAt(l, d, Math.min(end, s + 5))];
      const along = unit(before, after);
      const right: Pt = [along[1], -along[0]];
      const under = walls.at(at) >= 0;
      const [L, R] = [look(walls, fronts, land, solid, owner, others, at, [-right[0], -right[1]], along), look(walls, fronts, land, solid, owner, others, at, right, along)];
      const doubts: Doubt[] = [];
      if (under) doubts.push('dessous');
      if (L.crossing || R.crossing) doubts.push('carrefour');
      if (L.wall === null || R.wall === null) doubts.push('ouvert');
      if (Math.max(L.wall === null ? 0 : L.slant, R.wall === null ? 0 : R.slant) > SLANT) doubts.push('oblique');
      if (turn(unit(pointAt(l, d, Math.max(0, s - 10)), at), unit(at, pointAt(l, d, Math.min(end, s + 10)))) > BEND) doubts.push('virage');
      const width = !under && !L.crossing && !R.crossing && L.wall !== null && R.wall !== null ? L.wall + R.wall : null;
      const ground = !under && !L.crossing && !R.crossing && L.edge !== null && R.edge !== null ? L.edge + R.edge : null;
      const [z0, z1] = [o.level(pointAt(l, d, Math.max(0, s - 10))), o.level(pointAt(l, d, Math.min(end, s + 10)))];
      const run = Math.min(end, s + 10) - Math.max(0, s - 10);
      profiles.push({
        s: k * EVERY, at, right, left: L, rightSide: R, width, ground,
        ratio: width && L.height && R.height ? (L.height + R.height) / 2 / width : null,
        slope: z0 !== null && z1 !== null && run > 5 ? ((z1 - z0) / run) * 100 : null, doubts,
        trees: o.trees.flatMap((t) => {
          const [dx, dy] = [t.at[0] - at[0], t.at[1] - at[1]];
          const x = dx * right[0] + dy * right[1];
          const y = dx * along[0] + dy * along[1];
          return y >= -EVERY / 2 && y < EVERY / 2 && x > -(L.wall ?? FAR) && x < (R.wall ?? FAR) ? [{ ...t, x }] : [];
        }),
      });
    }
    const shown = profiles.length ? [pointAt(l, d, Math.max(0, s0 + profiles[0].s)), ...l.filter((_, i) => d[i] > s0 + profiles[0].s && d[i] < s0 + profiles[profiles.length - 1].s), profiles[profiles.length - 1].at] : l;
    return { name: key.startsWith('#') ? null : key, line: shown, profiles, frontage: f.m };
  });
}

/** How far off a width may be (m): the median gap with IGN's LiDAR was 0.2 to 2.0 m on four streets. */
export const OFF = 2;
/** Height over width, for a street that may be narrower or wider than measured. */
export const ratioRange = (ratio: number, width: number): [number, number] => [(ratio * width) / (width + OFF), (ratio * width) / Math.max(1, width - OFF)];

export const DOUBTS: Record<Doubt, string> = {
  oblique: 'mur de biais : largeur surestimée', virage: 'la rue tourne', carrefour: 'carrefour : pas de largeur', ouvert: 'pas de bâtiment des deux côtés', dessous: 'passage sous un bâtiment',
};
/** Straight, square and closed on both sides: the ones a street is described with. */
export const sure = (p: Profile): boolean => p.width !== null && !p.doubts.length;
export const middle = (v: number[]): number | null => { const s = [...v].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null; };

export interface Summary { sure: number; all: number; width: number | null; least: number | null; most: number | null; ground: number | null; ratio: number | null; left: number | null; right: number | null; trees: number; slope: number | null }
export function summary(s: Stretch): Summary {
  const good = s.profiles.filter(sure);
  const w = good.map((p) => p.width!);
  const of = (f: (p: Profile) => number | null, list = s.profiles) => middle(list.map(f).filter((v): v is number => v !== null));
  return {
    sure: good.length, all: s.profiles.length, width: middle(w), least: w.length ? Math.min(...w) : null, most: w.length ? Math.max(...w) : null,
    ground: of((p) => p.ground, s.profiles.filter((p) => !p.doubts.includes('carrefour') && !p.doubts.includes('virage'))), ratio: of((p) => p.ratio, good),
    left: of((p) => p.left.height, good), right: of((p) => p.rightSide.height, good),
    trees: s.profiles.reduce((t, p) => t + p.trees.length, 0), slope: of((p) => (p.slope === null ? null : Math.abs(p.slope))),
  };
}
/** Up to `n` profiles to draw side by side: spread along the street, sure ones first, the one before the parcel always. */
export function chosen(s: Stretch, n: number): Profile[] {
  const good = s.profiles.filter(sure);
  const from = good.length >= Math.min(n, 3) ? good : s.profiles.filter((p) => p.width !== null);
  if (!from.length) return [];
  const home = from.reduce((a, b) => (Math.abs(b.s) < Math.abs(a.s) ? b : a));
  const picks = new Set([home]);
  const [a, b] = [from[0].s, from[from.length - 1].s];
  for (let i = 0; i < n && picks.size < n; i++) {
    const want = a + ((b - a) * i) / Math.max(1, n - 1);
    const p = from.filter((q) => !picks.has(q)).reduce<Profile | null>((m, q) => (!m || Math.abs(q.s - want) < Math.abs(m.s - want) ? q : m), null);
    if (p) picks.add(p);
  }
  return [...picks].sort((x, y) => x.s - y.s);
}
