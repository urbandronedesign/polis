/**
 * A closed solid with flat faces, for the « Forme » mode (design/shape-editing-plan.md). The project keeps it as shaped.ts writes it.
 * Every operation takes a solid and returns a new one, or says in words why it cannot. Pure: no screen.
 * x = east, y = north, z = metres above the building's lowest floor.
 */

import { ShapeUtils } from 'three/src/extras/ShapeUtils.js';
import { Vector2 } from 'three/src/math/Vector2.js';
import type { Block } from '../blocks';
import type { Pt } from '../frame';

export type P3 = [number, number, number];
/** Rings of vertex numbers: the outside counter-clockwise seen from outside the solid, then its openings the other way round. */
export type Face = number[][];
export interface Solid {
  v: P3[];
  f: Face[];
  /** Edges made by a fold, not by the person: shown only while the two sides differ, never picked. */
  folds: Set<string>;
}

/** A face is flat when no corner is further than this from its plane (m). */
export const FLAT = 0.001;
/** Nearer than this, two points are one (m). */
export const ONE = 0.01;
const ON = 1e-6;

export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: P3) => Math.hypot(...a);
export const unit = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: P3, b: P3, t: number): P3 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
export const middle = (l: P3[]): P3 => { const s = l.reduce((a, b): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0]); return [s[0] / l.length, s[1] / l.length, s[2] / l.length]; };

export const edgeKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
export const endsOf = (key: string) => key.split('-').map(Number) as [number, number];

export function solidOf(b: Block): Solid {
  const v: P3[] = [];
  const f: Face[] = [];
  const [z0, z1] = [b.from, Math.round((b.from + b.levels * b.floorH) * 1000) / 1000];
  const low: number[][] = [];
  const high: number[][] = [];
  for (const r of [b.outline, ...b.holes]) {
    const at = v.length;
    const n = r.length;
    r.forEach(([x, y]) => v.push([x, y, z0]));
    r.forEach(([x, y]) => v.push([x, y, z1]));
    low.push(r.map((_, i) => at + n - 1 - i));
    high.push(r.map((_, i) => at + n + i));
    r.forEach((_, i) => { const j = (i + 1) % n; f.push([[at + i, at + j, at + n + j, at + n + i]]); });
  }
  f.push(high, low);
  return { v, f, folds: new Set() };
}

