/** Finds what a ray meets among many boxes without trying them all (bounding volume hierarchy). Pure, no allocation per ray. */

import type { Triangles } from './shapes';

const LEAF = 4;
const BINS = 12;

interface Nodes {
  /** Six numbers a node: lowest then highest corner. */
  box: Float32Array;
  /** First item of a leaf, or the second child (the first one follows its parent). */
  next: Int32Array;
  /** Items of a leaf; 0 = not a leaf. */
  count: Int32Array;
  order: Int32Array;
}

/** `boxes`: six numbers an item. */
function build(boxes: Float32Array): Nodes {
  const n = boxes.length / 6;
  const order = Int32Array.from({ length: n }, (_, i) => i);
  const size = Math.max(1, 2 * n);
  const nodes: Nodes = { box: new Float32Array(size * 6), next: new Int32Array(size), count: new Int32Array(size), order };
  let used = 0;
  const mid = (i: number, a: number) => (boxes[6 * i + a] + boxes[6 * i + 3 + a]) / 2;
  const bounds = new Float64Array(6 * BINS);
  const tally = new Int32Array(BINS);
  const right = new Float64Array(BINS);
  const half = (b: ArrayLike<number>, k: number) => {
    const [x, y, z] = [b[k + 3] - b[k], b[k + 4] - b[k + 1], b[k + 5] - b[k + 2]];
    return x < 0 ? 0 : x * y + y * z + z * x;
  };
  const grow = (into: Float64Array | Float32Array, k: number, from: ArrayLike<number>, j: number) => {
    for (let a = 0; a < 3; a++) {
      if (from[j + a] < into[k + a]) into[k + a] = from[j + a];
      if (from[j + 3 + a] > into[k + 3 + a]) into[k + 3 + a] = from[j + 3 + a];
    }
  };
  const empty = (b: Float64Array | Float32Array, k: number) => { for (let a = 0; a < 3; a++) { b[k + a] = Infinity; b[k + 3 + a] = -Infinity; } };

  const make = (from: number, to: number): void => {
    const me = used++;
    empty(nodes.box, 6 * me);
    let [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = from; i < to; i++) {
      grow(nodes.box, 6 * me, boxes, 6 * order[i]);
      for (let a = 0; a < 3; a++) { const c = mid(order[i], a); if (c < lo[a]) lo[a] = c; if (c > hi[a]) hi[a] = c; }
    }
    const leaf = () => { nodes.next[me] = from; nodes.count[me] = to - from; };
    if (to - from <= LEAF) return leaf();
    const axis = [0, 1, 2].sort((p, q) => hi[q] - lo[q] - (hi[p] - lo[p]))[0];
    const span = hi[axis] - lo[axis];
    if (!(span > 1e-6)) {
      // All in one place: halves, so that no leaf grows without limit.
      const m = (from + to) >> 1;
      make(from, m);
      nodes.next[me] = used;
      make(m, to);
      return;
    }
    const bin = (i: number) => Math.min(BINS - 1, Math.floor(((mid(i, axis) - lo[axis]) / span) * BINS));
    tally.fill(0);
    for (let b = 0; b < BINS; b++) empty(bounds, 6 * b);
    for (let i = from; i < to; i++) { const b = bin(order[i]); tally[b]++; grow(bounds, 6 * b, boxes, 6 * order[i]); }
    const acc = new Float64Array(6);
    empty(acc, 0);
    let k = 0;
    for (let b = BINS - 1; b > 0; b--) { k += tally[b]; grow(acc, 0, bounds, 6 * b); right[b] = k * half(acc, 0); }
    empty(acc, 0);
    k = 0;
    let [best, at] = [Infinity, 1];
    for (let b = 1; b < BINS; b++) {
      k += tally[b - 1];
      grow(acc, 0, bounds, 6 * (b - 1));
      const cost = k * half(acc, 0) + right[b];
      if (k && k < to - from && cost < best) [best, at] = [cost, b];
    }
    let m = from;
    for (let i = from; i < to; i++) if (bin(order[i]) < at) { const t = order[i]; order[i] = order[m]; order[m++] = t; }
    if (m === from || m === to) m = (from + to) >> 1;
    make(from, m);
    nodes.next[me] = used;
    make(m, to);
  };
  if (n) make(0, n);
  return nodes;
}

