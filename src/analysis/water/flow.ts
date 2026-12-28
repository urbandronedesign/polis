/**
 * Where water runs on a ground given as a grid of altitudes. Pure, used in a worker.
 *
 * 1. Priority-flood (Barnes, Lehman & Mulla 2014): every hollow is filled up to its spill, which also gives a way out of flats.
 * 2. One direction per cell by least transverse deviation (Orlandini et al. 2003): the plain eight directions turn a path
 *    by up to 22° on an even slope; here the error made at one step is paid back at the next.
 * 3. The ground above each cell is added down the slope.
 *
 * It is geometry: no rain, no infiltration, no time, no depth of water.
 */

export interface Terrain {
  /** n × n altitudes (m), row 0 = north, column 0 = west. */
  z: ArrayLike<number>;
  n: number;
  /** Metres between two altitudes. */
  cell: number;
  /** 1 = water cannot pass (a building). */
  wall: Uint8Array;
  /** 1 = water that takes everything (river, basin). */
  river?: Uint8Array;
}

export interface Flow {
  /** Next cell, or -1 where it ends: edge of the grid, river, bottom of a closed court. */
  to: Int32Array;
  /** Cells from the lowest up: a cell always comes after the one it flows to. Walls are not in it. */
  order: Int32Array;
  /** Altitude once the hollows are full. NaN in a wall. */
  filled: Float32Array;
  /** Cells flowing through this one, itself included. */
  count: Float32Array;
  /** 1 = the ground above goes on past the edge of the grid: the count is a minimum. */
  open: Uint8Array;
  /** 1 = in a place shut on all sides by buildings: no way out is known. */
  shut: Uint8Array;
}

const DC = [1, 1, 0, -1, -1, -1, 0, 1]; // east, north-east, north, … counter-clockwise
const DR = [0, -1, -1, -1, 0, 1, 1, 1];

/** Smallest first; equal levels come out in the order they went in, so that flats are crossed evenly. */
class Heap {
  private key: Float64Array;
  private tie: Int32Array;
  private val: Int32Array;
  private size = 0;
  private seq = 0;
  constructor(most: number) { this.key = new Float64Array(most + 1); this.tie = new Int32Array(most + 1); this.val = new Int32Array(most + 1); }
  get length(): number { return this.size; }
  private less(k: number, t: number, i: number): boolean { return k < this.key[i] || (k === this.key[i] && t < this.tie[i]); }
  push(k: number, v: number): void {
    const t = this.seq++;
    let i = ++this.size;
    while (i > 1 && this.less(k, t, i >> 1)) { this.set(i, i >> 1); i >>= 1; }
    this.key[i] = k; this.tie[i] = t; this.val[i] = v;
  }
  private set(to: number, from: number): void { this.key[to] = this.key[from]; this.tie[to] = this.tie[from]; this.val[to] = this.val[from]; }
  pop(): number {
    const top = this.val[1];
    const [k, t, v] = [this.key[this.size], this.tie[this.size], this.val[this.size]];
    this.size--;
    let i = 1;
    for (let c = 2; c <= this.size; c = 2 * i) {
      if (c < this.size && this.less(this.key[c + 1], this.tie[c + 1], c)) c++;
      if (!(this.key[c] < k || (this.key[c] === k && this.tie[c] < t))) break;
      this.set(i, c);
      i = c;
    }
    this.key[i] = k; this.tie[i] = t; this.val[i] = v;
    return top;
  }
}

