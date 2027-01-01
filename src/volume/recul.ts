/** « Recul dessiné » (a trial): how far the volumes stand from the chosen limits. What is asked comes from outside: the invented test case of shape.ts, or the rules the person confirmed (limits.ts). */

import { wallsOf, type Bay, type Wall } from './bays';
import { lowOf, ringsOf, topOf, type Block } from './blocks';
import type { Pt } from './frame';
import type { Project } from './model';
import { edge, inside, intersectRings, setbackRegion, testSetback } from './shape';
import { shapeOf } from './shaped';

/** What is asked along one limit. */
export interface Ask {
  side: number;
  /** Metres asked at a height; null: not determined, nothing is measured or drawn. */
  need: ((high: number) => number) | null;
  /** Before the figures: « essai », « Voie, art. UB.6 ». */
  who: string;
  /** The rule in full, with its quote. */
  title?: string;
  /** It only speaks of walls with such windows, or without: the others are not measured. Absent: of the whole building. */
  on?: Bay[];
}
/** The exercise: dashed lines everywhere. */
export const TEST = 'essai';
export const testAsks = (p: Pick<Project, 'testRule' | 'testSides'>, parcel: Pt[]): Ask[] =>
  (p.testRule ? p.testSides.filter((i) => i < parcel.length).map((side) => ({ side, need: testSetback, who: TEST })) : []);

export interface Gap {
  who: string;
  /** Number of the limit: `parcel[side]` to the next corner. */
  side: number;
  /** Height (m) of the place that stands worst, from the lowest platform. */
  high: number;
  /** Distance asked there. */
  need: number;
  /** Distance drawn there; negative when it stands beyond the limit. */
  has: number;
  /** What is missing; negative when there is room left. */
  lack: number;
  /** The rule speaks of some walls only, and none of them looks at this limit. */
  none?: true;
  /** Walls nearer than what is asked, of which nobody said whether they have windows. */
  unsaid?: number;
}

/** Less than this (m) is not missing: the drawing is kept to the millimetre. */
export const CLOSE = 0.005;

/** From a point to a wall or a limit. */
export function toSegment([x, y]: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}
const turn = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function between(a: Pt, b: Pt, c: Pt, d: Pt): number {
  if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return 0;
  return Math.min(toSegment(a, c, d), toSegment(b, c, d), toSegment(c, a, b), toSegment(d, a, b));
}

/** The limit a point is nearest to, and how far. */
function nearest(p: Pt, parcel: Pt[]): { side: number; d: number } {
  let best = { side: 0, d: Infinity };
  parcel.forEach((a, side) => {
    const d = toSegment(p, a, parcel[(side + 1) % parcel.length]);
    if (d < best.d) best = { side, d };
  });
  return best;
}
/** From a point to one limit; below zero when it went out by that one. */
export function signed(p: Pt, parcel: Pt[], side: number): number {
  if (!inside(p, parcel)) {
    const n = nearest(p, parcel);
    if (n.side === side && n.d > CLOSE) return -n.d;
  }
  return toSegment(p, parcel[side], parcel[(side + 1) % parcel.length]);
}

/** Points along the edges of a free shape, every 25 cm, with their height. */
function pointsOf(b: Block): [number, number, number][] {
  const s = shapeOf(b)!;
  return s.f.flat().flatMap((f) => f.flatMap((k, i): [number, number, number][] => {
    const [p, q] = [s.v[k], s.v[f[(i + 1) % f.length]]];
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / 0.25));
    return Array.from({ length: n }, (_, j) => [0, 1, 2].map((c) => p[c] + ((q[c] - p[c]) * j) / n) as [number, number, number]);
  }));
}

/** A wall looks at a limit unless it is nearly square to it, or turns its back. */
const FACES = 0.17;
/** How far a wall stands from a limit it looks at; null when it does not look at it. */
export function wallGap(w: Wall, parcel: Pt[], side: number): number | null {
  const { a, b, out } = edge(parcel, side);
  if (w.out[0] * out[0] + w.out[1] * out[1] < FACES) return null;
  return Math.min(...w.rings.flatMap((r) => r.map((p, i) => { const q = r[(i + 1) % r.length]; return Math.min(signed([p[0], p[1]], parcel, side), between([p[0], p[1]], [q[0], q[1]], a, b)); })));
}

/** For each limit where something is asked, the place that misses most, or the tightest one. A sloped roof is not counted above its eaves, as in `testLevels`. */
export function gapsOf(blocks: Block[], parcel: Pt[], asks: Ask[]): Gap[] {
  if (!blocks.length) return [];
  const low = lowOf(blocks);
  const free = new Map(blocks.filter((b) => shapeOf(b)).map((b) => [b, pointsOf(b)]));
  return asks.flatMap(({ side, need: asked, who, on }) => {
    if (!asked || side >= parcel.length) return [];
    if (on) {
      const need = asked(0);
      const seen = blocks.flatMap(wallsOf).flatMap((w) => { const has = wallGap(w, parcel, side); return has === null ? [] : [{ w, has }]; });
      const mine = seen.filter((s) => s.w.kind && on.includes(s.w.kind));
      const has = Math.min(...mine.map((s) => s.has));
      const unsaid = seen.filter((s) => !s.w.kind && need - s.has > CLOSE).length;
      return [{ who, side, high: 0, need, has: mine.length ? has : 0, lack: mine.length ? need - has : -Infinity, ...(mine.length ? {} : { none: true as const }), ...(unsaid ? { unsaid } : {}) }];
    }
    const { a, b: c } = edge(parcel, side);
    let worst: Gap = { who, side, high: 0, need: 0, has: 0, lack: -Infinity };
    const see = (high: number, has: number) => {
      const need = asked(high);
      if (need - has > worst.lack) worst = { who, side, high, need, has, lack: need - has };
    };
    for (const b of blocks) {
      const points = free.get(b);
      if (points) { for (const [x, y, z] of points) see(z - low, signed([x, y], parcel, side)); continue; }
      // Upright walls: the top is the worst.
      const has = Math.min(...ringsOf(b).flatMap((r) => r.map((q, i) => Math.min(signed(q, parcel, side), between(q, r[(i + 1) % r.length], a, c)))));
      see(topOf(b) - low, has);
    }
    return [worst];
  });
}