const stack = new Int32Array(128);

/** Does the ray cross the box starting at `k`? */
function enters(b: Float32Array, k: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number): boolean {
  const x0 = (b[k] - ox) * ix;
  const x1 = (b[k + 3] - ox) * ix;
  const y0 = (b[k + 1] - oy) * iy;
  const y1 = (b[k + 4] - oy) * iy;
  const z0 = (b[k + 2] - oz) * iz;
  const z1 = (b[k + 5] - oz) * iz;
  let near = x0 < x1 ? x0 : x1;
  let far = x0 < x1 ? x1 : x0;
  const y2 = y0 < y1 ? y0 : y1;
  const y3 = y0 < y1 ? y1 : y0;
  const z2 = z0 < z1 ? z0 : z1;
  const z3 = z0 < z1 ? z1 : z0;
  if (y2 > near) near = y2;
  if (z2 > near) near = z2;
  if (near < 0) near = 0;
  if (y3 < far) far = y3;
  if (z3 < far) far = z3;
  return near <= far * (1 + 1e-6);
}
/** A ray along an axis would divide by zero. */
const inverse = (d: number) => 1 / (Math.abs(d) < 1e-12 ? 1e-12 : d);

export class Mesh {
  readonly count: number;
  private nodes: Nodes;
  /** One corner and two sides a triangle. */
  private t: Float64Array;
  /** `owner`: the solid each triangle belongs to. */
  constructor(tri: Triangles, private owner: Int32Array) {
    this.count = tri.length / 9;
    const boxes = new Float32Array(this.count * 6);
    this.t = new Float64Array(tri.length);
    for (let i = 0; i < this.count; i++) {
      for (let a = 0; a < 3; a++) {
        const [p, q, r] = [tri[9 * i + a], tri[9 * i + 3 + a], tri[9 * i + 6 + a]];
        boxes[6 * i + a] = Math.min(p, q, r) - 1e-3;
        boxes[6 * i + 3 + a] = Math.max(p, q, r) + 1e-3;
        this.t[9 * i + a] = p;
        this.t[9 * i + 3 + a] = q - p;
        this.t[9 * i + 6 + a] = r - p;
      }
    }
    this.nodes = build(boxes);
  }

  /** Does the ray meet triangle `i`? */
  hits(i: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): boolean {
    const t = this.t;
    const k = 9 * i;
    // No arrays taken apart here nor in the loops below: they run millions of times.
    const ux = t[k + 3];
    const uy = t[k + 4];
    const uz = t[k + 5];
    const vx = t[k + 6];
    const vy = t[k + 7];
    const vz = t[k + 8];
    const px = dy * vz - dz * vy;
    const py = dz * vx - dx * vz;
    const pz = dx * vy - dy * vx;
    const det = ux * px + uy * py + uz * pz;
    if (det > -1e-9 && det < 1e-9) return false;
    const f = 1 / det;
    const sx = ox - t[k];
    const sy = oy - t[k + 1];
    const sz = oz - t[k + 2];
    const u = f * (sx * px + sy * py + sz * pz);
    if (u < 0 || u > 1) return false;
    const qx = sy * uz - sz * uy;
    const qy = sz * ux - sx * uz;
    const qz = sx * uy - sy * ux;
    const v = f * (dx * qx + dy * qy + dz * qz);
    return v >= 0 && u + v <= 1 && f * (vx * qx + vy * qy + vz * qz) > 1e-4;
  }