export function flowOf({ z, n, cell, wall, river }: Terrain): Flow {
  const all = n * n;
  const to = new Int32Array(all).fill(-1);
  const order = new Int32Array(all);
  const filled = new Float32Array(all).fill(NaN);
  const shut = new Uint8Array(all);
  const seen = new Uint8Array(all);
  const heap = new Heap(all);
  let done = 0;

  /** The neighbour in direction `k`, or -1: off the grid, in a wall, or through the corner where two walls meet. */
  const next = (i: number, k: number): number => {
    const [c, r] = [i % n, (i / n) | 0];
    const [c1, r1] = [c + DC[k], r + DR[k]];
    if (c1 < 0 || r1 < 0 || c1 >= n || r1 >= n) return -1;
    const j = r1 * n + c1;
    if (wall[j]) return -1;
    if (k & 1 && wall[r * n + c1] && wall[r1 * n + c]) return -1;
    return j;
  };
  const flood = (inShut: number): void => {
    while (heap.length) {
      const i = heap.pop();
      order[done++] = i;
      shut[i] = inShut;
      for (let k = 0; k < 8; k++) {
        const j = next(i, k);
        if (j < 0 || seen[j]) continue;
        seen[j] = 1;
        to[j] = i;
        filled[j] = Math.max(z[j], filled[i]);
        heap.push(filled[j], j);
      }
    }
  };
  const start = (i: number): void => { seen[i] = 1; filled[i] = z[i]; heap.push(z[i], i); };
  for (let i = 0; i < all; i++) {
    const [c, r] = [i % n, (i / n) | 0];
    if (!wall[i] && (river?.[i] || !c || !r || c === n - 1 || r === n - 1)) start(i);
  }
  flood(0);
  // What is left is walled in: each place drains to its own lowest point.
  const place: number[] = [];
  for (let s = 0; s < all; s++) {
    if (seen[s] || wall[s]) continue;
    place.length = 0;
    place.push(s);
    seen[s] = 1;
    let low = s;
    for (let q = 0; q < place.length; q++) {
      if (z[place[q]] < z[low]) low = place[q];
      for (let k = 0; k < 8; k++) { const j = next(place[q], k); if (j >= 0 && !seen[j]) { seen[j] = 1; place.push(j); } }
    }
    for (const i of place) seen[i] = 0;
    start(low);
    flood(1);
  }

  const count = new Float32Array(all);
  const open = new Uint8Array(all);
  /** Metres off the true line so far, + to the left of the way. */
  const off = new Float32Array(all);
  const most = new Float32Array(all);
  const diag = cell * Math.SQRT2;
  for (let o = done - 1; o >= 0; o--) {
    const i = order[o];
    count[i] += 1;
    const [c, r] = [i % n, (i / n) | 0];
    const edge = !c || !r || c === n - 1 || r === n - 1;
    if (edge) open[i] = 1;
    let left = 0;
    if (river?.[i]) to[i] = -1;
    else {
      const h = filled[i];
      // Steepest of the eight triangles around the cell, and where in it the slope points.
      let [best, card, dia, way, side] = [0, -1, -1, 0, 1];
      let [steep, plain] = [0, -1];
      for (let k = 0; k < 8; k++) {
        const j = next(i, k);
        if (j < 0) continue;
        const s = (h - filled[j]) / (k & 1 ? diag : cell);
        if (s > steep) [steep, plain] = [s, j];
        if (k & 1) continue;
        for (const turn of [1, -1]) {
          const d = next(i, (k + turn + 8) % 8);
          if (d < 0) continue;
          const s1 = (h - filled[j]) / cell;
          const s2 = (filled[j] - filled[d]) / cell;
          const a = Math.min(Math.PI / 4, Math.max(0, Math.atan2(s2, s1)));
          const v = a === 0 ? s1 : a === Math.PI / 4 ? (h - filled[d]) / diag : Math.hypot(s1, s2);
          if (v > best) [best, card, dia, way, side] = [v, j, d, a, turn];
        }
      }
      // At the edge the slope is taken to go on: water that would leave the grid must not run along its side.
      let gone = 0;
      if (edge) for (let k = 0; k < 8; k++) {
        const [c1, r1] = [c + DC[k], r + DR[k]];
        const back = c1 < 0 || r1 < 0 || c1 >= n || r1 >= n ? next(i, (k + 4) % 8) : -1;
        if (back >= 0) gone = Math.max(gone, (filled[back] - h) / (k & 1 ? diag : cell));
      }
      if (gone > 0 && gone >= steep && !shut[i]) to[i] = -1;
      else if (best > 0 && steep > 0) {
        // Going straight leaves the slope's own line on one side, going across on the other.
        const straight = off[i] - side * cell * Math.sin(way);
        const across = off[i] + side * diag * Math.sin(Math.PI / 4 - way);
        const [a, b] = [filled[card] < h, filled[dia] < h];
        const takeStraight = a && (!b || Math.abs(straight) <= Math.abs(across));
        if (a || b) { to[i] = takeStraight ? card : dia; left = takeStraight ? straight : across; }
        else to[i] = plain;
      } else if (steep > 0) to[i] = plain;
      // Otherwise flat, or in a hollow: the way found while filling stays.
    }
    const j = to[i];
    if (j < 0) continue;
    count[j] += count[i];
    open[j] |= open[i];
    if (count[i] > most[j]) { most[j] = count[i]; off[j] = left; }
  }
  return { to, order: order.subarray(0, done), filled, count, open, shut };
}