/** Unit normal by Newell's method: right for any flat polygon, near enough for one that is not quite. */
export function normalOf(v: P3[], ring: number[]): P3 {
  const n: P3 = [0, 0, 0];
  ring.forEach((a, i) => {
    const [p, q] = [v[a], v[ring[(i + 1) % ring.length]]];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  return unit(n);
}
export const isFlat = (v: P3[], face: Face): boolean => {
  const n = normalOf(v, face[0]);
  const c = middle(face[0].map((i) => v[i]));
  return face.every((r) => r.every((i) => Math.abs(dot(sub(v[i], c), n)) <= FLAT));
};

/** Two axes in the plane of a face; counter-clockwise seen from outside stays counter-clockwise. */
export function plane(n: P3): (p: P3) => Pt {
  const u = unit(Math.abs(n[2]) < 0.9 ? cross([0, 0, 1], n) : cross([0, 1, 0], n));
  const w = cross(n, u);
  return (p) => [dot(p, u), dot(p, w)];
}
export const area2 = (r: Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const holds = (rings: Pt[][], [x, y]: Pt) => {
  let odd = false;
  for (const r of rings) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  });
  return odd;
};

/** Triangles of a face, turned as the face is. `n`: the plane it is laid on, its own when not given. */
export function triangles(v: P3[], face: Face, n = normalOf(v, face[0])): [number, number, number][] {
  if (face.length === 1 && face[0].length === 3) return [face[0] as [number, number, number]];
  const to = plane(n);
  const flat = face.map((r) => r.map((i) => to(v[i])));
  const all = face.flat();
  const pts = flat.flat();
  const v2 = (r: Pt[]) => r.map(([x, y]) => new Vector2(x, y));
  const got = flipped(whole(ShapeUtils.triangulateShape(v2(flat[0]), flat.slice(1).map(v2)), pts, face.length - 1), pts);
  // They all turn the same way: asked of the whole, for a very thin one has no sure sign.
  const back = got.reduce((s, t) => s + area2(t.map((k) => pts[k])), 0) < 0;
  return got.map((t): [number, number, number] =>
    (back ? [all[t[0]], all[t[2]], all[t[1]]] : [all[t[0]], all[t[1]], all[t[2]]]));
}
/** three leaves out corners that stand on a line between two others: the triangles beside them are parted there, or the solid would leak. */
function whole(list: number[][], pts: Pt[], holes: number): number[][] {
  if (list.length >= pts.length + 2 * holes - 2) return list;
  const inside = (p: Pt, a: Pt, b: Pt) => {
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(x, y) || 1;
    const t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / l;
    return t > 1e-6 && t < l - 1e-6 && Math.abs((p[0] - a[0]) * y - (p[1] - a[1]) * x) / l < 1e-6;
  };
  const out: number[][] = [];
  const todo = [...list];
  for (let t = todo.pop(); t; t = todo.pop()) {
    let cut = false;
    for (let i = 0; i < 3 && !cut; i++) {
      const [a, b, c] = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
      const k = pts.findIndex((p, n) => n !== a && n !== b && n !== c && inside(p, pts[a], pts[b]));
      if (k >= 0) { todo.push([a, k, c], [k, b, c]); cut = true; }
    }
    if (!cut) out.push(t);
  }
  return out;
}

/**
 * A corner on a straight side, a millionth of a metre off it once rounded, may get a triangle of no surface. The face beside does the
 * same, and the two lie one upon the other. Such a triangle is shared with the one on its long side instead.
 */
function flipped(list: number[][], pts: Pt[]): number[][] {
  const out = [...list];
  for (let guard = 3 * out.length; guard > 0; guard--) {
    let done = true;
    for (let n = 0; n < out.length && done; n++) for (let i = 0; i < 3; i++) {
      const [a, m, b] = [out[n][i], out[n][(i + 1) % 3], out[n][(i + 2) % 3]];
      const [x, y, p, q] = [pts[b][0] - pts[a][0], pts[b][1] - pts[a][1], pts[m][0] - pts[a][0], pts[m][1] - pts[a][1]];
      const l = Math.hypot(x, y);
      const t = (p * x + q * y) / l;
      if (!(t > 1e-6 && t < l - 1e-6 && Math.abs(p * y - q * x) / l < 3e-5)) continue;
      const k = out.findIndex((o, z) => z !== n && [0, 1, 2].some((e) => o[e] === a && o[(e + 1) % 3] === b));
      if (k < 0) continue;
      const c = out[k].find((o) => o !== a && o !== b)!;
      out[n] = [a, m, c];
      out[k] = [m, b, c];
      done = false;
      break;
    }
    if (done) break;
  }
  return out;
}

/** The two faces of every edge. In a closed solid there are always two. */
export function edgesOf(s: Solid): Map<string, number[]> {
  const out = new Map<string, number[]>();
  s.f.forEach((face, k) => face.forEach((r) => r.forEach((a, i) => {
    const key = edgeKey(a, r[(i + 1) % r.length]);
    const l = out.get(key);
    if (l) l.push(k); else out.set(key, [k]);
  })));
  return out;
}
/** Edges that people see: a fold between two faces that are level with each other is none. */
export function seenEdges(s: Solid, all = edgesOf(s)): string[] {
  return [...all].filter(([key, [a, b]]) => !s.folds.has(key) || (b !== undefined && dot(normalOf(s.v, s.f[a][0]), normalOf(s.v, s.f[b][0])) < 1 - 1e-7)).map(([key]) => key);
}

export const volumeOf = (s: Solid): number =>
  s.f.reduce((sum, face) => sum + triangles(s.v, face).reduce((t, [a, b, c]) => t + dot(s.v[a], cross(s.v[b], s.v[c])) / 6, 0), 0);

export const topAbove = (s: Solid): number => Math.max(...s.f.flatMap((f) => f[0].map((i) => s.v[i][2])));

// --- moving, with folds --------------------------------------------------------

/** Is the straight line between two corners of a ring inside it, touching nothing? */
function clear(r: Pt[], i: number, j: number): boolean {
  const [a, b] = [r[i], r[j]];
  const side = (p: Pt, q: Pt, x: Pt) => (q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0]);
  for (let k = 0; k < r.length; k++) {
    const m = (k + 1) % r.length;
    if (k === i || k === j || m === i || m === j) continue;
    const [p, q] = [r[k], r[m]];
    if (side(a, b, p) * side(a, b, q) <= 0 && side(p, q, a) * side(p, q, b) <= 0) return false;
  }
  return holds([r], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
}

/**
 * A face whose corners no longer lie in one plane, in flat pieces. What did not move stays one piece when it can;
 * else the face is cut in triangles, on the plane it had before.
 */
function fold(before: P3[], after: P3[], face: Face, moved: (i: number) => boolean): Face[] {
  const n = normalOf(before, face[0]);
  const to = plane(n);
  if (face.length === 1) {
    const pieces: Face[] = [];
    let ring = face[0];
    for (let guard = 0; guard < 50; guard++) {
      const m = ring.length;
      const start = ring.findIndex((a, i) => moved(a) && !moved(ring[(i + m - 1) % m]));
      if (start < 0 || isFlat(after, [ring])) break;
      let k = 1;
      while (moved(ring[(start + k) % m])) k++;
      const [p, q] = [(start + m - 1) % m, (start + k) % m];
      if (m - k < 3 || !clear(ring.map((i) => to(before[i])), p, q)) break;
      const run = Array.from({ length: k + 2 }, (_, i) => ring[(p + i) % m]);
      // A corner on a straight side: its piece had no surface, and would lie on the face beside it.
      if (area2(run.map((i) => to(before[i]))) < 1e-4) break;
      pieces.push([run]);
      ring = ring.filter((i) => !run.slice(1, -1).includes(i));
    }
    pieces.push([ring]);
    return pieces.flatMap((q) => (isFlat(after, q) ? [q] : triangles(before, q, n).map((t): Face => [[...t]])));
  }
  return triangles(before, face, n).map((t) => [[...t]]);
}

/**
 * Vertices put elsewhere by `to`. Faces that would twist fold. Always asked from the solid as it was when the gesture
 * began. Faces keep their numbers: the pieces of a folded one come last.
 */
export function change(s: Solid, picked: Iterable<number>, to: (p: P3) => P3): Solid {
  const v = [...s.v];
  const mine = new Set<number>();
  for (const i of picked) { const q = to(s.v[i]); if (len(sub(q, s.v[i])) > 1e-9) { v[i] = q; mine.add(i); } }
  if (!mine.size) return s;
  const folds = new Set(s.folds);
  const more: Face[] = [];
  const f = s.f.map((face) => {
    const all = face.flat();
    const some = all.filter((i) => mine.has(i)).length;
    if (!some || isFlat(v, face)) return face;
    const was = new Set(face.flatMap((r) => r.map((a, i) => edgeKey(a, r[(i + 1) % r.length]))));
    const [first, ...rest] = fold(s.v, v, face, (i) => mine.has(i));
    if (!first) return face; // without surface: `wrong` refuses it
    for (const q of [first, ...rest]) for (const r of q) r.forEach((a, i) => { const key = edgeKey(a, r[(i + 1) % r.length]); if (!was.has(key)) folds.add(key); });
    more.push(...rest);
    return first;
  });
  return { v, f: [...f, ...more], folds };
}

export const move = (s: Solid, picked: Iterable<number>, d: P3): Solid => change(s, picked, (p) => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]);
/** Round the line that goes through `c` along `u` (unit), counter-clockwise for someone who sees `u` come towards them. */
export function turner(c: P3, u: P3, degrees: number): (p: P3) => P3 {
  const a = (degrees * Math.PI) / 180;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  return (p) => {
    const r = sub(p, c);
    const [k, w] = [dot(r, u) * (1 - cos), cross(u, r)];
    return [0, 1, 2].map((i) => c[i] + r[i] * cos + w[i] * sin + u[i] * k) as P3;
  };
}
/** Away from `c`, `f` times as far: along `u` only, or every way when null. */
export const scaler = (c: P3, u: P3 | null, f: number) => (p: P3): P3 => {
  const r = sub(p, c);
  const k = u ? dot(r, u) * (f - 1) : 0;
  return [0, 1, 2].map((i) => (u ? p[i] + k * u[i] : c[i] + f * r[i])) as P3;
};

