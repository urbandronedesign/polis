/** Pure geometry of the printed maps: ground metres → millimetres on the sheet, clipping, scale bar, density grid. */

import type { Pt } from '../volume/frame';
import { signedArea } from '../volume/frame';

export interface Poly { ring: Pt[]; holes: Pt[][] }
export interface Box { x0: number; y0: number; x1: number; y1: number }

export const FORMATS = {
  A4: { w: 297, h: 210, k: 1 },
  A3: { w: 420, h: 297, k: 1.15 },
  A2: { w: 594, h: 420, k: 1.5 },
  A1: { w: 841, h: 594, k: 2 },
} as const;
export type Format = keyof typeof FORMATS;
export const SCALES = [1000, 2000, 5000, 10000] as const;
export type Scale = (typeof SCALES)[number];

const MARGIN = 10;
const COLUMN = 62;
const GAP = 6;

/** Sheet, map window and text column, in millimetres. `k` enlarges text on big sheets. */
export function layout(format: Format) {
  const { w, h, k } = FORMATS[format];
  const col = COLUMN * k;
  const map = { x: MARGIN, y: MARGIN, w: w - 2 * MARGIN - col - GAP, h: h - 2 * MARGIN };
  return { w, h, k, map, col: { x: map.x + map.w + GAP, y: MARGIN, w: col, h: map.h } };
}

/** Ground covered by the map window, in metres around the centre. */
export function groundBox(format: Format, scale: Scale): Box {
  const { map } = layout(format);
  const hw = (map.w / 2) * (scale / 1000);
  const hh = (map.h / 2) * (scale / 1000);
  return { x0: -hw, y0: -hh, x1: hw, y1: hh };
}

/** Local metres (east, north) → sheet millimetres (right, down). */
export function toSheet(format: Format, scale: Scale): (p: Pt) => Pt {
  const { map } = layout(format);
  const mm = 1000 / scale;
  return ([x, y]) => [map.x + map.w / 2 + x * mm, map.y + map.h / 2 - y * mm];
}

/** Longest 1-2-5 length whose bar is at most `maxMm` on paper. */
export function scaleBar(scale: number, maxMm: number): { metres: number; mm: number } {
  const max = (maxMm * scale) / 1000;
  const p = 10 ** Math.floor(Math.log10(max));
  const metres = [5, 2, 1].map((f) => f * p).find((m) => m <= max * (1 + 1e-9))!;
  return { metres, mm: (metres * 1000) / scale };
}

/** Ring cut by a box (Sutherland–Hodgman). Concave rings may keep edges of zero width: right for areas. */
export function clipRing(r: Pt[], b: Box): Pt[] {
  let out = r;
  const cuts: [0 | 1, number, 1 | -1][] = [[0, b.x0, 1], [0, b.x1, -1], [1, b.y0, 1], [1, b.y1, -1]];
  for (const [axis, v, side] of cuts) {
    const src = out;
    out = [];
    for (let i = 0; i < src.length; i++) {
      const p = src[i];
      const q = src[(i + 1) % src.length];
      const dp = (p[axis] - v) * side;
      const dq = (q[axis] - v) * side;
      if (dp >= 0) out.push(p);
      if (dp >= 0 !== dq >= 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out;
}

const boxOf = (r: Pt[]): Box => {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const [x, y] of r) {
    b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
  }
  return b;
};

export function areaIn(p: Poly, b: Box): number {
  const e = boxOf(p.ring);
  if (e.x1 <= b.x0 || e.x0 >= b.x1 || e.y1 <= b.y0 || e.y0 >= b.y1) return 0;
  const a = (r: Pt[]) => Math.abs(signedArea(clipRing(r, b)));
  return Math.max(0, a(p.ring) - p.holes.reduce((s, h) => s + a(h), 0));
}

/** Part of a segment inside a box, or null (Liang–Barsky). */
export function clipSegment(a: Pt, c: Pt, b: Box): [Pt, Pt] | null {
  const d = [c[0] - a[0], c[1] - a[1]];
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [[-d[0], a[0] - b.x0], [d[0], b.x1 - a[0]], [-d[1], a[1] - b.y0], [d[1], b.y1 - a[1]]]) {
    if (p === 0) { if (q < 0) return null; continue; }
    if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
  }
  return t0 < t1 ? [[a[0] + t0 * d[0], a[1] + t0 * d[1]], [a[0] + t1 * d[0], a[1] + t1 * d[1]]] : null;
}

export function lengthIn(line: Pt[], b: Box): number {
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const c = clipSegment(line[i - 1], line[i], b);
    if (c) s += Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]);
  }
  return s;
}

