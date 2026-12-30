/**
 * What the tools catch, and what it is called: the parcel, the drawn volumes, and IGN's buildings around.
 * Only open data and the student's own drawing come in here; Google's tiles never do. Pure.
 */

import { MAX_LEVELS, ringsOf, summitOf, topOf, type Block } from './blocks';
import { leftOf } from './edits';
import type { Pt } from './frame';
import { areaOutsideAll, edge, ringsCross, subtract, toSegment } from './shape';
import type { Neighbour } from './site3d';

export interface RefPoint { p: Pt; label: string; /** Near enough to line things up with from afar. */ far: boolean }
export interface RefLine { a: Pt; b: Pt; label: string; far: boolean; /** Goes on past its ends. */ endless?: boolean }
export interface RefHeight { z: number; label: string }
export interface RefDir { dir: Pt; label: string }
export interface Refs { points: RefPoint[]; lines: RefLine[]; heights: RefHeight[]; dirs: RefDir[] }

/** What is drawn to show what was caught. */
export interface Guide { a?: Pt; b?: Pt; at?: Pt }
export interface Catch { label: string; guide: Guide }

const dot = (p: Pt, u: Pt) => p[0] * u[0] + p[1] * u[1];
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const m1 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export interface RefSource {
  parcel: Pt[];
  /** All of the parcel, when it has several parts or other people's land inside. */
  land?: Pt[][];
  blocks: Block[];
  /** Volumes being changed: they cannot catch themselves. */
  without?: Set<number>;
  neighbours?: Neighbour[];
  /** Altitude (m NGF) of the lowest floor. */
  baseZ: number;
  /** Along the street, when known. */
  street?: Pt | null;
  /** Neighbours further than this from the parcel or the drawing are left out. */
  reach?: number;
}

const LIMIT = 'limite de la parcelle';
const NORTH = 'plein nord';

export function refsOf(s: RefSource): Refs {
  const out: Refs = { points: [], lines: [], heights: [], dirs: [] };
  const ring = (r: Pt[], line: string, corner: string, middle: string, far: boolean) => r.forEach((_, i) => {
    const e = edge(r, i);
    if (!(e.len > 0.05)) return;
    out.points.push({ p: e.a, label: corner, far });
    if (e.len > 1) out.points.push({ p: mid(e.a, e.b), label: middle, far });
    out.lines.push({ a: e.a, b: e.b, label: line, far });
  });
  const limits = s.land ? limitsOf(s.land) : [s.parcel];
  for (const r of limits) ring(r, LIMIT, 'angle de la parcelle', 'milieu de la limite', true);
  s.blocks.forEach((b, i) => {
    if (s.without?.has(b.id)) return;
    for (const r of ringsOf(b)) ring(r, `mur du volume ${i + 1}`, `angle du volume ${i + 1}`, `milieu d’un mur du volume ${i + 1}`, true);
    out.heights.push({ z: topOf(b), label: `${b.roof ? 'égout' : 'toit'} du volume ${i + 1}` });
    if (b.roof || b.shape) out.heights.push({ z: summitOf(b), label: `${b.shape ? 'point haut' : 'faîtage'} du volume ${i + 1}` });
    for (let k = 0; k < Math.min(b.levels, MAX_LEVELS); k++) out.heights.push({ z: b.from + k * b.floorH, label: `plancher du volume ${i + 1}` });
  });
  const mine = [s.parcel, ...s.blocks.map((b) => b.outline)].flat();
  const [xs, ys] = [mine.map((p) => p[0]), mine.map((p) => p[1])];
  const reach = s.reach ?? 25;
  const [x0, x1, y0, y1] = [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...ys) - reach, Math.max(...ys) + reach];
  for (const n of s.neighbours ?? []) {
    if (n.onParcel || !n.ring.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1)) continue;
    for (const r of [n.ring, ...n.holes]) ring(r, 'mur du voisin', 'angle du voisin', 'milieu d’un mur du voisin', false);
    const z = n.height === null ? NaN : n.groundZ + n.height - s.baseZ;
    if (z > 2) out.heights.push({ z, label: `hauteur du voisin, environ ${m1(z)} m (IGN)` });
  }
  for (const r of limits) r.forEach((_, i) => { const e = edge(r, i); if (e.len > 1) out.dirs.push({ dir: e.dir, label: 'parallèle à une limite' }); });
  if (s.street) out.dirs.unshift({ dir: s.street, label: 'parallèle à la rue' });
  s.blocks.forEach((b, i) => {
    if (s.without?.has(b.id)) return;
    b.outline.forEach((_, k) => { const e = edge(b.outline, k); if (e.len > 1) out.dirs.push({ dir: e.dir, label: `parallèle au volume ${i + 1}` }); });
  });
  out.dirs.push({ dir: [0, 1], label: NORTH });
  return out;
}