/** Two faces parted by folds only, once more in one plane, as one face; null when they must stay apart. */
function joined(s: Solid, a: Face, b: Face): { face: Face; gone: string[] } | null {
  const [na, nb] = [normalOf(s.v, a[0]), normalOf(s.v, b[0])];
  if (dot(na, nb) < 0.99) return null;
  const sides = (f: Face) => f.flatMap((r) => r.map((p, i): [number, number] => [p, r[(i + 1) % r.length]]));
  const [sa, sb] = [sides(a), sides(b)];
  const has = new Set(sa.map(([p, q]) => edgeKey(p, q)));
  const gone = sb.map(([p, q]) => edgeKey(p, q)).filter((k) => has.has(k));
  if (gone.some((k) => !s.folds.has(k))) return null;
  // The larger one says best how the plane lies.
  const size = (f: Face, n: P3) => { const to = plane(n); return area2(f[0].map((i) => to(s.v[i]))); };
  const n = size(a, na) > size(b, nb) ? na : nb;
  const all = [...a.flat(), ...b.flat()].map((i) => dot(s.v[i], n));
  if (Math.max(...all) - Math.min(...all) > FLAT) return null;
  const lost = new Set(gone);
  const next = new Map<number, number>();
  for (const [p, q] of [...sa, ...sb]) if (!lost.has(edgeKey(p, q))) { if (next.has(p)) return null; next.set(p, q); }
  const to = plane(n);
  const rings: number[][] = [];
  for (let from = next.keys().next().value; from !== undefined; from = next.keys().next().value) {
    const r: number[] = [];
    for (let i: number | undefined = from; i !== undefined && next.has(i);) { r.push(i); const q: number = next.get(i)!; next.delete(i); i = q; }
    if (r.length < 3) return null;
    rings.push(r);
  }
  const outer = rings.filter((r) => area2(r.map((i) => to(s.v[i]))) > 0);
  return outer.length === 1 ? { face: [outer[0], ...rings.filter((r) => r !== outer[0])], gone } : null;
}
/**
 * Without the folds that no longer fold anything: a roof put back level is one face again. `face` gives the new number
 * of a face. Edges drawn by the person always stay.
 */
