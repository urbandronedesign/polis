/**
 * What is hidden from Google's city around the parcel: outlines the user can reshape.
 * A display mask only: it starts from IGN's cadastre and building footprints, and its points are
 * placed on the ground plane, never on Google's geometry. It is not exported to drawings or maps.
 */

import { EndType, FillRule, JoinType, differenceD, inflatePathsD, intersectD, unionD, type PathsD } from 'clipper2-ts';
import { signedArea, type Pt } from '../volume/frame';
import { overlapArea, pathsArea, ringsCross, subtract } from '../volume/shape';
import type { Neighbour } from '../volume/site3d';

/** `keep`: a part inside the cut that stays visible. */
export interface Outline { ring: Pt[]; keep: boolean }
export type Start = 'parcel' | 'buildings';
export interface Cut {
  on: boolean;
  /** 'drawn': the outlines below, reshaped by hand. Otherwise they are computed. */
  start: Start | 'drawn';
  /** Metres added around a computed cut. */
  margin: number;
  outlines: Outline[];
}
export type Footprint = Pick<Neighbour, 'ring' | 'holes'>;

export const FRESH: Cut = { on: true, start: 'parcel', margin: 0.5, outlines: [] };
export const MAX_MARGIN = 10;
/** IGN's building outline can lie a metre behind Google's façade: with less, the façade stays up. */
export const startMargin = (start: Start): number => (start === 'buildings' ? 1.5 : FRESH.margin);

// --- the computed start -----------------------------------------------------

const PREC = 3;
const to = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));
const from = (ps: PathsD): Pt[][] => ps.map((p) => p.map(({ x, y }): Pt => [x, y]));
const union = (rs: Pt[][]) => from(unionD(to(rs), [], FillRule.NonZero, PREC));
const minus = (a: Pt[][], b: Pt[][]) => from(differenceD(to(a), to(b), FillRule.NonZero, PREC));
const common = (a: Pt[][], b: Pt[][]) => from(intersectD(to(a), to(b), FillRule.NonZero, PREC));
const grow = (rs: Pt[][], d: number) => (d ? from(inflatePathsD(to(rs), d, JoinType.Miter, EndType.Polygon, 2, PREC)) : rs);
/** Without its parts thinner than `w`. */
const thick = (rs: Pt[][], w: number) => grow(grow(rs, -w / 2), w / 2);

/** Fewer points to handle: those within `tol` of the line between their neighbours go. */
export function simplify(r: Pt[], tol: number): Pt[] {
  const run = (a: number, b: number): Pt[] => {
    const [p, q] = [r[a % r.length], r[b % r.length]];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = len < 1e-9 ? Math.hypot(r[i][0] - p[0], r[i][1] - p[1]) : Math.abs((q[0] - p[0]) * (r[i][1] - p[1]) - (q[1] - p[1]) * (r[i][0] - p[0])) / len;
      if (d > far) [far, at] = [d, i];
    }
    return far > tol ? [...run(a, at), ...run(at, b)] : [p];
  };
  // Between two far corners, so that the start is itself a corner.
  let a = 0;
  for (let i = 1; i < r.length; i++) if (r[i][0] < r[a][0]) a = i;
  r = [...r.slice(a), ...r.slice(0, a)];
  let b = 1;
  for (let i = 2; i < r.length; i++) if (Math.hypot(r[i][0] - r[0][0], r[i][1] - r[0][1]) > Math.hypot(r[b][0] - r[0][0], r[b][1] - r[0][1])) b = i;
  const out = [...run(0, b), ...run(b, r.length)];
  return out.length >= 3 && !ringsCross(out, out) ? out : r;
}

