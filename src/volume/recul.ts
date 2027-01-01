/** « Recul dessiné » (a trial): how far the volumes stand from the chosen limits. The rule is the invented test case of shape.ts, never the PLU. */

import { lowOf, ringsOf, topOf, type Block } from './blocks';
import type { Pt } from './frame';
import type { Project } from './model';
import { edge, inside, testSetback } from './shape';
import { shapeOf } from './shaped';

export interface Gap {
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
function signed(p: Pt, parcel: Pt[], side: number): number {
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

/** For each chosen limit, the place that misses most, or the tightest one. Empty while the test is off. A sloped roof is not counted above its eaves, as in `testLevels`. */
export function gapsOf(p: Pick<Project, 'blocks' | 'testRule' | 'testSides'>, parcel: Pt[]): Gap[] {
  if (!p.testRule || !p.blocks.length) return [];
  const low = lowOf(p.blocks);
  const free = new Map(p.blocks.filter((b) => shapeOf(b)).map((b) => [b, pointsOf(b)]));
  return p.testSides.filter((i) => i < parcel.length).map((side) => {
    const { a, b: c } = edge(parcel, side);
    let worst: Gap = { side, high: 0, need: 0, has: 0, lack: -Infinity };
    const see = (high: number, has: number) => {
      const need = testSetback(high);
      if (need - has > worst.lack) worst = { side, high, need, has, lack: need - has };
    };
    for (const b of p.blocks) {
      const points = free.get(b);
      if (points) { for (const [x, y, z] of points) see(z - low, signed([x, y], parcel, side)); continue; }
      // Upright walls: the top is the worst.
      const has = Math.min(...ringsOf(b).flatMap((r) => r.map((q, i) => Math.min(signed(q, parcel, side), between(q, r[(i + 1) % r.length], a, c)))));
      see(topOf(b) - low, has);
    }
    return worst;
  });
}

/** Distances around the parcel, for the graphics card: to the nearest chosen limit, then to any limit (negative outside). First row in the south. */
export interface Field { x0: number; y0: number; w: number; h: number; n: number; data: Float32Array }
export function fieldOf(parcel: Pt[], sides: number[], n = 256, around = 12): Field {
  const [xs, ys] = [parcel.map((p) => p[0]), parcel.map((p) => p[1])];
  const [x0, y0] = [Math.min(...xs) - around, Math.min(...ys) - around];
  const [w, h] = [Math.max(...xs) + around - x0, Math.max(...ys) + around - y0];
  const chosen = new Set(sides);
  const data = new Float32Array(n * n * 2);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const p: Pt = [x0 + ((c + 0.5) * w) / n, y0 + ((r + 0.5) * h) / n];
    let to = 1000;
    let any = { side: -1, d: Infinity };
    parcel.forEach((a, side) => {
      const d = toSegment(p, a, parcel[(side + 1) % parcel.length]);
      if (d < any.d) any = { side, d };
      if (chosen.has(side) && d < to) to = d;
    });
    const out = !inside(p, parcel);
    data[(r * n + c) * 2] = out && chosen.has(any.side) ? -any.d : to;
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

const m = (v: number) => `${v.toFixed(2).replace('.', ',')} m`;
/** What is said of one limit, in the view and in the panel. A fact about an exercise, never « conforme ». */
export function wordsOf(g: Gap): { short: string; long: string; bad: boolean } {
  const bad = g.lack > CLOSE;
  const long = `essai : ${m(Math.max(0, g.has))} sur ${m(g.need)}, à ${m(g.high)} de haut`;
  if (g.has < -CLOSE) return { short: 'Franchit la limite', long: `essai : ${m(-g.has)} au-delà, ${m(g.need)} demandés`, bad };
  return { short: bad ? `Manque ${m(g.lack)}` : `Reste ${m(Math.max(0, -g.lack))}`, long, bad };
}
