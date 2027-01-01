/**
 * The free shape of a volume, made with « Forme », as the project keeps it.
 *
 * A shape is written with the volume it was made on (`on`). Moving, turning or stretching the volume changes its outline only:
 * the way from the one outline to the other is found again here, and the shape follows it. When there is no such way (a corner
 * moved, a floor added, a piece cut off), the shape no longer fits: `refusal` (blocks.ts) then refuses the change, in words.
 * So a shape is never left behind, and never lost without a word. Pure, no page: the library's server reads projects too.
 */

import type { Block } from './blocks';
import { endsOf, edgesOf, normalOf, seenEdges, topAbove, triangles, volumeOf, type Face, type P3, type Solid } from './forme/solid';
import { signedArea, type Pt } from './frame';
import { overlapArea, subtract } from './shape';

export interface Shape {
  /** x, y as when it was made; z in metres above the volume's own foot. */
  v: P3[];
  f: Face[];
  /** Edges made by a fold (solid.ts). */
  folds: string[];
  /** The volume it was made on. */
  on: { outline: Pt[]; holes: Pt[][]; levels: number; floorH: number };
}

/** Of one shape. `far`: of any of its coordinates (m), as a file may hold them. */
export const SHAPE_MAX = { corners: 600, turns: 4000, far: 5000 } as const;
export const SHAPE_KEPT = 'Ce volume a une forme libre : déplacez-le, tournez-le ou étirez-le. Pour le reste, choisissez d’abord « Revenir au volume simple ».';

const rings = (b: Pick<Block, 'outline' | 'holes'>): Pt[][] => [b.outline, ...b.holes];
/** Nearer than this, a corner is where it should be (m). */
const NEAR = 0.005;

/** From the outline the shape was made on to the one the volume has now; null when it is no longer the same volume. */
function way({ on }: Shape, b: Block): ((p: Pt) => Pt) | null {
  if (b.levels !== on.levels || Math.abs(b.floorH - on.floorH) > 1e-6) return null;
  const [was, now] = [rings(on), rings(b)];
  if (was.length !== now.length || was.some((r, i) => r.length !== now[i].length)) return null;
  const [p, q] = [was.flat(), now.flat()];
  if (p.every((a, i) => a[0] === q[i][0] && a[1] === q[i][1])) return (a) => a;
  // Three corners far apart settle it; all the others must agree.
  const off = (i: number, j: number) => Math.hypot(p[i][0] - p[j][0], p[i][1] - p[j][1]);
  const across = (i: number, j: number, k: number) => (p[j][0] - p[i][0]) * (p[k][1] - p[i][1]) - (p[j][1] - p[i][1]) * (p[k][0] - p[i][0]);
  const best = (f: (i: number) => number) => p.reduce((m, _, i) => (f(i) > f(m) ? i : m), 0);
  const j = best((i) => off(0, i));
  const k = best((i) => Math.abs(across(0, j, i)));
  const det = across(0, j, k);
  if (Math.abs(det) < 1e-6) return null;
  const [o, a, c] = [p[0], p[j], p[k]];
  const [e, x, y] = [q[0], q[j], q[k]];
  const go = (z: Pt): Pt => {
    const s = ((z[0] - o[0]) * (c[1] - o[1]) - (z[1] - o[1]) * (c[0] - o[0])) / det;
    const t = ((a[0] - o[0]) * (z[1] - o[1]) - (a[1] - o[1]) * (z[0] - o[0])) / det;
    return [e[0] + s * (x[0] - e[0]) + t * (y[0] - e[0]), e[1] + s * (x[1] - e[1]) + t * (y[1] - e[1])];
  };
  // Turned over, the faces would look inwards: a mirror writes the shape anew (`reshaped`).
  if ((x[0] - e[0]) * (y[1] - e[1]) - (x[1] - e[1]) * (y[0] - e[0]) > 0 !== det > 0) return null;
  return p.every((z, i) => { const g = go(z); return Math.hypot(g[0] - q[i][0], g[1] - q[i][1]) < NEAR; }) ? go : null;
}