export function tidy(s: Solid): { solid: Solid; face(k: number): number } {
  const f: (Face | null)[] = [...s.f];
  const now = { ...s, folds: new Set(s.folds) };
  const into = s.f.map((_, i) => i);
  const home = (k: number): number => (into[k] === k ? k : home(into[k]));
  const sides = edgesOf(s);
  for (let again = true; again;) {
    again = false;
    for (const key of [...now.folds]) {
      const [a, b] = (sides.get(key) ?? []).map(home);
      if (a === undefined || b === undefined || a === b) continue;
      const got = joined(now, f[a]!, f[b]!);
      if (!got) continue;
      f[a] = got.face;
      f[b] = null;
      into[b] = a;
      got.gone.forEach((k) => now.folds.delete(k));
      again = true;
    }
  }
  const rank = new Map<number, number>();
  f.forEach((face, k) => { if (face) rank.set(k, rank.size); });
  return { solid: rank.size === s.f.length ? s : { v: s.v, f: f.filter((x) => x !== null), folds: now.folds }, face: (k) => rank.get(home(k)) ?? k };
}

/** The other way to fold a face with four corners: along its other diagonal. Says why when it cannot. */
export function turnFold(s: Solid, key: string): { solid: Solid; edge: string } | string {
  const [i, j] = edgesOf(s).get(key) ?? [];
  if (!s.folds.has(key) || i === undefined || j === undefined) return 'Choisissez un pli : une arête que Polis a ajoutée.';
  if ([i, j].some((k) => s.f[k].length > 1 || s.f[k][0].length !== 3)) return 'Ce pli ne se change que sur une face à quatre coins.';
  const [a, b] = endsOf(key);
  const r = s.f[i][0];
  // From p to q in the first face, from q to p in the second.
  const [p, q] = r[(r.indexOf(a) + 1) % 3] === b ? [a, b] : [b, a];
  const other = (k: number) => s.f[k][0].find((x) => x !== a && x !== b)!;
  const [c, d] = [other(i), other(j)];
  const edge = edgeKey(c, d);
  if (edgesOf(s).has(edge)) return 'Ces deux coins sont déjà reliés.';
  const f = [...s.f];
  f[i] = [[c, p, d]];
  f[j] = [[d, q, c]];
  const folds = new Set(s.folds);
  folds.delete(key);
  return { solid: { v: s.v, f, folds: folds.add(edge) }, edge };
}

// --- what cannot be built ------------------------------------------------------

/** Does a segment go through a triangle, away from its border? */
function pierces(p: P3, q: P3, a: P3, b: P3, c: P3): boolean {
  const d = sub(q, p);
  const [e1, e2] = [sub(b, a), sub(c, a)];
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (Math.abs(det) < 1e-9) return false;
  const s = sub(p, a);
  const u = dot(s, h) / det;
  const k = cross(s, e1);
  const w = dot(d, k) / det;
  const t = dot(e2, k) / det;
  return u > ON && w > ON && u + w < 1 - ON && t > ON && t < 1 - ON;
}

