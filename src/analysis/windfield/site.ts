/**
 * The wind at 1.5 m around what stands there: the wind that comes in, the solution, and how it is read. Metres in the workshop's frame (x east, y north); heights above the ground, taken as flat. Pure.
 */

import type { Pt } from '../../volume/frame';
import { Flow, G, type Inflow } from './flow';
import { carve, makeGrid, turn, type Grid, type Prism } from './grid';

/** The result is shown this far from the parcel; what stands farther only bends the wind that arrives. */
export const SHOWN = 100;
/** Buildings within this distance count. */
export const REACH = 200;
/** Side of the finest cells: what the checks against the wind tunnel were made with (windfield.test.ts, benchmark). */
export const CELL = 4;
/** Where one walks. */
export const HEIGHT = 1.5;
export const STEPS = { first: 40, fine: 40, project: 30 };

/** Eurocode EN 1991-1-4, table 4.1. The station's lawn is category II, to which the wind at 10 m refers. */
export const TERRAINS = {
  III: { z0: 0.3, zMin: 5, name: 'ville basse ou banlieue' },
  IV: { z0: 1, zMin: 10, name: 'ville dense' },
} as const;
export type Terrain = keyof typeof TERRAINS;
const OPEN = { z0: 0.05, zMin: 2 };
const KAPPA = 0.41;
const factor = (z0: number) => 0.19 * (z0 / OPEN.z0) ** 0.07;
/** Speed that a person feels go by, gusts included: a thermal anemometer reads this, not the length of the mean arrow. */
const felt = (mean2: number, k: number) => Math.sqrt(mean2 + 1.5 * k);

/** Wind that reaches the model, for `v` m/s at 10 m in open ground. */
export function inflow(t: Terrain, v: number): Inflow {
  const { z0, zMin } = TERRAINS[t];
  const k = factor(z0) * v;
  return { u: (z) => k * Math.log(Math.max(z, zMin) / z0), k: () => (KAPPA * k) ** 2 / 0.3 };
}
/** The same reading at 1.5 m in open ground, per m/s at 10 m: what the ratios refer to. */
export const OPEN_AT_HEIGHT = felt((factor(OPEN.z0) * Math.log(HEIGHT / OPEN.z0)) ** 2, (KAPPA * factor(OPEN.z0)) ** 2 / 0.3);

export interface Job { prisms: Prism[]; project: Prism[] | null; terrain: Terrain; /** Degrees clockwise from north: where the wind comes from. */ from: number }

/** Wind around one state of the site, for 1 m/s at 10 m in open ground. Square of ±SHOWN; NaN = in a wall, or beyond the circle shown. */
export interface Wind {
  /** Points per side; point (i, j) is at −SHOWN + i · step, −SHOWN + j · step (south first). */
  n: number;
  step: number;
  /** Reading at 1.5 m, as a share of the same in open ground. */
  ratio: Float32Array;
  /** Ground without a building where the grid is too coarse to say anything: 1. */
  blind: Uint8Array;
  /** Mean arrows (east, north, up) for the particles, level after level. */
  m: number;
  pace: number;
  heights: Float32Array;
  arrows: Float32Array;
  /** Share of the air crossing the box that was created or lost by the calculation. */
  leak: number;
  ms: number;
}

/** Radians from true east of where a wind FROM `from` goes. */
export const heading = (from: number): number => ((-90 - from) * Math.PI) / 180;
const REF = 5;
/** Points of the map at 1.5 m, and of the arrows. */
const STEP = 2;
const PACE = 4;

