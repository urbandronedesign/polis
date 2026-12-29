/** Pure edits of a building outline (counter-clockwise, straight walls). Null = impossible edit. */

import { EndType, FillRule, JoinType, areaPathsD, differenceD, inflatePathsD, intersectD, type PathsD } from 'clipper2-ts';
import { signedArea, type Pt } from './frame';

const MIN_WALL = 0.5;

export function edge(r: Pt[], i: number): { a: Pt; b: Pt; len: number; dir: Pt; out: Pt } {
  const a = r[i];
  const b = r[(i + 1) % r.length];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dir: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  return { a, b, len, dir, out: [dir[1], -dir[0]] };
}

/** Point of the line through `p` along `u` that lies on the line through `q` along `v`. */
function meet(p: Pt, u: Pt, q: Pt, v: Pt): Pt | null {
  const det = u[0] * v[1] - u[1] * v[0];
  if (Math.abs(det) < 0.02) return null; // near-parallel walls: no stable corner
  const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / det;
  return [p[0] + t * u[0], p[1] + t * u[1]];
}

function crosses(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

export function isValid(r: Pt[]): boolean {
  return r.length >= 3 && signedArea(r) >= 1 && r.every((_, i) => edge(r, i).len >= MIN_WALL) && isSimple(r);
}

/** Still a drawable ring (outline or courtyard) once changed; walls that were already short may stay so. */
export function soundRing(next: Pt[], was: Pt[]): boolean {
  return Math.sign(signedArea(next)) === Math.sign(signedArea(was)) && isSimple(next, was)
    && next.every((_, i) => edge(next, i).len >= Math.min(MIN_WALL, edge(was, i).len) - 1e-6);
}

/** Corners lying on a wall that is not theirs: walls of no thickness, or two shapes joined by a point. */
function pinches(r: Pt[]): number {
  let k = 0;
  r.forEach((p, i) => r.forEach((a, j) => {
    const b = r[(j + 1) % r.length];
    if (i === j || i === (j + 1) % r.length) return;
    if (toSegment(p, a, b) < TOUCH) k++;
  }));
  return k;
}
const TOUCH = 0.01;
export function toSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}

/** At least 1 m², no wall crossing another and no corner on another wall (unless `was` already had one). */
function isSimple(r: Pt[], was?: Pt[]): boolean {
  const n = r.length;
  if (Math.abs(signedArea(r)) < 1) return false;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (crosses(r[i], r[(i + 1) % n], r[j], r[(j + 1) % n])) return false;
    }
  }
  const k = pinches(r);
  return !k || (!!was && k <= pinches(was));
}

/** Push wall `i` outwards by `d` metres (negative = inwards), keeping every wall direction. Works on courtyards too (clockwise): outwards is then into the void. */
export function moveWall(r: Pt[], i: number, d: number): Pt[] | null {
  const n = r.length;
  const e = edge(r, i);
  const p: Pt = [e.a[0] + e.out[0] * d, e.a[1] + e.out[1] * d];
  const prev = edge(r, (i + n - 1) % n);
  const next = edge(r, (i + 1) % n);
  const a = meet(prev.a, prev.dir, p, e.dir);
  const b = meet(next.a, next.dir, p, e.dir);
  if (!a || !b) return null;
  const out = r.map((q, k): Pt => (k === i ? a : k === (i + 1) % n ? b : q));
  // A wall pushed past its neighbour's end would flip direction.
  for (let k = 0; k < n; k++) {
    const o = edge(r, k).dir;
    const m = edge(out, k).dir;
    if (!(o[0] * m[0] + o[1] * m[1] > 0.99)) return null;
  }
  // Walls that were already short (left by a cut) must not block the others.
  for (let k = 0; k < n; k++) if (edge(out, k).len < Math.min(MIN_WALL, edge(r, k).len) - 1e-6) return null;
  return Math.sign(signedArea(out)) === Math.sign(signedArea(r)) && isSimple(out, r) ? out : null;
}

