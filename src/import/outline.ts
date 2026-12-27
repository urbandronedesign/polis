/**
 * What the 2D plan needs of a model: its outline seen from above, and the same outline at a few heights so that a tower
 * on a base casts two shadows. Metres from the middle of the model's foot: x east, y north, height up.
 *
 * Accuracy: up to MAX_UNION sloped or flat triangles the outline is that of the mesh, to 1 cm; courtyards are kept.
 * Beyond, it is the convex hull of the whole model; and walls that no floor or roof covers are filled with their own
 * hull. Both are too large for an L or a courtyard: `exact` is then false.
 */

import { EndType, FillRule, JoinType, areaD, inflatePathsD, unionD, type PathsD } from 'clipper2-ts';
import type { Pt } from '../volume/frame';
import { boxOf, upright, type Baked, type Box } from './bake';
import type { UpAxis } from './raw';

export interface Shape { ring: Pt[]; holes: Pt[][] }
/** `reach`: where each shape really starts and ends, inside the slice or beyond (a canopy standing apart). */
export interface Layer { from: number; to: number; shapes: Shape[]; reach: [number, number][] }
export interface Outline {
  shapes: Shape[];
  /** Slices stacked from the foot to the top, each with the outline of all that stands above its floor. */
  layers: Layer[];
  exact: boolean;
}

export const MAX_UNION = 60_000;
const MAX_LAYERED = 15_000;
const LAYERS = 8;
/** Cracks narrower than twice this are closed. */
const SEAL = 0.005;
const SMALLEST = 0.05;

/** A model's own ground: a flat sheet or slab at its foot, much wider than what stands on it. */
export interface Floor { level: number; size: [number, number] }
const FLOOR_BELOW = 1;
const FLOOR_WIDER = 1.5;
/** Walls reaching out of the outline by more than this in all make it wrong (m). */
const OUT = 0.5;

type P3 = [number, number, number];

/** Convex hull, counter-clockwise (Andrew's monotone chain). */
export function hull(points: Pt[]): Pt[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: Pt[]) => {
    const out: Pt[] = [];
    for (const q of list) {
      while (out.length > 1 && (out[out.length - 1][0] - out[out.length - 2][0]) * (q[1] - out[out.length - 2][1]) - (out[out.length - 1][1] - out[out.length - 2][1]) * (q[0] - out[out.length - 2][0]) <= 0) out.pop();
      out.push(q);
    }
    return out.slice(0, -1);
  };
  return p.length < 3 ? p : [...half(p), ...half(p.reverse())];
}

/** The part of a triangle above a height, seen from above. */
function above(t: P3[], h: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 3; i++) {
    const [a, b] = [t[i], t[(i + 1) % 3]];
    if (a[2] >= h) out.push([a[0], a[1]]);
    if (a[2] >= h !== b[2] >= h) {
      const k = (h - a[2]) / (b[2] - a[2]);
      out.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]);
    }
  }
  return out;
}

const area = (r: Pt[]): number => r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2;

function union(polys: Pt[][], grow = 0): Shape[] {
  let paths: PathsD = [];
  for (const p of polys) {
    const a = area(p);
    if (Math.abs(a) > 1e-6) paths.push((a > 0 ? p : [...p].reverse()).map(([x, y]) => ({ x, y })));
  }
  // By neighbours, then by groups: one union of everything takes far longer.
  for (let size = 256; paths.length > size;) {
    const next: PathsD = [];
    for (let i = 0; i < paths.length; i += size) next.push(...unionD(paths.slice(i, i + size), FillRule.NonZero, 4));
    if (next.length > paths.length * 0.7) { paths = next; break; }
    paths = next;
  }
  const grown = inflatePathsD(unionD(paths, FillRule.NonZero, 4), SEAL, JoinType.Miter, EndType.Polygon, 2, 4);
  const rings = inflatePathsD(grown, grow - SEAL, JoinType.Miter, EndType.Polygon, 2, 4).filter((r) => Math.abs(areaD(r)) > SMALLEST);
  const pts = rings.map((r) => straight(r.map(({ x, y }): Pt => [x, y])));
  const outer = pts.filter((r) => area(r) > 0).map((ring): Shape => ({ ring, holes: [] })).sort((a, b) => area(b.ring) - area(a.ring));
  for (const h of pts.filter((r) => area(r) < 0)) {
    // The smallest outline around it: a building can stand in another's courtyard.
    for (let i = outer.length - 1; i >= 0; i--) if (within(h[0], outer[i].ring)) { outer[i].holes.push(h); break; }
  }
  return outer;
}

/** Drops the corners that turn by less than a millimetre. */
function straight(r: Pt[]): Pt[] {
  const out = r.filter((p, i) => {
    const [a, b] = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return len < 1e-9 || Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / len > 0.001;
  });
  return out.length > 2 ? out : r;
}