/** Nearer than this, two sides of a face touch (m). */
const TOUCH = 1e-4;
/** A face laid flat: its sides meet at their ends only, and its openings lie inside it, apart from each other. */
export function badFace(v: P3[], face: Face): string | null {
  const n = normalOf(v, face[0]);
  const to = plane(n);
  const rs = face.map((r) => r.map((i) => to(v[i])));
  if (!(area2(rs[0]) > 1e-5)) return 'Une face serait sans surface.';
  if (face.length === 1 && face[0].length === 3) return null;
  const CROSS = 'Une face se croiserait elle-même.';
  const sides = rs.flatMap((r, k) => r.map((a, i) => ({ k, i, m: r.length, a, b: r[(i + 1) % r.length] })));
  const near = (p: Pt, a: Pt, b: Pt) => {
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
    return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y) < TOUCH;
  };
  const turn = (a: Pt, b: Pt, p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  /** Clearly on either side: two sides on one line, far apart, are neither. */
  const parts = (a: Pt, b: Pt, p: Pt, q: Pt) => { const e = 1e-7 * Math.hypot(b[0] - a[0], b[1] - a[1]); const [x, y] = [turn(a, b, p), turn(a, b, q)]; return (x > e && y < -e) || (x < -e && y > e); };
  for (let i = 0; i < sides.length; i++) for (let j = i + 1; j < sides.length; j++) {
    const [p, q] = [sides[i], sides[j]];
    const next = p.k === q.k && (q.i === p.i + 1 || (p.i === 0 && q.i === q.m - 1));
    if (next) {
      // Back along itself?
      const [first, then] = q.i === p.i + 1 ? [p, q] : [q, p];
      if (near(then.b, first.a, first.b) || near(first.a, then.a, then.b)) return CROSS;
    } else if (near(p.a, q.a, q.b) || near(p.b, q.a, q.b) || near(q.a, p.a, p.b) || near(q.b, p.a, p.b)
      || (parts(p.a, p.b, q.a, q.b) && parts(q.a, q.b, p.a, p.b))) return CROSS;
  }
  const holes = rs.slice(1);
  return holes.some((h, i) => !(area2(h) < 0) || !holds([rs[0]], h[0]) || holes.some((o, j) => j !== i && holds([o], h[0]))) ? 'Une cour sortirait de sa face.' : null;
}

/** Why this shape cannot be kept; null when it can. `floor`: as low as it may go. Asked when the hand lets go: it looks at every pair of triangles. */
export function wrong(s: Solid, floor = 0): string | null {
  if (s.v.some((p) => !p.every(Number.isFinite))) return 'Forme impossible.';
  if (s.v.some((p) => p[2] < floor - FLAT)) return 'La forme descendrait sous le sol.';
  const all = edgesOf(s);
  if ([...all.values()].some((l) => l.length !== 2)) return 'La forme ne serait plus fermée.';
  for (const key of all.keys()) { const [a, b] = endsOf(key); if (len(sub(s.v[a], s.v[b])) < ONE) return 'Deux sommets seraient au même endroit.'; }
  for (const face of s.f) { const no = badFace(s.v, face); if (no) return no; }
  if (!(volumeOf(s) > 0.01)) return 'La forme serait retournée ou sans épaisseur.';
  const tri = s.f.flatMap((face) => triangles(s.v, face)).map((t) => {
    const p = t.map((i) => s.v[i]);
    return { t, p, lo: [0, 1, 2].map((k) => Math.min(...p.map((x) => x[k]))), hi: [0, 1, 2].map((k) => Math.max(...p.map((x) => x[k]))) };
  });
  // A side of a triangle met twice: an edge lies along the inside of a face.
  const ways = new Set(tri.flatMap(({ t }) => t.map((a, i) => `${a}>${t[(i + 1) % 3]}`)));
  if (ways.size !== 3 * tri.length || [...ways].some((w) => !ways.has(w.split('>').reverse().join('>')))) return 'La forme se toucherait elle-même.';
  for (let i = 0; i < tri.length; i++) for (let j = i + 1; j < tri.length; j++) {
    const [a, b] = [tri[i], tri[j]];
    if ([0, 1, 2].some((k) => a.hi[k] < b.lo[k] - ON || b.hi[k] < a.lo[k] - ON)) continue;
    if (cuts(a, b) || cuts(b, a)) return 'La forme se croiserait.';
    if (layered(a.p, b.p)) return 'Deux faces seraient l’une sur l’autre.';
  }
  return null;
}
/** Two triangles in one plane that cover the same ground. */
function layered(a: P3[], b: P3[]): boolean {
  const n = cross(sub(a[1], a[0]), sub(a[2], a[0]));
  const l = len(n);
  if (l < 1e-6 || b.some((p) => Math.abs(dot(sub(p, a[0]), n)) > TOUCH * l)) return false;
  const u = unit(n);
  // They do unless a side of one of them has the other all on its far side.
  const beyond = (p: P3[], q: P3[]) => p.some((c, i) => {
    const out = unit(cross(sub(p[(i + 1) % 3], c), u));
    const s = dot(sub(p[(i + 2) % 3], c), out) > 0 ? -1 : 1;
    return q.every((x) => s * dot(sub(x, c), out) > -5 * TOUCH);
  });
  return !beyond(a, b) && !beyond(b, a);
}
function cuts(a: { t: number[]; p: P3[] }, b: { t: number[]; p: P3[] }): boolean {
  return [0, 1, 2].some((i) => {
    const [x, y] = [i, (i + 1) % 3];
    return !(b.t.includes(a.t[x]) || b.t.includes(a.t[y])) && pierces(a.p[x], a.p[y], b.p[0], b.p[1], b.p[2]);
  });
}