/** Break wall `i` in the middle and set its second half back, to start an L or a notch. */
export function stepWall(r: Pt[], i: number, depth = 2): Pt[] | null {
  const e = edge(r, i);
  const j = (i + 1) % r.length;
  const next = edge(r, j);
  const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  const back: Pt = [mid[0] - e.out[0] * depth, mid[1] - e.out[1] * depth];
  const end = meet(next.a, next.dir, back, e.dir);
  if (!end) return null;
  const out = r.flatMap((p, k): Pt[] => (k === i ? [p, mid, back] : [k === j ? end : p]));
  return isValid(out) && signedArea(out) < signedArea(r) + 0.01 ? out : null;
}

/** Give wall `i` an exact length by moving the wall that follows it. */
export function setWallLength(r: Pt[], i: number, length: number): Pt[] | null {
  const e = edge(r, i);
  const j = (i + 1) % r.length;
  const next = edge(r, j);
  const k = e.dir[0] * next.out[0] + e.dir[1] * next.out[1];
  return length >= MIN_WALL ? moveWall(r, j, (length - e.len) * k) : null;
}

export const translate = (r: Pt[], dx: number, dy: number): Pt[] => r.map(([x, y]) => [x + dx, y + dy]);

// --- areas and distance rule (clipper) --------------------------------------

const PREC = 4;
const toPaths = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));
const fromPaths = (ps: PathsD): Pt[][] => ps.map((p) => p.map(({ x, y }): Pt => [x, y]));

export const overlapArea = (a: Pt[][], b: Pt[][]): number =>
  Math.abs(areaPathsD(intersectD(toPaths(a), toPaths(b), FillRule.NonZero, PREC)));

/** Area (m²) of `r` lying outside `region`. */
export const areaOutside = (r: Pt[], region: Pt[][]): number =>
  Math.abs(areaPathsD(differenceD(toPaths([r]), toPaths(region), FillRule.NonZero, PREC)));

/** Same for several outlines with their courtyards; parts drawn twice count once. */
export const areaOutsideAll = (rings: Pt[][], region: Pt[][]): number =>
  Math.abs(areaPathsD(differenceD(toPaths(rings), toPaths(region), FillRule.NonZero, PREC)));

/** Area covered by outlines with their courtyards, parts drawn twice counted once. */
export const unionArea = (rings: Pt[][]): number => areaOutsideAll(rings, []);

/** Do two rings' walls cross? (touching is not crossing) */
export const ringsCross = (a: Pt[], b: Pt[]): boolean =>
  a.some((p, i) => b.some((q, j) => crosses(p, a[(i + 1) % a.length], q, b[(j + 1) % b.length])));

/** Drops repeated points and points in the middle of a straight wall. */
function tidy(r: Pt[]): Pt[] {
  let out = r;
  for (let again = true; again && out.length > 3; ) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length];
      const b = out[i];
      const c = out[(i + 1) % out.length];
      const ac = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const off = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / (ac || 1);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.01 || off < 0.005) {
        out = out.filter((_, k) => k !== i);
        again = true;
        break;
      }
    }
  }
  return out;
}

/** What is left of an outline and its courtyards once `cut` is removed. Slivers under 0.5 m² are dropped. */
export function subtract(rings: Pt[][], cut: Pt[][]): { outline: Pt[]; holes: Pt[][] }[] {
  const left = fromPaths(differenceD(toPaths(rings), toPaths(cut), FillRule.NonZero, PREC)).map(tidy).filter((r) => r.length >= 3 && Math.abs(signedArea(r)) >= 0.5);
  const pieces = left.filter((r) => signedArea(r) > 0).map((outline) => ({ outline, holes: [] as Pt[][] })).sort((a, b) => signedArea(a.outline) - signedArea(b.outline));
  for (const h of left.filter((r) => signedArea(r) < 0)) pieces.find((p) => inside(h[0], p.outline))?.holes.push(h);
  return pieces;
}