export interface Hollow {
  cells: number[];
  /** Deepest cell. */
  at: number;
  /** Metres from the bottom up to the spill. */
  depth: number;
}

/** Hollows deeper than `least` metres and larger than `size` cells, deepest first. Closed courts are another thing: they are not here. */
export function hollows({ z, n }: Pick<Terrain, 'z' | 'n'>, f: Flow, least: number, size: number): Hollow[] {
  const all: Hollow[] = [];
  const seen = new Uint8Array(n * n);
  const under = (i: number) => f.filled[i] - z[i] > 0.02 && !f.shut[i];
  for (const s of f.order) {
    if (seen[s] || !under(s)) continue;
    seen[s] = 1;
    const cells = [s];
    let at = s;
    for (let q = 0; q < cells.length; q++) {
      const i = cells[q];
      if (f.filled[i] - z[i] > f.filled[at] - z[at]) at = i;
      const [c, r] = [i % n, (i / n) | 0];
      for (let k = 0; k < 8; k++) {
        const [c1, r1] = [c + DC[k], r + DR[k]];
        const j = r1 * n + c1;
        // Same level of water: two hollows that touch stay two.
        if (c1 < 0 || r1 < 0 || c1 >= n || r1 >= n || seen[j] || !under(j) || Math.abs(f.filled[j] - f.filled[i]) > 1e-4) continue;
        seen[j] = 1;
        cells.push(j);
      }
    }
    const depth = f.filled[at] - z[at];
    if (depth >= least && cells.length >= size) all.push({ cells, at, depth });
  }
  return all.sort((a, b) => b.depth - a.depth);
}

/** 1 = its water reaches the goal. `stop`: cells that hold it back (null: hollows overflow). */
export function reaching(f: Flow, goal: Uint8Array, stop: Uint8Array | null = null): Uint8Array {
  const out = new Uint8Array(goal.length);
  for (const i of f.order) out[i] = goal[i] || (f.to[i] >= 0 && !stop?.[i] && out[f.to[i]]) ? 1 : 0;
  return out;
}

/** Cells from `i` to where its water ends. */
export function downFrom(f: Flow, i: number): number[] {
  const out = [];
  for (let j = i; j >= 0; j = f.to[j]) out.push(j);
  return out;
}

export interface Reach { /** Cells, downstream; the first cell of the next reach is repeated so that lines join. */ cells: number[]; /** Cells of ground above its end. */ count: number }

/** Ways that carry at least `least` cells, cut where two of them meet. */
export function reaches(f: Flow, least: number): Reach[] {
  const main = (i: number) => f.count[i] >= least;
  const feeders = new Uint8Array(f.to.length);
  for (const i of f.order) if (main(i) && f.to[i] >= 0) feeders[f.to[i]]++;
  const out: Reach[] = [];
  for (let o = f.order.length - 1; o >= 0; o--) {
    const s = f.order[o];
    if (!main(s) || feeders[s] === 1) continue;
    const cells = [s];
    let last = s;
    for (let j = f.to[s]; j >= 0; j = f.to[j]) { cells.push(j); if (feeders[j] !== 1) break; last = j; }
    if (cells.length > 1) out.push({ cells, count: f.count[last] });
  }
  return out;
}

/** Same numbers for the same seed: a drawing must not change each time it is opened. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Errors of a survey: normal, of deviation `sigma` (m), alike over about `length` metres. */
export function blur(n: number, cell: number, sigma: number, length: number, rnd: () => number): Float32Array {
  const step = length / cell;
  const m = Math.ceil((n - 1) / step) + 2;
  const knot = Float32Array.from({ length: m * m }, () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()));
  const out = new Float32Array(n * n);
  for (let r = 0; r < n; r++) {
    const y = r / step; const j = Math.floor(y); const v = y - j;
    for (let c = 0; c < n; c++) {
      const x = c / step; const i = Math.floor(x); const u = x - i;
      const w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      const s = w[0] * knot[j * m + i] + w[1] * knot[j * m + i + 1] + w[2] * knot[(j + 1) * m + i] + w[3] * knot[(j + 1) * m + i + 1];
      // Between knots an average is calmer than its terms: brought back to `sigma`.
      out[r * n + c] = (sigma * s) / Math.hypot(...w);
    }
  }
  return out;
}
