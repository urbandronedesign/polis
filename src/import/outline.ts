/**
 * What the 2D plan needs of a model: its outline seen from above, and the same outline at a few heights so that a tower
 * on a base casts two shadows. Metres from the middle of the model's foot: x east, y north, height up.
 *
 * Accuracy: up to MAX_UNION sloped or flat triangles the outline is that of the mesh, to 1 cm; courtyards are kept.
 * Beyond, or for walls without floor or roof, it is the convex hull ("enveloppe"): too large for an L or a courtyard.
 */

import { EndType, FillRule, JoinType, areaD, inflatePathsD, unionD, type PathsD } from 'clipper2-ts';
import type { Pt } from '../volume/frame';
import { boxOf, upright, type Baked, type Box } from './bake';
import type { UpAxis } from './raw';

export interface Shape { ring: Pt[]; holes: Pt[][] }
export interface Layer { from: number; to: number; shapes: Shape[] }
export interface Outline {
  shapes: Shape[];
  /** Slices stacked from the foot to the top, each with the outline of all that stands above its floor. */
  layers: Layer[];
  height: number;
  exact: boolean;
}

export const MAX_UNION = 60_000;
const MAX_LAYERED = 15_000;
const LAYERS = 8;
/** Cracks narrower than twice this are closed. */
const SEAL = 0.005;
const SMALLEST = 0.05;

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

function union(polys: Pt[][]): Shape[] {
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
  const rings = inflatePathsD(grown, -SEAL, JoinType.Miter, EndType.Polygon, 2, 4).filter((r) => Math.abs(areaD(r)) > SMALLEST);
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

/** `metres`: for one unit of the file. */
export function outlineOf(baked: Baked, up: UpAxis, metres: number, box: Box = boxOf(baked, up)): Outline {
  const foot = [(box.min[0] + box.max[0]) / 2, box.min[1], (box.min[2] + box.max[2]) / 2];
  const height = (box.max[1] - box.min[1]) * metres;
  const { shift } = baked;
  const point = (p: Float32Array, i: number): P3 => {
    const v = upright([p[3 * i] + shift[0], p[3 * i + 1] + shift[1], p[3 * i + 2] + shift[2]], up);
    return [(v[0] - foot[0]) * metres, -(v[2] - foot[2]) * metres, (v[1] - foot[1]) * metres];
  };
  let lying = 0;
  const tilted = (t: P3[]) => Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) > 2e-6;
  const each = (f: (t: P3[]) => void) => {
    for (const { position, index } of baked.batches) for (let i = 0; i < index.length; i += 3) f([point(position, index[i]), point(position, index[i + 1]), point(position, index[i + 2])]);
  };
  each((t) => { if (tilted(t)) lying++; });

  const kept: P3[][] = [];
  if (lying && lying <= MAX_UNION) each((t) => { if (tilted(t)) kept.push(t); });
  let shapes = kept.length ? union(kept.map((t) => t.map(([x, y]): Pt => [x, y]))) : [];
  const exact = shapes.length > 0;
  if (!exact) {
    // Rounded to the centimetre: the hull of a million points needs few of them.
    const seen = new Map<string, Pt>();
    each((t) => { for (const [x, y] of t) seen.set(`${Math.round(x * 100)},${Math.round(y * 100)}`, [x, y]); });
    const ring = hull([...seen.values()]);
    shapes = ring.length > 2 ? [{ ring, holes: [] }] : [];
  }
  const layers: Layer[] = [{ from: 0, to: height, shapes }];
  if (exact && kept.length <= MAX_LAYERED && height > 1) {
    const size = (s: Shape[]) => s.reduce((sum, { ring, holes }) => sum + area(ring) + holes.reduce((a, h) => a + area(h), 0), 0);
    // Flat roofs first, at their own height, then even steps for sloped ones.
    const flats = new Map<number, number>();
    for (const t of kept) {
      const z = Math.max(t[0][2], t[1][2], t[2][2]);
      if (z - Math.min(t[0][2], t[1][2], t[2][2]) < 0.01) flats.set(Math.round(z * 100) / 100, (flats.get(Math.round(z * 100) / 100) ?? 0) + Math.abs(area(t.map(([x, y]): Pt => [x, y]))));
    }
    const levels = [...flats].filter(([, a]) => a > 0.02 * size(shapes)).sort((a, b) => b[1] - a[1]).slice(0, LAYERS).map(([z]) => z);
    for (let i = 1; i < LAYERS; i++) if (levels.every((z) => Math.abs(z - (height * i) / LAYERS) > 0.3)) levels.push((height * i) / LAYERS);
    for (const from of levels.sort((a, b) => a - b)) {
      if (from < 0.1 || from > height - 0.1) continue;
      // Just above the level, so that a roof lying on it is left below.
      const next = union(kept.flatMap((t) => (Math.max(t[0][2], t[1][2], t[2][2]) > from + 0.01 ? [above(t, from + 0.01)] : [])));
      const last = layers[layers.length - 1];
      if (!next.length || Math.abs(size(next) - size(last.shapes)) < 0.005 * size(shapes)) continue;
      last.to = from;
      layers.push({ from, to: height, shapes: next });
    }
  }
  return { shapes, layers, height, exact };
}