const made = new WeakMap<Block, Solid | null>();
/** The shape where the volume stands now, z from ±0,00; null for a simple volume, or when it no longer fits. */
export function shapeOf(b: Block): Solid | null {
  if (!b.shape) return null;
  let s = made.get(b);
  if (s === undefined) {
    const go = way(b.shape, b);
    s = go && { v: b.shape.v.map(([x, y, z]): P3 => [...go([x, y]), z + b.from]), f: b.shape.f, folds: new Set(b.shape.folds) };
    made.set(b, s);
  }
  return s;
}
export const fits = (b: Block): boolean => !b.shape || !!shapeOf(b);

/** Hundredths of a millimetre: the file stays short, and flat faces stay flat. */
const fine = (v: number) => Math.round(v * 1e5) / 1e5 || 0;
/** The volume with this shape, z from ±0,00. Corners no face uses are left out. */
export function withShape(b: Block, s: Solid): Block {
  const used = [...new Set(s.f.flat(2))].sort((x, y) => x - y);
  const at = new Map(used.map((i, k) => [i, k]));
  const n = (i: number) => at.get(i)!;
  return {
    ...b, shape: {
      v: used.map((i): P3 => [fine(s.v[i][0]), fine(s.v[i][1]), fine(s.v[i][2] - b.from)]), f: s.f.map((f) => f.map((r) => r.map(n))),
      folds: [...s.folds].flatMap((k) => { const [x, y] = endsOf(k); return at.has(x) && at.has(y) ? [n(x) < n(y) ? `${n(x)}-${n(y)}` : `${n(y)}-${n(x)}`] : []; }),
      on: { outline: b.outline, holes: b.holes, levels: b.levels, floorH: b.floorH },
    },
  };
}
export const simple = ({ shape: _, ...b }: Block): Block => b;
/** `next` is `b` through `f`, turned over: what was outside must stay outside. */
export function mirrored(b: Block, next: Block, f: (p: Pt) => Pt): Block {
  const s = shapeOf(b);
  return s ? withShape(next, { ...s, v: s.v.map(([x, y, z]): P3 => [...f([x, y]), z]), f: s.f.map((q) => q.map((r) => [...r].reverse())) }) : next;
}
/** A piece of a volume. Its walls are others: which have windows is to be said again. And were it by chance as regular as the whole, the shape would be squeezed into it. */
export const torn = <T extends Pick<Block, 'shape' | 'bays'>>(b: T): T => (b.shape || b.bays ? { ...b, bays: undefined, ...(b.shape ? { shape: { ...b.shape, on: { ...b.shape.on, levels: 0 } } } : {}) } : b);

// --- what the drawings and the figures read -------------------------------------

const once = <T>(f: (b: Block, s: Solid) => T, plain: (b: Block) => T): ((b: Block) => T) => {
  const known = new WeakMap<Block, T>();
  return (b) => {
    const s = shapeOf(b);
    if (!s) return plain(b);
    let r = known.get(b);
    if (r === undefined) known.set(b, r = f(b, s));
    return r;
  };
};
const UP = 1e-4;
/** Seen from above, overhangs included. */
export const groundOf = once((_, s) => subtract(s.f.filter((f) => normalOf(s.v, f[0])[2] > UP).map((f) => f.map((r) => r.map((i): Pt => [s.v[i][0], s.v[i][1]]))).flat(), []).flatMap((p) => [p.outline, ...p.holes]), rings);

/**
 * Where a plane goes through the shape: outer rings counter-clockwise, openings clockwise, for someone who looks down `n`.
 * `to`: a point of space in the plane's own two axes.
 */