/** Distances around the parcel, for the graphics card: to the nearest chosen limit less what is always asked there, then to any limit (negative outside). First row in the south. */
export interface Field { x0: number; y0: number; w: number; h: number; n: number; data: Float32Array }
export function fieldOf(parcel: Pt[], chosen: Map<number, number>, n = 256, around = 12): Field {
  const [xs, ys] = [parcel.map((p) => p[0]), parcel.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs) - around, Math.min(...ys) - around];
  const [w, h] = [Math.max(...xs) + around - x0, Math.max(...ys) + around - y0];
  const data = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const p: Pt = [x0 + ((c + 0.5) * w) / n, y0 + ((r + 0.5) * h) / n];
    let to = 1000;
    let any = { side: -1, d: Infinity };
    parcel.forEach((a, side) => {
      const d = toSegment(p, a, parcel[(side + 1) % parcel.length]);
      if (d < any.d) any = { side, d };
      const less = chosen.get(side);
      if (less !== undefined && d - less < to) to = d - less;
    });
    const out = !inside(p, parcel);
    data[(r * n + c) * 2] = out && chosen.has(any.side) ? -any.d - chosen.get(any.side)! : to;
    data[(r * n + c) * 2 + 1] = out ? -any.d : any.d;
  }
  return { x0, y0, w, h, n, data };
}

/** The line `d` metres inside a limit, as far as the parcel goes; null where it is narrower. */
export function parallel(parcel: Pt[], side: number, d: number): [Pt, Pt] | null {
  const { a, dir, out, len } = edge(parcel, side);
  const o: Pt = [a[0] - out[0] * d, a[1] - out[1] * d];
  const ts: number[] = [];
  parcel.forEach((p, i) => {
    const q = parcel[(i + 1) % parcel.length];
    const [u, v] = [p, q].map((k) => (k[0] - o[0]) * out[0] + (k[1] - o[1]) * out[1]);
    if (u > 0 === v > 0) return;
    const k = u / (u - v);
    ts.push((p[0] + k * (q[0] - p[0]) - o[0]) * dir[0] + (p[1] + k * (q[1] - p[1]) - o[1]) * dir[1]);
  });
  ts.sort((x, y) => x - y);
  let best: [number, number] | null = null;
  for (let i = 0; i + 1 < ts.length; i += 2) {
    const s: [number, number] = [Math.max(0, ts[i]), Math.min(len, ts[i + 1])];
    if (s[1] - s[0] > (best ? best[1] - best[0] : 0.05)) best = s;
  }
  return best && (best.map((t): Pt => [o[0] + dir[0] * t, o[1] + dir[1] * t]) as [Pt, Pt]);
}

/** What the distances leave of the parcel, seen from above. For distances that do not grow with the height. */
export const leftBy = (parcel: Pt[], asks: Ask[]): Pt[][] => {
  const set = asks.filter((a) => a.need && a.need(0) > 0);
  return set.length ? set.reduce<Pt[][]>((left, a) => intersectRings(left, setbackRegion(parcel, [a.side], a.need!(0))), [parcel]) : [];
};

const m = (v: number) => `${v.toFixed(2).replace('.', ',')} m`;
/** What is said of one limit, in the view and in the panel. A fact, never « conforme ». */
export function wordsOf(g: Gap): { short: string; long: string; bad: boolean } {
  const bad = g.lack > CLOSE;
  const rest = g.unsaid ? `${g.unsaid} mur${g.unsaid > 1 ? 's' : ''} à préciser` : '';
  if (!bad && rest) return { short: 'À préciser', long: `${g.who} : ${rest} à moins de ${m(g.need)}`, bad };
  if (g.none) return { short: 'Aucun mur visé', long: `${g.who} : aucun mur marqué ne regarde cette limite`, bad };
  // The height counts for the exercise only: what was confirmed is one distance.
  const long = `${g.who} : ${m(Math.max(0, g.has))} sur ${m(g.need)}${g.who === TEST ? `, à ${m(g.high)} de haut` : ''}${rest && ` · ${rest}`}`;
  if (g.has < -CLOSE) return { short: 'Franchit la limite', long: `${g.who} : ${m(-g.has)} au-delà, ${m(g.need)} demandés${rest && ` · ${rest}`}`, bad };
  return { short: bad ? `Manque ${m(g.lack)}` : `Reste ${m(Math.max(0, -g.lack))}`, long, bad };
}