function within([x, y]: Pt, r: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = [r[i], r[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

/** `within` for many points: most are ruled out by the ring's box. */
function finder(r: Pt[]): (p: Pt) => boolean {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of r) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return (p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3] && within(p, r);
}

/** Reads the triangles in place: metres from the middle of the foot. */
function reader(baked: Baked, up: UpAxis, metres: number, box: Box) {
  const foot = [(box.min[0] + box.max[0]) / 2, box.min[1], (box.min[2] + box.max[2]) / 2];
  const { shift } = baked;
  const point = (p: Float32Array, i: number): P3 => {
    const v = upright([p[3 * i] + shift[0], p[3 * i + 1] + shift[1], p[3 * i + 2] + shift[2]], up);
    return [(v[0] - foot[0]) * metres, -(v[2] - foot[2]) * metres, (v[1] - foot[1]) * metres];
  };
  return (f: (t: P3[], batch: number, first: number) => void) => {
    baked.batches.forEach(({ position, index }, b) => {
      for (let i = 0; i < index.length; i += 3) f([point(position, index[i]), point(position, index[i + 1]), point(position, index[i + 2])], b, i);
    });
  };
}
const highest = (t: P3[]) => Math.max(t[0][2], t[1][2], t[2][2]);
const lowest = (t: P3[]) => Math.min(t[0][2], t[1][2], t[2][2]);
const flatArea = (t: P3[]) => Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) / 2;
/** Faces up to this much above the level belong to the floor. */
const LEVEL = 0.01;

/** Null when the model has no such floor, or is nothing else. */
export function floorOf(baked: Baked, up: UpAxis, metres: number, box: Box = boxOf(baked, up)): Floor | null {
  const each = reader(baked, up, metres, box);
  const flats = new Map<number, number>();
  each((t) => {
    if (highest(t) > FLOOR_BELOW || highest(t) - lowest(t) > LEVEL) return;
    const z = Math.round(highest(t) * 100) / 100;
    flats.set(z, (flats.get(z) ?? 0) + flatArea(t));
  });
  const whole = (box.max[0] - box.min[0]) * (box.max[2] - box.min[2]) * metres * metres;
  for (const [level] of [...flats].filter(([, a]) => a > 0.3 * whole).sort((a, b) => b[0] - a[0])) {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    each((t) => {
      if (highest(t) <= level + LEVEL) return;
      for (const [x, y] of t) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    });
    if (b[2] > b[0] && whole > FLOOR_WIDER * (b[2] - b[0]) * (b[3] - b[1])) return { level, size: [(box.max[0] - box.min[0]) * metres, (box.max[2] - box.min[2]) * metres] };
  }
  return null;
}

/** The same model without its floor: `box` must be the whole model's, so that nothing moves. */
export function withoutFloor(baked: Baked, up: UpAxis, metres: number, floor: Floor, box: Box): Baked {
  const kept = baked.batches.map(() => [] as number[]);
  reader(baked, up, metres, box)((t, b, i) => { if (highest(t) > floor.level + LEVEL) kept[b].push(i); });
  let triangles = 0;
  const batches = baked.batches.map((b, k) => {
    const index = new Uint32Array(kept[k].length * 3);
    kept[k].forEach((i, n) => index.set(b.index.subarray(i, i + 3), 3 * n));
    triangles += kept[k].length;
    return { ...b, index };
  });
  return { ...baked, batches, triangles };
}

/** Walls seen from above are lines. Those that no floor or roof covers, joined end to end, each group with its hull. */
function bareWalls(walls: P3[][], shapes: Shape[]): { ring: Pt[]; low: number; high: number }[] {
  if (!walls.length) return [];
  const grown = union(shapes.flatMap((s) => [s.ring, ...s.holes]), 0.03).map((s) => ({ ring: finder(s.ring), holes: s.holes.map(finder) }));
  const covered = (p: Pt) => grown.some((s) => s.ring(p) && !s.holes.some((h) => h(p)));
  const parent = new Map<string, string>();
  const root = (k: string): string => {
    let r = k;
    while (parent.get(r)! !== r) r = parent.get(r)!;
    while (k !== r) { const n = parent.get(k)!; parent.set(k, r); k = n; }
    return r;
  };
  const key = (p: P3) => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)}`;
  for (const t of walls) {
    const ks = t.map(key);
    for (const k of ks) if (!parent.has(k)) parent.set(k, k);
    parent.set(root(ks[1]), root(ks[0]));
    parent.set(root(ks[2]), root(ks[0]));
  }
  const groups = new Map<string, { points: Map<string, Pt>; out: Map<string, number>; low: number; high: number }>();
  const seen = new Map<string, boolean>();
  for (const t of walls) {
    const r = root(key(t[0]));
    const g = groups.get(r) ?? { points: new Map(), out: new Map(), low: Infinity, high: -Infinity };
    groups.set(r, g);
    g.low = Math.min(g.low, lowest(t));
    g.high = Math.max(g.high, highest(t));
    for (let i = 0; i < 3; i++) {
      const [a, b] = [t[i], t[(i + 1) % 3]];
      const [ka, kb] = [key(a), key(b)];
      g.points.set(ka, [a[0], a[1]]);
      if (ka === kb) continue;
      const line = ka < kb ? `${ka} ${kb}` : `${kb} ${ka}`;
      if (!seen.has(line)) seen.set(line, [0.1, 0.5, 0.9].filter((k) => covered([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])])).length < 2);
      if (seen.get(line)) g.out.set(line, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
  }
  return [...groups.values()].flatMap((g) => {
    if ([...g.out.values()].reduce((s, v) => s + v, 0) < OUT) return [];
    const ring = hull([...g.points.values()]);
    return ring.length > 2 && area(ring) > SMALLEST ? [{ ring, low: g.low, high: g.high }] : [];
  });
}

/** `metres`: for one unit of the file. `box`: the whole model's, floor included. */
export function outlineOf(baked: Baked, up: UpAxis, metres: number, box: Box = boxOf(baked, up)): Outline {
  const each = reader(baked, up, metres, box);
  const kept: P3[][] = [];
  const walls: P3[][] = [];
  let lying = 0;
  let [foot, top] = [Infinity, -Infinity];
  each((t) => {
    foot = Math.min(foot, lowest(t));
    top = Math.max(top, highest(t));
    if (flatArea(t) > 1e-6) { if (++lying <= MAX_UNION) kept.push(t); } else if (walls.length <= MAX_UNION) walls.push(t);
  });
  const flat = (ts: P3[][]) => ts.map((t) => t.map(([x, y]): Pt => [x, y]));
  let shapes = lying && lying <= MAX_UNION ? union(flat(kept)) : [];
  const bare = lying <= MAX_UNION && walls.length <= MAX_UNION ? bareWalls(walls, shapes) : [];
  if (bare.length) shapes = union([...flat(kept), ...bare.map((w) => w.ring)]);
  const measured = shapes.length > 0;
  if (!measured) {
    // Rounded to the centimetre: the hull of a million points needs few of them.
    const seen = new Map<string, Pt>();
    each((t) => { for (const [x, y] of t) seen.set(`${Math.round(x * 100)},${Math.round(y * 100)}`, [x, y]); });
    const ring = hull([...seen.values()]);
    shapes = ring.length > 2 ? [{ ring, holes: [] }] : [];
  }
  const reaches = (list: Shape[], from: number): [number, number][] => {
    if (!measured || list.length < 2) return list.map(() => [from, top]);
    const reach = list.map((): [number, number] => [Infinity, -Infinity]);
    const inside = list.map((s) => finder(s.ring));
    for (const t of [...kept, ...walls]) {
      if (highest(t) <= from) continue;
      const mid: Pt = [(t[0][0] + t[1][0] + t[2][0]) / 3, (t[0][1] + t[1][1] + t[2][1]) / 3];
      for (let i = list.length - 1; i >= 0; i--) if (inside[i](mid)) {
        reach[i] = [Math.min(reach[i][0], lowest(t)), Math.max(reach[i][1], highest(t))];
        break;
      }
    }
    return reach.map(([a, b]) => (Number.isFinite(a) ? [Math.max(from, a), b] : [from, top]));
  };
  const layers: Layer[] = [{ from: foot, to: top, shapes, reach: reaches(shapes, foot) }];
  const height = top - foot;
  if (measured && kept.length <= MAX_LAYERED && height > 1) {
    const size = (s: Shape[]) => s.reduce((sum, { ring, holes }) => sum + area(ring) + holes.reduce((a, h) => a + area(h), 0), 0);
    // Flat roofs first, at their own height, then even steps for sloped ones.
    const flats = new Map<number, number>();
    for (const t of kept) if (highest(t) - lowest(t) < 0.01) flats.set(Math.round(highest(t) * 100) / 100, (flats.get(Math.round(highest(t) * 100) / 100) ?? 0) + flatArea(t));
    const levels = [...flats].filter(([, a]) => a > 0.02 * size(shapes)).sort((a, b) => b[1] - a[1]).slice(0, LAYERS).map(([z]) => z);
    // The foot itself: a ground plane is only there.
    if (!levels.some((z) => z < foot + 0.1)) levels.push(foot);
    // Tops of bare walls, the widest groups first: each level costs a union.
    for (const w of [...bare].sort((a, b) => area(b.ring) - area(a.ring))) if (levels.length < 2 * LAYERS && levels.every((l) => Math.abs(l - w.high) > 0.05)) levels.push(w.high);
    for (let i = 1; i < LAYERS; i++) {
      const z = foot + (height * i) / LAYERS;
      if (levels.every((l) => Math.abs(l - z) > 0.3)) levels.push(z);
    }
    for (const from of levels.sort((a, b) => a - b)) {
      if (from > top - 0.1) continue;
      // Just above the level, so that a roof lying on it is left below.
      const next = union([...kept.flatMap((t) => (highest(t) > from + LEVEL ? [above(t, from + LEVEL)] : [])), ...bare.flatMap((w) => (w.high > from + LEVEL ? [w.ring] : []))]);
      const last = layers[layers.length - 1];
      if (!next.length || Math.abs(size(next) - size(last.shapes)) < 0.005 * size(shapes)) continue;
      last.to = from;
      if (last.to - last.from < 0.02) layers.pop(); // a sheet without thickness casts nothing
      layers.push({ from, to: top, shapes: next, reach: reaches(next, from) });
    }
  }
  return { shapes, layers, exact: measured && !bare.length };
}