/** Reads the solution anywhere, leaving out what lies in a wall. */
export function reader(g: Grid, f: Flow, towards: number) {
  const mids = (e: Float64Array) => Float64Array.from({ length: e.length - 1 }, (_, i) => (e[i] + e[i + 1]) / 2);
  const [X, Y, Z] = [mids(g.x), mids(g.y), mids(g.z)];
  const find = (m: Float64Array, v: number): [number, number] => {
    let [a, b] = [0, m.length - 1];
    while (b - a > 1) { const q = (a + b) >> 1; if (m[q] <= v) a = q; else b = q; }
    return [a, Math.min(1, Math.max(0, (v - m[a]) / (m[b] - m[a])))];
  };
  const [c, s] = [Math.cos(towards), Math.sin(towards)];
  /** East, north, up, energy of the gusts; false in a wall. */
  return (p: Pt, z: number, out: number[] | Float64Array): boolean => {
    const [x, y] = turn(p, towards);
    const [i, a] = find(X, x);
    const [j, b] = find(Y, y);
    const [k, t] = find(Z, z);
    const here = f.at(i + G + (a > 0.5 ? 1 : 0), j + G + (b > 0.5 ? 1 : 0), k + G + (t > 0.5 ? 1 : 0));
    if (f.solid[here]) return false;
    let [U, V, W, K, w] = [0, 0, 0, 0, 0];
    for (let q = 0; q < 8; q++) {
      const g8 = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? t : 1 - t);
      const n = f.at(i + G + (q & 1), j + G + ((q >> 1) & 1), k + G + (q >> 2));
      if (g8 <= 0 || f.solid[n]) continue;
      U += (g8 * (f.u[n] + f.u[n + f.sx])) / 2;
      V += (g8 * (f.v[n] + f.v[n + f.sy])) / 2;
      W += (g8 * (f.w[n] + f.w[n + 1])) / 2;
      K += g8 * f.k[n];
      w += g8;
    }
    out[0] = (U * c - V * s) / w; out[1] = (U * s + V * c) / w; out[2] = W / w; out[3] = K / w;
    return true;
  };
}
/** What is compared with an anemometer. */
export const reading = (o: ArrayLike<number>): number => felt(o[0] ** 2 + o[1] ** 2 + o[2] ** 2, o[3]);

/** Points of the map that a building covers at the height of a person. */
function covered(prisms: Prism[], n: number): Uint8Array {
  const out = new Uint8Array(n * n);
  for (const p of prisms) {
    if (p.base > HEIGHT || p.top < HEIGHT) continue;
    const ys = p.rings[0].map((q) => q[1]);
    const [from, to] = [Math.max(0, Math.ceil((Math.min(...ys) + SHOWN) / STEP)), Math.min(n - 1, Math.floor((Math.max(...ys) + SHOWN) / STEP))];
    for (let j = from; j <= to; j++) {
      const y = -SHOWN + j * STEP;
      const cuts: number[] = [];
      for (const r of p.rings) r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        if ((a[1] <= y) !== (b[1] <= y)) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      });
      cuts.sort((a, b) => a - b);
      for (let q = 0; q + 1 < cuts.length; q += 2) for (let i = Math.max(0, Math.ceil((cuts[q] + SHOWN) / STEP)); i < n && -SHOWN + i * STEP <= cuts[q + 1]; i++) out[j * n + i] = 1;
    }
  }
  return out;
}
/**
 * The walls of the calculation are steps of 4 m, the real ones are not: ground between the two takes the value of the
 * nearest point calculated, one cell and a half away at most. Farther (a narrow courtyard), nothing is said.
 */
function toWalls(ratio: Float32Array, built: Uint8Array, n: number): Uint8Array {
  const from = ratio.slice();
  const blind = new Uint8Array(n * n);
  const near = Math.floor((1.5 * CELL) / STEP);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i;
    if (built[c]) { ratio[c] = NaN; continue; }
    if (!Number.isNaN(from[c]) || Math.hypot(i * STEP - SHOWN, j * STEP - SHOWN) > SHOWN) continue;
    let best = Infinity;
    for (let b = Math.max(0, j - near); b <= Math.min(n - 1, j + near); b++) for (let a = Math.max(0, i - near); a <= Math.min(n - 1, i + near); a++) {
      const [q, d] = [b * n + a, Math.hypot(a - i, b - j)];
      // Never from the other side of a building.
      if (d < best && d <= near && !built[q] && !built[((b + j) >> 1) * n + ((a + i) >> 1)] && !Number.isNaN(from[q])) { best = d; ratio[c] = from[q]; }
    }
    if (best === Infinity) blind[c] = 1;
  }
  return blind;
}