export function inside([x, y]: Pt, r: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j];
    const [bx, by] = r[i];
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd;
  }
  return odd;
}

export const pathsArea = (ps: Pt[][]): number => Math.abs(areaPathsD(toPaths(ps)));

/** The labelled TEST CASE, not a PLU rule: L ≥ H/2, at least 3 m. */
export const testSetback = (H: number): number => Math.max(3, H / 2);

/** Parcel minus everything closer than `d` metres to the chosen sides. */
export function setbackRegion(parcel: Pt[], sides: number[], d: number): Pt[][] {
  if (!sides.length) return [parcel];
  const lines = toPaths(sides.filter((i) => i < parcel.length).map((i) => [parcel[i], parcel[(i + 1) % parcel.length]]));
  const strips = inflatePathsD(lines, d, JoinType.Round, EndType.Round, 2, PREC, 0.002);
  return fromPaths(differenceD(toPaths([parcel]), strips, FillRule.NonZero, PREC));
}

/** A starting rectangle, parallel to the parcel's longest side, that fits inside. */
export function startOutline(parcel: Pt[]): Pt[] {
  let best = 0;
  for (let i = 1; i < parcel.length; i++) if (edge(parcel, i).len > edge(parcel, best).len) best = i;
  const { dir: u, out } = edge(parcel, best);
  const v: Pt = [-out[0], -out[1]];
  const along = parcel.map((p) => p[0] * u[0] + p[1] * u[1]);
  const across = parcel.map((p) => p[0] * v[0] + p[1] * v[1]);
  const [a0, a1, b0, b1] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
  const at = (s: number, t: number): Pt => [s * u[0] + t * v[0], s * u[1] + t * v[1]];
  for (let k = 0.7; k > 0.05; k -= 0.05) {
    const w = (a1 - a0) * k;
    const h = (b1 - b0) * k;
    let found: Pt[] | null = null;
    let away = Infinity;
    for (let i = 0; i <= 10; i++) {
      for (let j = 0; j <= 10; j++) {
        const s = a0 + ((a1 - a0 - w) * i) / 10;
        const t = b0 + ((b1 - b0 - h) * j) / 10;
        const r = [at(s, t), at(s + w, t), at(s + w, t + h), at(s, t + h)];
        const off = Math.hypot(i - 5, j - 5);
        if (off < away && isValid(r) && areaOutside(r, [parcel]) < 0.001) {
          found = r;
          away = off;
        }
      }
    }
    if (found) return found;
  }
  return parcel;
}

export const intersectRings = (a: Pt[][], b: Pt[][]): Pt[][] => fromPaths(intersectD(toPaths(a), toPaths(b), FillRule.NonZero, PREC));
export const subtractRings = (a: Pt[][], b: Pt[][]): Pt[][] => fromPaths(differenceD(toPaths(a), toPaths(b), FillRule.NonZero, PREC));
/** Rings made one, then pushed out by `d` metres (in when negative) with square corners: courtyards shrink, and close when they are too narrow. */
export function growRings(rings: Pt[][], d: number): Pt[][] {
  const one = differenceD(toPaths(rings), [], FillRule.NonZero, PREC);
  return fromPaths(d ? inflatePathsD(one, d, JoinType.Miter, EndType.Polygon, 2, PREC) : one);
}

/** Outlines pushed out by `d` metres with square corners; parts that then touch become one. */
export function widen(rings: Pt[][], d: number): Pt[][] {
  const paths: PathsD = rings.map((r) => r.map(([x, y]) => ({ x, y })));
  return inflatePathsD(paths, d, JoinType.Miter, EndType.Polygon, 2, PREC)
    .map((p) => p.map(({ x, y }): Pt => [x, y]))
    .filter((r) => r.length >= 3 && signedArea(r) > 0);
}