// --- cutting around ------------------------------------------------------------

export interface Cut { solid: Solid; /** The new edges. */ edges: string[] }

/**
 * The cut that goes round the solid from a point of an edge, as Blender's loop does on a box: level when the edge
 * stands, else upright and square to it. Only the ring that passes by this point, unless a face has an opening:
 * then the whole plane, or the face would be slit without being parted.
 */
export function cutPlane(s: Solid, key: string, t: number): { at: P3; n: P3 } {
  const [a, b] = endsOf(key).map((i) => s.v[i]);
  const d = unit(sub(b, a));
  return { at: lerp(a, b, t), n: Math.abs(d[2]) > Math.SQRT1_2 ? [0, 0, 1] : unit([d[0], d[1], 0]) };
}

/** Pieces of the ring: pairs of points « a vertex » or « on an edge », with the face each one crosses. */
type Mark = string; // 'v12', or 'e3-8'
interface Piece { face: number; a: Mark; b: Mark }

function pieces(s: Solid, at: P3, n: P3): { off: number[]; list: Piece[]; along: [Mark, Mark][]; place(m: Mark): P3 } {
  const off = s.v.map((p) => { const d = dot(sub(p, at), n); return Math.abs(d) < 1e-4 ? 0 : d; });
  const place = (m: Mark): P3 => {
    if (m[0] === 'v') return s.v[Number(m.slice(1))];
    const [a, b] = endsOf(m.slice(1));
    return lerp(s.v[a], s.v[b], off[a] / (off[a] - off[b]));
  };
  const list: Piece[] = [];
  const along: [Mark, Mark][] = [];
  s.f.forEach((face, k) => {
    const fn = normalOf(s.v, face[0]);
    const way = cross(n, fn);
    const marks = new Set<Mark>();
    const beside = new Set<string>();
    for (const r of face) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      if (off[a] === 0) marks.add(`v${a}`);
      if (off[a] === 0 && off[b] === 0) { beside.add(`v${a}|v${b}`).add(`v${b}|v${a}`); along.push([`v${a}`, `v${b}`]); }
      if (off[a] * off[b] < 0) marks.add(`e${edgeKey(a, b)}`);
    });
    if (marks.size < 2 || len(way) < 1e-6) return;
    const to = plane(fn);
    const rings = face.map((r) => r.map((i) => to(s.v[i])));
    const row = [...marks].map((m) => ({ m, k: dot(place(m), way) })).sort((x, y) => x.k - y.k);
    for (let i = 1; i < row.length; i++) {
      const [a, b] = [row[i - 1].m, row[i].m];
      if (!beside.has(`${a}|${b}`) && holds(rings, to(lerp(place(a), place(b), 0.5)))) list.push({ face: k, a, b });
    }
  });
  return { off, list, along, place };
}