const onLine = (p: Pt, l: { a: Pt; b: Pt }): Pt => {
  const [dx, dy] = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
  const t = ((p[0] - l.a[0]) * dx + (p[1] - l.a[1]) * dy) / (dx * dx + dy * dy || 1);
  return [l.a[0] + t * dx, l.a[1] + t * dy];
};
const within = (p: Pt, l: RefLine, slack = 0.01) => l.endless || toSegment(p, l.a, l.b) < slack;
const crossing = (p: Pt, u: Pt, l: RefLine): number | null => {
  const d: Pt = [l.b[0] - l.a[0], l.b[1] - l.a[1]];
  const det = u[0] * d[1] - u[1] * d[0];
  return Math.abs(det) < 0.02 * Math.hypot(...d) ? null : ((l.a[0] - p[0]) * d[1] - (l.a[1] - p[1]) * d[0]) / det;
};

/** One point: a corner or a middle, else where two lines cross, else a line. */
export function catchPoint(p: Pt, refs: Refs, tol: number): ({ p: Pt; kind: 'corner' | 'edge'; dir?: Pt } & Catch) | null {
  let best: { p: Pt; label: string } | null = null;
  let d = tol;
  for (const r of refs.points) {
    const k = Math.hypot(r.p[0] - p[0], r.p[1] - p[1]);
    if (k < d - 1e-9) [best, d] = [r, k];
  }
  if (best) return { p: best.p, kind: 'corner', label: best.label, guide: { at: best.p } };
  const near = refs.lines.flatMap((l) => {
    const q = onLine(p, l);
    const k = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return k < tol && within(q, l) ? [{ l, q, k }] : [];
  }).sort((a, b) => a.k - b.k);
  if (!near.length) return null;
  const { l, q } = near[0];
  const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
  const dir: Pt = [(l.b[0] - l.a[0]) / len, (l.b[1] - l.a[1]) / len];
  for (const o of near.slice(1)) {
    const t = crossing(q, dir, o.l);
    if (t === null || Math.abs(t) > tol) continue;
    const x: Pt = [q[0] + t * dir[0], q[1] + t * dir[1]];
    if (within(x, l) && within(x, o.l)) return { p: x, kind: 'corner', label: o.l.label === l.label ? l.label : `${l.label} et ${o.l.label}`, guide: { a: l.a, b: l.b, at: x } };
  }
  return { p: q, kind: 'edge', dir, label: l.label, guide: { a: l.a, b: l.b, at: q } };
}

/** What lies in the same 4 m squares as a point: hundreds of corners are tried at every movement. Kept with the list, which never changes. */
const CELL = 4;
const grids = new WeakMap<Refs, Map<string, { points: Set<number>; lines: Set<number> }>>();
const NONE: Refs = { points: [], lines: [], heights: [], dirs: [] };
function nearby(refs: Refs, p: Pt, tol: number): Refs {
  let g = grids.get(refs);
  if (!g) {
    g = new Map();
    const put = (x: number, y: number, kind: 'points' | 'lines', i: number) => {
      const key = `${x},${y}`;
      let c = g!.get(key);
      if (!c) g!.set(key, c = { points: new Set(), lines: new Set() });
      c[kind].add(i);
    };
    refs.points.forEach((q, i) => put(Math.floor(q.p[0] / CELL), Math.floor(q.p[1] / CELL), 'points', i));
    refs.lines.forEach((l, i) => {
      const n = Math.max(1, Math.ceil(Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / (CELL / 2)));
      for (let k = 0; k <= n; k++) {
        const [x, y] = [l.a[0] + ((l.b[0] - l.a[0]) * k) / n, l.a[1] + ((l.b[1] - l.a[1]) * k) / n];
        // One more square all round: the line may cut a corner between two steps.
        for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) put(Math.floor(x / CELL) + dx, Math.floor(y / CELL) + dy, 'lines', i);
      }
    });
    grids.set(refs, g);
  }
  const [points, lines] = [new Set<number>(), new Set<number>()];
  for (let x = Math.floor((p[0] - tol) / CELL); x <= Math.floor((p[0] + tol) / CELL); x++) for (let y = Math.floor((p[1] - tol) / CELL); y <= Math.floor((p[1] + tol) / CELL); y++) {
    const c = g.get(`${x},${y}`);
    c?.points.forEach((i) => points.add(i));
    c?.lines.forEach((i) => lines.add(i));
  }
  if (!points.size && !lines.size) return NONE;
  const pick = <T>(l: T[], s: Set<number>) => [...s].sort((a, b) => a - b).map((i) => l[i]);
  return { ...NONE, points: pick(refs.points, points), lines: pick(refs.lines, lines) };
}