/** Steps shorter than `min` become one corner: three points there would sit on top of each other on screen. */
export function squareOff(r: Pt[], min: number): Pt[] {
  let out = r;
  for (;;) {
    const n = out.length;
    if (n <= 4) break;
    let i = -1;
    let least = min;
    out.forEach((p, k) => {
      const q = out[(k + 1) % n];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len < least) [i, least] = [k, len];
    });
    if (i < 0) break;
    const [z, a, b, c] = [-1, 0, 1, 2].map((k) => out[(i + k + n) % n]);
    const [u, v]: Pt[] = [[a[0] - z[0], a[1] - z[1]], [c[0] - b[0], c[1] - b[1]]];
    const det = u[0] * v[1] - u[1] * v[0];
    const t = ((b[0] - z[0]) * v[1] - (b[1] - z[1]) * v[0]) / det;
    const meet: Pt = [z[0] + t * u[0], z[1] + t * u[1]];
    const near = (p: Pt) => Math.hypot(meet[0] - p[0], meet[1] - p[1]) < min;
    const corner: Pt = near(a) && near(b) ? meet : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const j = (i + 1) % n;
    out = out.flatMap((p, k) => (k === i ? [corner] : k === j ? [] : [p]));
  }
  return fault(out) ? r : out;
}

/** A building this much inside the parcel is the parcel's: it is hidden whole, even where it oversteps the cadastral line. */
const OWN = 0.85;
/** One that only oversteps the line by less than this (m) is a neighbour, badly aligned. */
const SLIVER = 1.5;

function sort(parcel: Pt[][], buildings: Footprint[]): { own: Pt[][]; shared: Pt[][]; others: Pt[][] } {
  const own: Pt[][] = [];
  const shared: Pt[][] = [];
  const others: Pt[][] = [];
  for (const b of buildings) {
    const on = overlapArea([b.ring], parcel);
    if (on > OWN * pathsArea([b.ring])) own.push(b.ring);
    else {
      const whole = [b.ring, ...b.holes];
      const mine = on ? thick(common(whole, parcel), SLIVER) : [];
      shared.push(...mine);
      // BD TOPO sometimes draws one building over several parcels: only the parcel's part may go.
      others.push(...(mine.length ? minus(whole, parcel) : whole));
    }
  }
  return { own, shared, others };
}

export const hasBuildings = (parcel: Pt[][], buildings: Footprint[]): boolean => {
  const { own, shared } = sort(parcel, buildings);
  return own.length + shared.length > 0;
};

/**
 * The cut proposed at the start. `parcel`: its outlines, counter-clockwise, with enclaves clockwise.
 * The margin never enters a neighbour's footprint.
 */
export function startOutlines(start: Start, parcel: Pt[][], buildings: Footprint[], margin: number): Outline[] {
  const { own, shared, others } = sort(parcel, buildings);
  const base = union(start === 'parcel' ? [...parcel, ...own] : [...own, ...shared]);
  const raw = thick(minus(grow(base, margin), others), 0.4);
  // A wide margin can come out behind a narrow neighbour: that piece is not the parcel's.
  return raw.filter((r) => Math.abs(signedArea(r)) >= 2 && (signedArea(r) < 0 || overlapArea([r], base) > 0.5))
    .map((r) => ({ ring: squareOff(simplify(r, 0.35), 0.8), keep: signedArea(r) < 0 }))
    .sort((a, b) => Number(a.keep) - Number(b.keep));
}

/** The areas to hide, without overlaps, each with the parts to keep. */
export function areasOf(outlines: Outline[]): { outline: Pt[]; holes: Pt[][] }[] {
  const turned = (keep: boolean) => outlines.filter((o) => o.keep === keep).map(({ ring }) => (signedArea(ring) < 0 ? [...ring].reverse() : ring));
  return subtract(turned(false), turned(true));
}

// --- reshaping --------------------------------------------------------------

/** Why an outline cannot be used, or null. */
export function fault(r: Pt[]): string | null {
  if (r.length < 3) return 'Il faut au moins trois points.';
  if (ringsCross(r, r)) return 'Deux côtés se croisent.';
  return Math.abs(signedArea(r)) < 1 ? 'La zone fait moins de 1 m².' : null;
}