/** The pieces of one ring, from one of its points. */
function ringFrom(s: Solid, got: ReturnType<typeof pieces>, start: Mark): Piece[] {
  const next = new Map<Mark, Mark[]>();
  const join = (a: Mark, b: Mark) => { (next.get(a) ?? next.set(a, []).get(a)!).push(b); (next.get(b) ?? next.set(b, []).get(b)!).push(a); };
  for (const p of got.list) join(p.a, p.b);
  for (const [a, b] of got.along) join(a, b);
  const seen = new Set([start]);
  const queue = [start];
  for (let m = queue.pop(); m; m = queue.pop()) for (const o of next.get(m) ?? []) if (!seen.has(o)) { seen.add(o); queue.push(o); }
  const mine = got.list.filter((p) => seen.has(p.a));
  return mine.some((p) => s.f[p.face].length > 1) ? got.list : mine;
}

/** The line a cut would draw, to show it before it is made. */
export function cutLines(s: Solid, key: string, t: number): [P3, P3][] {
  const { at, n } = cutPlane(s, key, t);
  const got = pieces(s, at, n);
  return ringFrom(s, got, `e${key}`).map((p) => [got.place(p.a), got.place(p.b)]);
}

export function loopCut(s: Solid, key: string, t: number): Cut | string {
  const { at, n } = cutPlane(s, key, t);
  const got = pieces(s, at, n);
  const ring = ringFrom(s, got, `e${key}`);
  return ring.length < 3 ? 'La coupe ne fait pas le tour ici : essayez une autre arête.' : cutAt(s, got, ring);
}
/** The whole solid cut by a plane, every part of it that the plane meets. */
export function planeCut(s: Solid, at: P3, n: P3): Cut | string {
  const got = pieces(s, at, n);
  if (!got.list.length) return 'Le plan ne coupe rien ici.';
  const cut = cutAt(s, got, got.list);
  if (typeof cut === 'string') return cut;
  // Edges that lay in the plane already, with the solid on both sides of it, are part of the way round.
  const { v, f } = cut.solid;
  const side = new Map<string, number[]>();
  for (const face of f) {
    const fn = normalOf(v, face[0]);
    for (const r of face) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      if ([a, b].some((k) => Math.abs(dot(sub(v[k], at), n)) > 1e-4)) return;
      const key = edgeKey(a, b);
      // A face that lies in the plane goes with the solid behind it: the inner corner of an L.
      const into = dot(cross(fn, unit(sub(v[b], v[a]))), n);
      side.set(key, [...side.get(key) ?? [], Math.abs(into) < 1e-6 ? -dot(fn, n) : into]);
    });
  }
  const more = [...side].filter(([, [a, b]]) => a * b < -1e-12).map(([k]) => k);
  return { ...cut, edges: [...new Set([...cut.edges, ...more])] };
}
export const planeLines = (s: Solid, at: P3, n: P3): [P3, P3][] => { const got = pieces(s, at, n); return got.list.map((p) => [got.place(p.a), got.place(p.b)]); };
/** One face parted by a plane; its neighbours only get the new corners. */
export function partFace(s: Solid, face: number, at: P3, n: P3): Cut | string {
  const got = pieces(s, at, n);
  return cutAt(s, got, got.list.filter((p) => p.face === face));
}
function cutAt(s: Solid, got: ReturnType<typeof pieces>, ring: Piece[]): Cut | string {
  const v = [...s.v];
  const number = new Map<Mark, number>();
  const born = new Map<string, number>();
  for (const m of ring.flatMap((p) => [p.a, p.b])) {
    if (number.has(m)) continue;
    if (m[0] === 'v') { number.set(m, Number(m.slice(1))); continue; }
    const p = got.place(m);
    if (endsOf(m.slice(1)).some((i) => len(sub(s.v[i], p)) < ONE)) return 'Trop près d’un sommet.';
    born.set(m.slice(1), v.length);
    number.set(m, v.length);
    v.push(p);
  }
  const folds = new Set(s.folds);
  for (const [key, m] of born) if (folds.delete(key)) for (const e of endsOf(key)) folds.add(edgeKey(e, m));
  const edges: string[] = [];
  const f: Face[] = [];
  const more: Face[] = [];
  s.f.forEach((face, k) => {
    const rings = face.map((r) => r.flatMap((a, i) => { const m = born.get(edgeKey(a, r[(i + 1) % r.length])); return m === undefined ? [a] : [a, m]; }));
    const lines = ring.filter((p) => p.face === k).map((p): [number, number] => [number.get(p.a)!, number.get(p.b)!]);
    if (!lines.length) return void f.push(rings);
    edges.push(...lines.map(([a, b]) => edgeKey(a, b)));
    const [first, ...rest] = part(v, rings, lines);
    f.push(first);
    more.push(...rest);
  });
  return { solid: { v, f: [...f, ...more], folds }, edges };
}