function sample(prisms: Prism[], g: Grid, f: Flow, towards: number, tallest: number, ms: number): Wind {
  const read = reader(g, f, towards);
  const out = new Float64Array(4);
  const n = Math.round((2 * SHOWN) / STEP) + 1;
  const ratio = new Float32Array(n * n).fill(NaN);
  const at = (i: number, step: number) => -SHOWN + i * step;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p: Pt = [at(i, STEP), at(j, STEP)];
    if (Math.hypot(...p) <= SHOWN && read(p, HEIGHT, out)) ratio[j * n + i] = reading(out) / REF / OPEN_AT_HEIGHT;
  }
  const blind = toWalls(ratio, covered(prisms, n), n);
  const leak = f.leak().total;
  // Air made or lost, or no number at all: no map rather than a false one.
  if (!(leak < 0.05)) throw new Error('le calcul ne se stabilise pas pour cette direction');
  const heights = Float32Array.from(Array.from(g.hz, (h, k) => g.z[k] + h / 2).filter((z) => z < Math.min(tallest + 15, 80)));
  const m = Math.round((2 * SHOWN) / PACE) + 1;
  const arrows = new Float32Array(3 * m * m * heights.length).fill(NaN);
  heights.forEach((z, k) => {
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      const p: Pt = [at(i, PACE), at(j, PACE)];
      if (!read(p, z, out)) continue;
      const q = 3 * (i + m * (j + m * k));
      for (let a = 0; a < 3; a++) arrows[q + a] = out[a] / REF;
    }
  });
  return { n, step: STEP, ratio, blind, m, pace: PACE, heights, arrows, leak, ms };
}

/** Solves today's state, then the project from it. `done` is told the share of the work behind. */
export function solve(job: Job, done: (share: number) => void = () => {}, got: (state: 'actuel' | 'projet', w: Wind) => void = () => {}): { actuel: Wind; projet: Wind | null } {
  const towards = heading(job.from);
  const near = [...job.prisms, ...(job.project ?? [])];
  const tallest = Math.max(10, ...near.map((p) => p.top));
  const reach = REACH;
  const input = inflow(job.terrain, REF);
  const build = (cell: number, prisms: Prism[]) => {
    const g = makeGrid({ cell, core: SHOWN + 4, reach, tallest });
    return { g, f: new Flow(g, carve(g, prisms, towards), input) };
  };
  // A step on the coarse grid costs about a quarter of a fine one.
  const all = STEPS.first / 4 + STEPS.fine + (job.project ? STEPS.project : 0);
  let behind = 0;
  const go = (f: Flow, n: number, cost: number) => { for (let i = 0; i < n; i++) { f.step(); done(Math.min(1, (behind += cost) / all)); } };
  let t = performance.now();
  const rough = build(2 * CELL, job.prisms);
  go(rough.f, STEPS.first, 0.25);
  const a = build(CELL, job.prisms);
  a.f.seed(rough.f, a.g.x, a.g.y, rough.g.x, rough.g.y);
  go(a.f, STEPS.fine, 1);
  const actuel = sample(job.prisms, a.g, a.f, towards, tallest, performance.now() - t);
  got('actuel', actuel);
  if (!job.project) return { actuel, projet: null };
  t = performance.now();
  const b = build(CELL, job.project);
  b.f.seed(a.f, b.g.x, b.g.y, a.g.x, a.g.y);
  go(b.f, STEPS.project, 1);
  const projet = sample(job.project, b.g, b.f, towards, tallest, performance.now() - t);
  got('projet', projet);
  return { actuel, projet };
}

/** Value at a place: that of the nearest point. NaN = in a building, or not shown. */
export function ratioAt(w: Wind, [x, y]: Pt): number {
  const [i, j] = [x, y].map((v) => Math.round((v + SHOWN) / w.step));
  return i < 0 || j < 0 || i >= w.n || j >= w.n ? NaN : w.ratio[j * w.n + i];
}
