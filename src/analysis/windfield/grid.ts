/** The box of air and what stands in it, turned so that the wind blows along +x. Pure. */

import type { Pt } from '../../volume/frame';
import { G, type Box3 } from './flow';

/** Something the wind goes round: rings (outline, then courtyards) from one height above the ground to another. */
export interface Prism { rings: Pt[][]; base: number; top: number }

export interface GridSpec {
  /** Side of the finest cells, m. */
  cell: number;
  /** Half side of the finely divided middle, m. */
  core: number;
  /** Everything built stands within this distance of the middle, m. */
  reach: number;
  /** Tallest thing, m. */
  tallest: number;
}

/** Most levels: a column of cells is 32 bits. */
export const MAX_LEVELS = 32;

/** Fine in the middle, then wider and wider up to `far` metres. */
function spread(cell: number, core: number, far: number, grow: number, most: number): number[] {
  const out: number[] = [];
  for (let x = core, h = cell; x < far; x += h) out.push((h = Math.min(most, h * grow)));
  return out;
}

export interface Grid extends Box3 {
  /** Edges of the cells: x[i] is the edge before cell i. */
  x: Float64Array;
  y: Float64Array;
  z: Float64Array;
}

export function makeGrid(s: GridSpec): Grid {
  const n = Math.ceil((2 * s.core) / s.cell);
  const mid = new Array<number>(n).fill(s.cell);
  const half = (n * s.cell) / 2;
  const room = Math.max(40, 2.5 * s.tallest);
  // Around a tower the box is large: its far cells too.
  const wide = Math.max(2.4 * s.cell, s.tallest / 10);
  const before = spread(s.cell, half, s.reach + room, 1.25, wide * 1.6).reverse();
  const after = spread(s.cell, half, s.reach + 1.6 * room, 1.25, wide * 2);
  const side = spread(s.cell, half, s.reach + room, 1.25, wide * 1.6);
  const up: number[] = [];
  // The second level is centred at 1.5 m: where the wind is read.
  for (let z = 0, h = 1; z < Math.max(60, 3 * s.tallest) && up.length < MAX_LEVELS; z += h) {
    if (up.length > 1) h = Math.min(z < s.tallest ? Math.max(3, s.tallest / 9) : 1e9, h * 1.2);
    up.push(h);
  }
  const edges = (h: Float64Array, start: number) => { const e = new Float64Array(h.length + 1); e[0] = start; h.forEach((d, i) => { e[i + 1] = e[i] + d; }); return e; };
  const sum = (a: number[]) => a.reduce((t, d) => t + d, 0);
  const hx = Float64Array.from([...before, ...mid, ...after]);
  const hy = Float64Array.from([...[...side].reverse(), ...mid, ...side]);
  const hz = Float64Array.from(up);
  return { hx, hy, hz, x: edges(hx, -half - sum(before)), y: edges(hy, -half - sum(side)), z: edges(hz, 0) };
}

/** `towards`: where the wind goes, radians from true east, anticlockwise. */
export const turn = ([x, y]: Pt, towards: number): Pt => {
  const [c, s] = [Math.cos(towards), Math.sin(towards)];
  return [x * c + y * s, y * c - x * s];
};

const SUB = 3;

/** Cells more than half full are walls. Ghost cells: solid under the ground only. */
export function carve(g: Grid, prisms: Prism[], towards: number): Uint8Array {
  const [nx, ny, nz] = [g.hx.length, g.hy.length, g.hz.length];
  const [X, Y] = [g.hx, g.hy].map((h, a) => {
    const e = a ? g.y : g.x;
    const out = new Float64Array(h.length * SUB);
    for (let i = 0; i < out.length; i++) { const c = Math.floor(i / SUB); out[i] = e[c] + ((i % SUB) + 0.5) / SUB * h[c]; }
    return out;
  });
  const bits = new Uint32Array(X.length * Y.length);
  const from = (list: Float64Array, v: number) => { let [a, b] = [0, list.length]; while (a < b) { const m = (a + b) >> 1; if (list[m] < v) a = m + 1; else b = m; } return a; };
  for (const p of prisms) {
    let mask = 0;
    for (let k = 0; k < nz; k++) { const z = g.z[k] + g.hz[k] / 2; if (z > p.base && z < p.top) mask |= 1 << k; }
    if (!mask) continue;
    const rings = p.rings.map((r) => r.map((q) => turn(q, towards)));
    let [y0, y1] = [Infinity, -Infinity];
    for (const [, y] of rings[0]) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    for (let j = from(Y, y0); j < Y.length && Y[j] < y1; j++) {
      const y = Y[j];
      const cuts: number[] = [];
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]];
        if (a[1] <= y !== b[1] <= y) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      }
      cuts.sort((a, b) => a - b);
      for (let q = 0; q + 1 < cuts.length; q += 2) for (let i = from(X, cuts[q]); i < X.length && X[i] < cuts[q + 1]; i++) bits[i * Y.length + j] |= mask;
    }
  }
  const [sy, sx] = [nz + 2 * G, (ny + 2 * G) * (nz + 2 * G)];
  const solid = new Uint8Array((nx + 2 * G) * sx);
  for (let c = 0; c < solid.length; c += sy) solid[c] = solid[c + 1] = 1;
  // The outermost cells stay open.
  for (let i = 2; i < nx - 2; i++) for (let j = 2; j < ny - 2; j++) for (let k = 0; k < nz; k++) {
    let n = 0;
    for (let a = 0; a < SUB; a++) for (let b = 0; b < SUB; b++) n += (bits[(i * SUB + a) * Y.length + j * SUB + b] >>> k) & 1;
    if (2 * n > SUB * SUB) solid[(i + G) * sx + (j + G) * sy + k + G] = 1;
  }
  return solid;
}