export const withRing = (all: Outline[], o: number, ring: Pt[]): Outline[] => all.map((x, i) => (i === o ? { ...x, ring } : x));
export const movePoint = (r: Pt[], i: number, p: Pt): Pt[] => r.map((q, k) => (k === i ? p : q));
export const middle = (r: Pt[], i: number): Pt => {
  const [a, b] = [r[i], r[(i + 1) % r.length]];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
};
/** A new point in the middle of side `i`; it becomes point `i + 1`. */
export const addPoint = (r: Pt[], i: number): Pt[] => [...r.slice(0, i + 1), middle(r, i), ...r.slice(i + 1)];
export const removePoint = (r: Pt[], i: number): Pt[] => r.filter((_, k) => k !== i);
/** Slides side `i` across itself, by the part of (dx, dy) that is square to it. */
export function moveSide(r: Pt[], i: number, [dx, dy]: Pt): Pt[] {
  const j = (i + 1) % r.length;
  const [a, b] = [r[i], r[j]];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n: Pt = [(b[1] - a[1]) / len, (a[0] - b[0]) / len];
  const d = dx * n[0] + dy * n[1];
  return r.map((p, k): Pt => (k === i || k === j ? [p[0] + n[0] * d, p[1] + n[1] * d] : p));
}
/** Does a line drawn point by point cross itself? */
export const lineCrosses = (line: Pt[]): boolean => {
  const last = line.length - 1;
  if (last < 3) return false;
  const seg = (i: number): Pt[] => [line[i], line[i + 1]];
  for (let i = 0; i < last - 2; i++) if (ringsCross(seg(i), seg(last - 1))) return true;
  return false;
};

// --- history ----------------------------------------------------------------

export function createHistory<T>(first: T) {
  let now = first;
  let before: { v: T } | null = null;
  let past: T[] = [];
  let future: T[] = [];
  const h = {
    get value() { return now; },
    /** A change in progress; `commit` makes one step of it. */
    live(v: T) {
      before ??= { v: now };
      now = v;
    },
    commit() {
      if (before && before.v !== now) {
        past = [...past.slice(-199), before.v];
        future = [];
      }
      before = null;
    },
    set(v: T) {
      h.commit();
      h.live(v);
      h.commit();
    },
    undo() {
      h.commit();
      if (!past.length) return;
      future.push(now);
      now = past.pop()!;
    },
    redo() {
      h.commit();
      if (!future.length) return;
      past.push(now);
      now = future.pop()!;
    },
    canUndo: () => past.length > 0 || (!!before && before.v !== now),
    canRedo: () => future.length > 0,
  };
  return h;
}

// --- storage ----------------------------------------------------------------

/** `corners`: the parcel's corners when it was made; points are metres from the parcel, so they move with it. */
export interface SavedCut { corners: string; cut: Cut }

export const cutKey = (parcelId: string): string => `polis.decoupe.${parcelId}`;
export const cornersOf = (parcel: Pt[][]): string => parcel.map((r) => r.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ')).join(' / ');

const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;

/** From the browser or a file that may come from anyone: null when anything in it is wrong, as a cut is quickly made again. */
export function readCut(v: unknown): SavedCut | null {
  const s = v as { corners?: unknown; cut?: Partial<Cut> } | null;
  const c = s && typeof s === 'object' ? s.cut : null;
  if (!s || !c || typeof c !== 'object' || typeof s.corners !== 'string' || s.corners.length > 200_000) return null;
  if (!['parcel', 'buildings', 'drawn'].includes(c.start as string) || !num(c.margin, 0, MAX_MARGIN) || !Array.isArray(c.outlines) || c.outlines.length > 100) return null;
  const outlines: Outline[] = [];
  for (const o of c.outlines as unknown[]) {
    const { ring, keep } = (o ?? {}) as { ring?: unknown; keep?: unknown };
    if (!Array.isArray(ring) || ring.length > 1000 || !ring.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => num(x, -5000, 5000)))) return null;
    const clean = (ring as Pt[]).map(([x, y]): Pt => [x, y]);
    if (fault(clean)) return null;
    outlines.push({ ring: clean, keep: keep === true });
  }
  return { corners: s.corners, cut: { on: c.on !== false, start: c.start as Cut['start'], margin: c.margin, outlines: c.start === 'drawn' ? outlines : [] } };
}

export function storedCut(parcelId: string): SavedCut | null {
  try {
    return readCut(JSON.parse(localStorage.getItem(cutKey(parcelId)) ?? 'null'));
  } catch {
    return null;
  }
}