export function cutThrough(s: Solid, at: P3, n: P3, to: (p: P3) => Pt): Pt[][] {
  // A plane laid along a wall takes the whole wall, or none of it.
  const off = s.v.map((p) => { const d = (p[0] - at[0]) * n[0] + (p[1] - at[1]) * n[1] + (p[2] - at[2]) * n[2]; return Math.abs(d) < 1e-6 ? 0 : d; });
  const next = new Map<string, { to: string; p: Pt }>();
  const where = (a: number, b: number): { key: string; p: Pt } => {
    // The same way round whichever triangle asks: the same point.
    const [i, j] = a < b ? [a, b] : [b, a];
    const t = off[i] / (off[i] - off[j]);
    return { key: `${i}-${j}`, p: to([0, 1, 2].map((k) => s.v[i][k] + t * (s.v[j][k] - s.v[i][k])) as P3) };
  };
  for (const f of s.f) for (const t of triangles(s.v, f)) {
    let [up, down]: ({ key: string; p: Pt } | null)[] = [null, null];
    t.forEach((a, i) => {
      const b = t[(i + 1) % 3];
      if (off[a] < 0 && off[b] >= 0) up = where(a, b);
      if (off[a] >= 0 && off[b] < 0) down = where(a, b);
    });
    if (up && down) next.set((down as { key: string }).key, { to: (up as { key: string }).key, p: (down as { p: Pt }).p });
  }
  const out: Pt[][] = [];
  for (let k = next.keys().next().value; k !== undefined; k = next.keys().next().value) {
    const r: Pt[] = [];
    for (let e = next.get(k); e; e = next.get(k!)) { r.push(e.p); next.delete(k!); k = e.to; }
    const clean = straightened(r);
    if (clean.length > 2 && Math.abs(signedArea(clean)) > 1e-3) out.push(clean);
  }
  return out;
}
/** Without the points that lie on a straight line: where a triangle ends, not the shape. */
function straightened(r: Pt[]): Pt[] {
  const far = r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
  return far.filter((p, i) => {
    const [a, b] = [far[(i + far.length - 1) % far.length], far[(i + 1) % far.length]];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-4 * Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
}

const levels = once((b, s) => Array.from({ length: b.levels }, (_, k) => cutThrough(s, [0, 0, b.from + k * b.floorH + 0.01], [0, 0, 1], ([x, y]) => [x, y])), (b) => Array.from({ length: b.levels }, () => rings(b)));
/** Its floor number `k`, just above the slab. Empty when the shape is not there. */
export const floorRings = (b: Block, k: number): Pt[][] => levels(b)[k] ?? [];

/**
 * How many storeys a shape has now. One whose floor is nowhere left is gone. `upTo`: a level roof was pulled up to there, and brings
 * the storeys that fit under it. `lowered`: it was pushed down, and a last storey nobody can stand in goes too.
 */
export function storeysIn(b: Block, s: Solid, { upTo = -Infinity, lowered = false } = {}): number {
  let n = Math.max(b.levels, Math.min(100, Math.floor((upTo - b.from) / b.floorH + 1e-6)));
  const high = lowered ? Math.min(STAND, 0.6 * b.floorH) : 0.01;
  while (n > 1 && !across(s, b.from + (n - 1) * b.floorH + high).length) n--;
  return n;
}
/** Under this height, a floor is not lived in (m). */
const STAND = 1.8;
const across = (s: Solid, z: number) => cutThrough(s, [0, 0, z], [0, 0, 1], ([x, y]) => [x, y]);
const areaOf = (r: Pt[][]) => r.reduce((a, p) => a + signedArea(p), 0);
/** Is there a whole storey above the last one counted, at full height over half of its floor? A pitched roof has none. */
export const roomAbove = (b: Block, s: Solid): boolean => {
  const top = b.levels < 100 ? areaOf(across(s, b.from + (b.levels + 1) * b.floorH - 0.01)) : 0;
  return top > 0 && top >= 0.5 * areaOf(across(s, b.from + b.levels * b.floorH + 0.01));
};
/** How high a level roof is; null for any other face. */
export const roofLevel = (s: Solid, f: number): number | null => (normalOf(s.v, s.f[f][0])[2] > 0.999 ? s.v[s.f[f][0][0]][2] : null);
/** Does this volume stand on one of these roofs? */
export const standsOn = (s: Solid, o: Block, faces = s.f.map((_, i) => i)): boolean => faces.some((k) => {
  const z = roofLevel(s, k);
  return z !== null && Math.abs(z - o.from) < 0.02 && overlapArea(s.f[k].map((r) => r.map((i): Pt => [s.v[i][0], s.v[i][1]])), rings(o)) > 0.05;
});

/**
 * A piece cut out of a volume, as a volume: its own foot, its own outline, and the storeys it really holds. A volume
 * has one at least: an attic cut off on its own then counts. Null for a piece too thin to have a footprint.
 */
export function pieceOf(b: Block, s: Solid, id: number): Block | null {
  const zs = s.f.flat(2).map((i) => s.v[i][2]);
  const low = Math.min(...zs);
  const up = low > b.from + 0.02;
  const { roof: _roof, ground: _ground, fixed: _fixed, air: _air, shape: _shape, ...rest } = b;
  const from = up ? Math.round(low * 1000) / 1000 : b.from;
  const was = Math.max(1, b.levels - Math.floor((from - b.from + 0.01) / b.floorH));
  const most = Math.max(1, Math.min(was, Math.ceil((Math.max(...zs) - from) / b.floorH - 1e-6)));
  const next: Block = { ...rest, ...(!up && b.ground ? { ground: b.ground } : {}), ...(!up && b.fixed ? { fixed: b.fixed } : {}), ...(!up && b.air ? { air: b.air } : {}), id, from, levels: most };
  const seen = groundOf(withShape(next, s)).map((r) => r.map(([x, y]): Pt => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]));
  if (!seen.length) return null;
  const outline = seen.reduce((m, r) => (signedArea(r) > signedArea(m) ? r : m), seen[0]);
  const own = { ...next, outline, holes: seen.filter((r) => signedArea(r) < 0 && inRing(outline, r[0])) };
  const kept = { ...own, levels: storeysIn(own, s, { lowered: true }) };
  // Whole storeys with upright walls: a simple volume says as much, and more can be done with it.
  const high = kept.levels * kept.floorH;
  const plain = Math.abs(Math.max(...zs) - from - high) < 1e-3 && Math.abs(low - from) < 1e-3 && zs.every((z) => Math.min(Math.abs(z - low), Math.abs(z - from - high)) < 1e-3);
  return plain && Math.abs(volumeOf(s) - areaOf(rings(own)) * high) < 0.01 + 0.001 * high * rings(own).flat().reduce((n, p, i, l) => n + Math.hypot(p[0] - l[(i + 1) % l.length][0], p[1] - l[(i + 1) % l.length][1]), 0) ? kept : withShape(kept, s);
}
const inRing = (o: Pt[], [x, y]: Pt) => o.reduce((odd, a, i) => { const c = o[(i + 1) % o.length]; return (a[1] > y) !== (c[1] > y) && x < ((c[0] - a[0]) * (y - a[1])) / (c[1] - a[1]) + a[0] ? !odd : odd; }, false);

/** The floors counted, one upon the other (m²). */
export const floorArea = (b: Block): number => Array.from({ length: b.levels }, (_, k) => areaOf(floorRings(b, k))).reduce((x, y) => x + y, 0);

/** Everything built between two heights, seen from above: a wall that leans out over a limit does not slip through. */
export function slabRings(b: Block, z0: number, z1: number): Pt[][] {
  const s = shapeOf(b);
  if (!s) return rings(b);
  const half = (p: P3[], keep: (z: number) => number): P3[] => p.flatMap((a, i): P3[] => {
    const c = p[(i + 1) % p.length];
    const [u, v] = [keep(a[2]), keep(c[2])];
    const mid: P3[] = u > 0 !== v > 0 ? [[0, 1, 2].map((k) => a[k] + (u / (u - v)) * (c[k] - a[k])) as P3] : [];
    return u > 0 ? [a, ...mid] : mid;
  });
  const parts = s.f.flatMap((f) => triangles(s.v, f)).map((t) => half(half(t.map((i) => s.v[i]), (z) => z - z0 + 1e-9), (z) => z1 - z + 1e-9).map(([x, y]): Pt => [x, y]))
    .filter((r) => r.length > 2 && Math.abs(signedArea(r)) > 1e-4).map((r) => (signedArea(r) < 0 ? r.reverse() : r));
  return [...cutThrough(s, [0, 0, z0 + 0.01], [0, 0, 1], ([x, y]) => [x, y]), ...parts];
}

/** Highest point, from ±0,00; undefined for a simple volume. */
export const peakOf = (b: Block): number | undefined => { const s = shapeOf(b); return s ? topAbove(s) : undefined; };
/** Lowest point, from ±0,00: not always the foot of the volume. */
export const lowestOf = (b: Block): number => { const s = shapeOf(b); return s ? Math.min(...s.v.map((p) => p[2])) : b.from; };
/** The shortest edge as the volume stands now: a stretch squeezes the shape too. */
export const shortestOf = (b: Block): number => { const s = shapeOf(b); return s ? Math.min(...[...edgesOf(s).keys()].map((k) => { const [p, q] = endsOf(k).map((i) => s.v[i]); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); })) : Infinity; };