/** A face parted along lines between points of its rings: each piece is walked round, always turning as far left as it can. */
export function part(v: P3[], face: Face, lines: [number, number][]): Face[] {
  const to = plane(normalOf(v, face[0]));
  const at = (i: number) => to(v[i]);
  const out = new Map<number, number[]>();
  const add = (a: number, b: number) => { (out.get(a) ?? out.set(a, []).get(a)!).push(b); };
  for (const r of face) r.forEach((a, i) => add(a, r[(i + 1) % r.length]));
  for (const [a, b] of lines) { add(a, b); add(b, a); }
  const walked = new Set<string>();
  const loops: number[][] = [];
  for (const [a, l] of out) for (const b of l) {
    if (walked.has(`${a}>${b}`)) continue;
    const r: number[] = [];
    let [from, now] = [a, b];
    while (!walked.has(`${from}>${now}`)) {
      walked.add(`${from}>${now}`);
      r.push(from);
      const [p, q] = [at(from), at(now)];
      const back = Math.atan2(p[1] - q[1], p[0] - q[0]);
      // Clockwise from where we come: the first way out keeps the piece on our left.
      const turn = (c: number) => { const x = at(c); const g = (back - Math.atan2(x[1] - q[1], x[0] - q[0]) + 4 * Math.PI) % (2 * Math.PI); return g < 1e-9 ? 2 * Math.PI : g; };
      const next = out.get(now)!.reduce((best, c) => (turn(c) < turn(best) ? c : best));
      [from, now] = [now, next];
    }
    loops.push(r);
  }
  const flat = loops.map((r) => r.map(at));
  const outer = loops.map((r, i) => ({ r, i })).filter(({ i }) => area2(flat[i]) > 0);
  const pieces: Face[] = outer.map(({ r }) => [r]);
  loops.forEach((r, i) => {
    if (area2(flat[i]) > 0) return;
    const home = outer.map((o, k) => ({ k, a: area2(flat[o.i]), in: holds([flat[o.i]], flat[i][0]) })).filter((o) => o.in).sort((x, y) => x.a - y.a)[0];
    if (home) pieces[home.k].push(r);
  });
  return pieces;
}

// --- choosing by what an architect means ----------------------------------------

const LEVEL = 0.01;
/** Everything of the same kind that is as high as what is picked. */
export function sameHeight(s: Solid, kind: 'vertex' | 'edge', picked: Iterable<string>): string[] {
  const heights = [...picked].flatMap((k) => (kind === 'vertex' ? [s.v[Number(k)][2]] : endsOf(k).map((i) => s.v[i][2])));
  const at = (i: number) => heights.some((z) => Math.abs(z - s.v[i][2]) < LEVEL);
  if (kind === 'vertex') return s.v.flatMap((_, i) => (at(i) ? [String(i)] : []));
  return seenEdges(s).filter((k) => { const [a, b] = endsOf(k); return at(a) && at(b) && Math.abs(s.v[a][2] - s.v[b][2]) < LEVEL; });
}

/** The loop of an edge: straight on where four edges meet, as in Blender; where nothing goes on, round the most level face beside it. */
export function loopOf(s: Solid, key: string): string[] {
  const faces = edgesOf(s);
  const seen = seenEdges(s, faces);
  const at = new Map<number, string[]>();
  for (const k of seen) for (const i of endsOf(k)) (at.get(i) ?? at.set(i, []).get(i)!).push(k);
  const out = new Set([key]);
  const queue: [string, number][] = endsOf(key).map((i) => [key, i]);
  for (let q = queue.pop(); q; q = queue.pop()) {
    const [k, i] = q;
    const around = at.get(i) ?? [];
    if (around.length !== 4) continue;
    const next = around.find((o) => o !== k && !faces.get(o)!.some((f) => faces.get(k)!.includes(f)));
    if (!next || out.has(next)) continue;
    out.add(next);
    queue.push([next, endsOf(next).find((j) => j !== i)!]);
  }
  if (out.size > 1) return [...out];
  const [face] = faces.get(key)!.map((f) => ({ f, up: Math.abs(normalOf(s.v, s.f[f][0])[2]) })).sort((a, b) => b.up - a.up);
  const ring = s.f[face.f].find((r) => r.some((a, i) => edgeKey(a, r[(i + 1) % r.length]) === key))!;
  const known = new Set(seen);
  return ring.map((a, i) => edgeKey(a, ring[(i + 1) % ring.length])).filter((k) => known.has(k));
}