/** A shape slid freely: the correction that brings one of its corners (or middles) onto something. */
export function catchPlane(corners: Pt[], d: Pt, refs: Refs, tol: number): { d: Pt } & Catch | null {
  let best: ({ d: Pt } & Catch) | null = null;
  let [rank, far] = [9, Infinity];
  for (const c of corners) {
    const at: Pt = [c[0] + d[0], c[1] + d[1]];
    const got = catchPoint(at, nearby(refs, at, tol), tol);
    if (!got) continue;
    const [r, k] = [got.kind === 'corner' ? 0 : 1, Math.hypot(got.p[0] - at[0], got.p[1] - at[1])];
    if (r > rank || (r === rank && k >= far - 1e-9)) continue;
    [rank, far] = [r, k];
    best = { d: [got.p[0] - c[0], got.p[1] - c[1]], label: got.label, guide: got.guide };
  }
  return best;
}

/** A shape slid along `u` only: onto a point or a line, else level with something further away. */
export function catchAxis(corners: Pt[], u: Pt, d: number, refs: Refs, tol: number): { d: number } & Catch | null {
  let best: ({ d: number } & Catch) | null = null;
  let [rank, far] = [9, Infinity];
  const offer = (r: number, at: number, label: string, guide: Guide) => {
    const k = Math.abs(at - d);
    if (k > tol || r > rank || (r === rank && k >= far - 1e-9)) return;
    [rank, far, best] = [r, k, { d: at, label, guide }];
  };
  const v = leftOf(u);
  for (const c of corners) {
    for (const q of refs.points) {
      const t = (q.p[0] - c[0]) * u[0] + (q.p[1] - c[1]) * u[1];
      if (Math.abs(t - d) > tol) continue;
      const side = Math.abs((q.p[0] - c[0]) * v[0] + (q.p[1] - c[1]) * v[1]);
      const now: Pt = [c[0] + t * u[0], c[1] + t * u[1]];
      if (side < 0.02) offer(0, t, q.label, { at: q.p });
      else if (q.far) offer(2, t, `aligné : ${q.label}`, { a: now, b: q.p, at: q.p });
    }
    for (const l of refs.lines) {
      const t = crossing(c, u, l);
      if (t === null || Math.abs(t - d) > tol) continue;
      const now: Pt = [c[0] + t * u[0], c[1] + t * u[1]];
      if (within(now, l)) offer(1, t, l.label, { a: l.a, b: l.b, at: now });
    }
  }
  return best;
}

/**
 * A wall pushed by `d`: flush with a line, else one of its ends on it, else level with something further away.
 * `ways`: how each end moves for one metre of push, along the walls beside it (`out` when they are square).
 * A line gives its name only when both ends of the wall lie on it, to the centimetre: anything else says what it is.
 */
export function catchWall(a: Pt, b: Pt, out: Pt, d: number, refs: Refs, tol: number, ways: [Pt, Pt] = [out, out]): { d: number } & Catch | null {
  let best: ({ d: number } & Catch) | null = null;
  let [rank, far] = [9, Infinity];
  const dir = leftOf(out);
  const offer = (r: number, at: number, label: string, guide: Guide) => {
    const k = Math.abs(at - d);
    if (k > tol || r > rank || (r === rank && k >= far - 1e-9)) return;
    [rank, far, best] = [r, k, { d: at, label, guide }];
  };
  const at = (t: number): [Pt, Pt] => [[a[0] + t * ways[0][0], a[1] + t * ways[0][1]], [b[0] + t * ways[1][0], b[1] + t * ways[1][1]]];
  for (const l of refs.lines) {
    const len = Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]);
    if (Math.abs(dot([l.b[0] - l.a[0], l.b[1] - l.a[1]], out)) > 0.02 * len) continue;
    const [ta, tb] = [crossing(a, ways[0], l), crossing(b, ways[1], l)];
    if (ta === null || tb === null) continue;
    const guide = { a: l.a, b: l.b };
    if (Math.abs(ta - tb) <= FLUSH) {
      // The first of the two: a hair short of the line, never beyond it.
      const t = Math.min(ta, tb);
      const ends = at(t);
      const on = ends.every((p) => refs.lines.some((o) => o.label === l.label && toSegment(p, o.a, o.b) <= FLUSH + 0.002));
      const [lo, hi] = ends.map((p) => dot(p, dir)).sort((x, y) => x - y);
      const [l0, l1] = [dot(l.a, dir), dot(l.b, dir)].sort((x, y) => x - y);
      const beside = Math.min(hi, l1) - Math.max(lo, l0) > 0.05;
      if (beside || l.far) offer(on ? 0 : 1, t, on ? l.label : `aligné : ${l.label}`, guide);
    } else [ta, tb].forEach((t, i) => {
      const p = at(t)[i];
      if (within(p, l)) offer(1, t, `un angle du mur sur : ${l.label}`, { ...guide, at: p });
    });
  }
  const c = mid(a, b);
  for (const q of refs.points) if (q.far) offer(2, (q.p[0] - c[0]) * out[0] + (q.p[1] - c[1]) * out[1], `aligné : ${q.label}`, { at: q.p });
  return best;
}
const FLUSH = 0.01;