/** Side of a density square on the ground: 25 or 20 mm on paper. */
export const cellSize = (scale: Scale): number => ({ 1000: 25, 2000: 50, 5000: 100, 10000: 200 })[scale];

export interface Cell { box: Box; share: number }

/** Built share of whole squares covering `view`; one is centred on the parcel. Needs the buildings of one cell beyond it. */
export function densityGrid(polys: Poly[], view: Box, size: number): Cell[] {
  const from = (v: number) => Math.floor(v / size + 0.5);
  const to = (v: number) => Math.ceil(v / size - 0.5);
  const [i0, i1, j0, j1] = [from(view.x0), to(view.x1), from(view.y0), to(view.y1)];
  const n = i1 - i0 + 1;
  const sums = new Float64Array(n * (j1 - j0 + 1));
  const boxAt = (i: number, j: number): Box => ({ x0: (i - 0.5) * size, x1: (i + 0.5) * size, y0: (j - 0.5) * size, y1: (j + 0.5) * size });
  for (const p of polys) {
    const e = boxOf(p.ring);
    for (let j = Math.max(j0, from(e.y0)); j <= Math.min(j1, to(e.y1)); j++) {
      for (let i = Math.max(i0, from(e.x0)); i <= Math.min(i1, to(e.x1)); i++) sums[(j - j0) * n + i - i0] += areaIn(p, boxAt(i, j));
    }
  }
  return [...sums].map((s, c) => ({ box: boxAt(i0 + (c % n), j0 + Math.floor(c / n)), share: Math.min(1, s / size ** 2) }));
}

/** Joins the pieces of one street end to end (BD TOPO cuts streets at every junction). */
export function joinLines(lines: Pt[][], tol = 0.5): Pt[][] {
  const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
  const rest = lines.map((l) => [...l]);
  const out: Pt[][] = [];
  while (rest.length) {
    let cur = rest.pop()!;
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < rest.length; i++) {
        const o = rest[i];
        const [s, e, os, oe] = [cur[0], cur[cur.length - 1], o[0], o[o.length - 1]];
        if (near(e, os)) cur = [...cur, ...o.slice(1)];
        else if (near(e, oe)) cur = [...cur, ...[...o].reverse().slice(1)];
        else if (near(s, oe)) cur = [...o, ...cur.slice(1)];
        else if (near(s, os)) cur = [...[...o].reverse(), ...cur.slice(1)];
        else continue;
        rest.splice(i, 1);
        again = true;
        break;
      }
    }
    out.push(cur);
  }
  return out;
}

/** Longest nearly straight stretch of a line inside the box, where a name can be written. */
export function straightest(line: Pt[], b: Box, bend = 0.8): [Pt, Pt] | null {
  let best: [Pt, Pt] | null = null;
  let len = 0;
  for (let i = 0; i < line.length - 1; i++) {
    for (let j = i + 1; j < line.length; j++) {
      const [dx, dy] = [line[j][0] - line[i][0], line[j][1] - line[i][1]];
      const l = Math.hypot(dx, dy);
      if (!l || line.slice(i + 1, j).some((p) => Math.abs((p[0] - line[i][0]) * dy - (p[1] - line[i][1]) * dx) / l > bend)) break;
      const c = clipSegment(line[i], line[j], b);
      const cl = c ? Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) : 0;
      if (cl > len) { len = cl; best = c; }
    }
  }
  return best;
}

/** Parallel strokes across an area, courtyards left blank. `turn` in radians; strokes line up from one area to the next. */
export function hatch(rings: Pt[][], pitch: number, turn: number): [Pt, Pt][] {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const rot = rings.map((r) => r.map(([x, y]): Pt => [x * c + y * s, y * c - x * s]));
  const back = (x: number, y: number): Pt => [x * c - y * s, x * s + y * c];
  const ys = rot.flat().map((p) => p[1]);
  if (!ys.length) return [];
  const [lo, hi] = ys.reduce(([a, b], y) => [Math.min(a, y), Math.max(b, y)], [Infinity, -Infinity]);
  const out: [Pt, Pt][] = [];
  for (let i = Math.ceil(lo / pitch); i * pitch <= hi; i++) {
    const y = i * pitch;
    const xs: number[] = [];
    for (const r of rot) {
      r.forEach(([ax, ay], j) => {
        const [bx, by] = r[(j + 1) % r.length];
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      });
    }
    xs.sort((a, b) => a - b);
    for (let j = 0; j + 1 < xs.length; j += 2) if (xs[j + 1] - xs[j] > 1e-6) out.push([back(xs[j], y), back(xs[j + 1], y)]);
  }
  return out;
}