  /** Any triangle met by the ray, or -1. */
  any(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    if (!this.count) return -1;
    const { box, next, count, order } = this.nodes;
    const ix = inverse(dx);
    const iy = inverse(dy);
    const iz = inverse(dz);
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top];
      if (!enters(box, 6 * n, ox, oy, oz, ix, iy, iz)) continue;
      const c = count[n];
      if (!c) { stack[top++] = next[n]; stack[top++] = n + 1; continue; }
      for (let j = next[n]; j < next[n] + c; j++) if (this.hits(order[j], ox, oy, oz, dx, dy, dz)) return order[j];
    }
    return -1;
  }

  /** Is the point inside one of the solids? Counts the faces above it, solid by solid. */
  inside(ox: number, oy: number, oz: number): boolean {
    if (!this.count) return false;
    // Slightly off the vertical, so that no edge shared by two triangles is met twice.
    const [dx, dy, dz] = [0.00137, 0.00211, 1];
    const { box, next, count, order } = this.nodes;
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1];
    const odd = new Set<number>();
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top];
      if (!enters(box, 6 * n, ox, oy, oz, ix, iy, iz)) continue;
      const c = count[n];
      if (!c) { stack[top++] = next[n]; stack[top++] = n + 1; continue; }
      for (let j = next[n]; j < next[n] + c; j++) {
        if (!this.hits(order[j], ox, oy, oz, dx, dy, dz)) continue;
        const o = this.owner[order[j]];
        if (!odd.delete(o)) odd.add(o);
      }
    }
    return odd.size > 0;
  }
}

/** Several solids as one mesh. */
export function meshOf(solids: { tri: Triangles }[]): Mesh {
  const all = new Float32Array(solids.reduce((s, x) => s + x.tri.length, 0));
  const owner = new Int32Array(all.length / 9);
  let k = 0;
  solids.forEach((x, i) => {
    all.set(x.tri, k);
    owner.fill(i, k / 9, (k + x.tri.length) / 9);
    k += x.tri.length;
  });
  return new Mesh(all, owner);
}

/** Crowns as upright ellipsoids, the shape and size of the ones drawn (maquette-scene.ts). */
export class Crowns {
  readonly count: number;
  private nodes: Nodes;
  private e: Float64Array;
  constructor(list: { at: [number, number]; z: number; height: number; radius: number; evergreen: boolean }[]) {
    this.count = list.length;
    this.e = new Float64Array(6 * list.length);
    const boxes = new Float32Array(6 * list.length);
    list.forEach((t, i) => {
      const half = t.height * 0.36;
      const c = t.z + t.height - half;
      this.e.set([t.at[0], t.at[1], c, 1 / t.radius, 1 / half, +t.evergreen], 6 * i);
      boxes.set([t.at[0] - t.radius, t.at[1] - t.radius, c - half, t.at[0] + t.radius, t.at[1] + t.radius, c + half], 6 * i);
    });
    this.nodes = build(boxes);
  }

  /** Crowns met: deciduous ones in the low four bits, evergreen in the next three. */
  through(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    if (!this.count) return 0;
    const { box, next, count, order } = this.nodes;
    const ix = inverse(dx);
    const iy = inverse(dy);
    const iz = inverse(dz);
    const e = this.e;
    let leafy = 0;
    let green = 0;
    let top = 0;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top];
      if (!enters(box, 6 * n, ox, oy, oz, ix, iy, iz)) continue;
      const c = count[n];
      if (!c) { stack[top++] = next[n]; stack[top++] = n + 1; continue; }
      for (let j = next[n]; j < next[n] + c; j++) {
        const k = 6 * order[j];
        const x = (ox - e[k]) * e[k + 3];
        const y = (oy - e[k + 1]) * e[k + 3];
        const z = (oz - e[k + 2]) * e[k + 4];
        const u = dx * e[k + 3];
        const v = dy * e[k + 3];
        const w = dz * e[k + 4];
        const a = u * u + v * v + w * w;
        const b = x * u + y * v + z * w;
        const d = b * b - a * (x * x + y * y + z * z - 1);
        if (d <= 0 || -b + Math.sqrt(d) <= 0) continue;
        if (e[k + 5]) green++; else leafy++;
      }
    }
    return Math.min(15, leafy) | (Math.min(6, green) << 4);
  }
}