/** Outline, then openings, of each face; z from ±0,00. */
export const facesIn = (s: Solid): P3[][][] => s.f.map((f) => f.map((r) => r.map((i) => s.v[i])));
/** Edges seen from above, where two faces meet at an angle. */
export function ridgesOf(b: Block): [P3, P3][] {
  const s = shapeOf(b);
  if (!s) return [];
  const all = edgesOf(s);
  return seenEdges(s, all).filter((k) => all.get(k)!.some((f) => normalOf(s.v, s.f[f][0])[2] > UP)).map((k) => endsOf(k).map((i) => s.v[i]) as [P3, P3]);
}

// --- from a file ------------------------------------------------------------------

const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const list = (v: unknown, min: number, max: number): v is unknown[] => Array.isArray(v) && v.length >= min && v.length <= max;
const point = (v: unknown, n: number): v is number[] => list(v, n, n) && v.every((c) => num(c, -SHAPE_MAX.far, SHAPE_MAX.far));

/**
 * From any file, for the volume `b` read with it. Null when it is broken: not closed, turned inside out, or of another volume.
 * What a drawing should not be (corners too near, under the ground) is refused when drawn, never here: it would be lost.
 */
export function readShape(v: unknown, b: Block): Shape | null {
  const g = (v ?? {}) as Record<string, unknown>;
  const on = (g.on ?? {}) as Record<string, unknown>;
  const ring = (r: unknown): r is Pt[] => list(r, 3, 1000) && r.every((p) => point(p, 2));
  if (b.roof || !list(g.v, 4, SHAPE_MAX.corners) || !g.v.every((p) => point(p, 3)) || !list(g.f, 4, 2 * SHAPE_MAX.corners) || !list(g.folds, 0, SHAPE_MAX.turns)) return null;
  if (!ring(on.outline) || !list(on.holes, 0, 100) || !on.holes.every(ring) || !num(on.levels, 1, 100) || !num(on.floorH, 2, 8)) return null;
  const count = g.v.length;
  let turns = 0;
  for (const f of g.f) {
    if (!list(f, 1, 100)) return null;
    for (const r of f) {
      if (!list(r, 3, 1000) || !r.every((i) => Number.isInteger(i) && num(i, 0, count - 1)) || new Set(r).size !== r.length || (turns += r.length) > SHAPE_MAX.turns) return null;
    }
  }
  if (!g.folds.every((k) => typeof k === 'string' && /^\d{1,3}-\d{1,3}$/.test(k))) return null;
  const shape: Shape = {
    v: (g.v as P3[]).map(([x, y, z]) => [x, y, z]), f: (g.f as Face[]).map((f) => f.map((r) => [...r])), folds: [...g.folds as string[]],
    on: { outline: on.outline.map(([x, y]) => [x, y]), holes: (on.holes as Pt[][]).map((r) => r.map(([x, y]) => [x, y])), levels: on.levels, floorH: on.floorH },
  };
  const s = shapeOf({ ...b, shape });
  if (!s) return null;
  // Each edge once in each direction: no face turned inside out.
  const ways = shape.f.flatMap((f) => f.flatMap((r) => r.map((a, i) => `${a}-${r[(i + 1) % r.length]}`)));
  if (new Set(ways).size !== ways.length) return null;
  const edges = edgesOf(s);
  return [...edges.values()].every((l) => l.length === 2) && shape.folds.every((k) => edges.has(k)) && volumeOf(s) > 0 ? shape : null;
}