/** An angle (degrees) that makes one of the shape's own directions parallel, or square, to something. */
export function catchAngle(own: Pt[], deg: number, refs: Refs, tol: number): { deg: number; label: string } | null {
  let best: { deg: number; label: string } | null = null;
  let [k, square] = [tol, false];
  const angle = (u: Pt) => (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  for (const r of refs.dirs) for (const o of own) {
    const all = angle(r.dir) - angle(o) - deg;
    const off = ((all % 90) + 135) % 90 - 45; // to the nearest quarter turn
    const crossed = Math.abs(Math.round((all - off) / 90)) % 2 === 1;
    // A rectangle is both at once: parallel says it better.
    if (Math.abs(off) < k - 1e-6 || (best && square && !crossed && Math.abs(off) < k + 1e-6)) [best, k, square] = [{ deg: deg + off, label: crossed ? squareTo(r.label) : r.label }, Math.abs(off), crossed];
  }
  if (best) return best;
  const step = Math.round(deg / 15) * 15;
  return step && Math.abs(step - deg) < Math.min(tol, 1.5) ? { deg: step, label: 'multiple de 15°' } : null;
}
const squareTo = (label: string) => (label === NORTH ? 'plein est-ouest' : label.replace(/^parallèle/, 'perpendiculaire'));

export function catchHeight(z: number, refs: RefHeight[], tol: number): { z: number; label: string } | null {
  let best: RefHeight | null = null;
  let k = tol;
  for (const h of refs) if (Math.abs(h.z - z) < k - 1e-6) [best, k] = [h, Math.abs(h.z - z)];
  return best && { z: best.z, label: best.label };
}

/** For a corner dragged: the lines on which its two walls stay square to the next ones. */
export function squareLines(r: Pt[], corner: number): RefLine[] {
  const n = r.length;
  const [before, prev, next, after] = [r[(corner + n - 2) % n], r[(corner + n - 1) % n], r[(corner + 1) % n], r[(corner + 2) % n]];
  return ([[before, prev], [after, next]] as const).flatMap(([from, at]): RefLine[] => {
    const len = Math.hypot(at[0] - from[0], at[1] - from[1]);
    if (len < 0.05) return [];
    const n: Pt = leftOf([(at[0] - from[0]) / len, (at[1] - from[1]) / len]);
    return [{ a: at, b: [at[0] + n[0], at[1] + n[1]], label: 'angle droit', far: false, endless: true }];
  });
}

/** Under this, an outline is on the limit: the same figure decides the label beside the hand and the alert of the panel. */
export const OUT_M2 = 0.05;
/** m² of these rings (courtyards included) outside all of the land: every part of the parcel, other people's land inside it left out. */
export const beyondLand = (rings: Pt[][], land: Pt[][]): number => (rings.length ? areaOutsideAll(rings, land) : 0);

const limitsKept = new WeakMap<Pt[][], Pt[][]>();
/** The limit itself: two parts that touch have none between them. */
export function limitsOf(land: Pt[][]): Pt[][] {
  if (land.length < 2) return land;
  let got = limitsKept.get(land);
  if (!got) limitsKept.set(land, got = subtract(land, []).flatMap((p) => [p.outline, ...p.holes]));
  return got;
}

/** These volumes against the limit: outside it, or how far inside, wall to wall. */
export function toLimit(rings: Pt[][], land: Pt[][]): { d: number; out: boolean } {
  if (beyondLand(rings, land) > OUT_M2) return { d: 0, out: true };
  return { d: Math.min(...limitsOf(land).map((l) => nearest(rings, l))), out: false };
}
/** Metres between these outlines and a ring, wall to wall. */
export function nearest(rings: Pt[][], l: Pt[]): number {
  let d = Infinity;
  for (const r of rings) {
    if (ringsCross(r, l)) return 0;
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      l.forEach((a, k) => { d = Math.min(d, toSegment(p, a, l[(k + 1) % l.length]), toSegment(a, p, q)); });
    });
  }
  return d;
}
