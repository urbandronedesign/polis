/**
 * The ground that answers to the building (design/adaptive-ground-plan.md §4). The natural ground N is never changed; the finished
 * ground F is worked out from it each time: flat at the building's level, then banks at a given ratio until they meet N, on the
 * parcel only, and without crossing the neighbour's land (ways.ts). Where they do not meet at its limit, the step is a
 * retaining wall. Pure.
 */

import type { Block } from '../blocks';
import { ringsOf } from '../blocks';
import { signedArea, type Pt } from '../frame';
import { growRings, inside, intersectRings } from '../shape';
import { cellsAround, groundAt, type Ground } from '../site3d';
import type { Rules, Steps } from './part';
import { justInside, reach, waysOf, type Ways } from './ways';

export { LIMITS, RULES, type Rules } from './part';
/** A lower step at the limit is not called a wall. */
export const WALL = 0.2;

/** The parcel on a fine grid: all that does not depend on the building. Its lines fall on those of IGN's ground, so that the two meet without a gap. */
export interface Plot {
  ground: Ground;
  /** On the loaded square; when the building stands on some pieces only, those. */
  land: Pt[][];
  /** The same, piece by piece, each with its enclaves. */
  parts: Pt[][][];
  /** Cells of IGN's ground replaced by the fine ones: columns and rows, the last ones excluded. */
  hole: { c0: number; c1: number; r0: number; r1: number };
  /** West and north sides, size of a cell, cells across and down. */
  x0: number;
  y1: number;
  step: number;
  nx: number;
  ny: number;
  /** Natural altitudes at the (nx + 1) × (ny + 1) corners, from the north-west. */
  n: Float32Array;
  /** Share of each cell that is on the parcel. */
  share: Float32Array;
  /** Lowest and highest natural altitude on the parcel. */
  low: number;
  high: number;
  /** The limit, cut where it crosses the grid: pairs of points, and the piece each belongs to. */
  limit: [Pt, Pt][];
  limitOf: number[];
  /** For distances that stay on the parcel; null when straight ones always do. */
  ways: Ways | null;
  /** Corners of the grid that matter: 0 = no part of their cells is on the parcel, 1 = on it, 2 = just across the limit. */
  where: Uint8Array;
  /** Of the latter, where they are seen from: x, y. */
  foot: Float64Array;
}

/** `at`: where it is highest, at its top. */
export interface Held { length: number; high: number; at: { p: Pt; z: number } | null }

/** The finished ground. Not a `Ground` (see `groundWith`), so that nothing reads one for the other by mistake. */
export interface Finished {
  kind: 'fini';
  plot: Plot;
  /** Altitude of the platform. */
  level: number;
  /** Altitudes at the corners of the grid, as if the parcel had no end: to be read on the parcel only. */
  f: Float32Array;
  /** m³, in place. */
  dug: number;
  brought: number;
  /** Metres. */
  deepest: number;
  highest: number;
  /** Retaining walls along the limit; `against`: where the building itself stands on it and holds the earth. */
  walls: Held;
  against: Held;
}

/**
 * Exact share of each cell covered by rings that do not overlap (courtyards the other way round). Each edge adds the area
 * between it and the right side of the grid; the running sum of a row then gives the cells.
 */
export function shares(rings: Pt[][], x0: number, y1: number, step: number, nx: number, ny: number): Float32Array {
  const w = nx + 2;
  const a = new Float64Array(w * ny);
  for (const r of rings) r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    let [ua, va, ub, vb] = [(p[0] - x0) / step, (y1 - p[1]) / step, (q[0] - x0) / step, (y1 - q[1]) / step];
    if (va === vb) return;
    const way = va < vb ? 1 : -1;
    if (way < 0) [ua, va, ub, vb] = [ub, vb, ua, va];
    const slope = (ub - ua) / (vb - va);
    for (let row = Math.max(0, Math.floor(va)); row < Math.min(ny, Math.ceil(vb)); row++) {
      const [top, low] = [Math.max(row, va), Math.min(row + 1, vb)];
      if (low <= top) continue;
      let [s, e] = [ua + (top - va) * slope, ua + (low - va) * slope];
      if (s > e) [s, e] = [e, s];
      const tall = (low - top) * way;
      // One cell after the other along the edge.
      for (let c = Math.max(0, Math.floor(s)); c <= Math.min(nx, Math.floor(e)); c++) {
        const [from, to] = [Math.max(s, c), Math.min(e, c + 1)];
        const part = e > s ? tall * ((to - from) / (e - s)) : tall;
        const right = c + 1 - (from + to) / 2;
        a[row * w + c] += part * right;
        a[row * w + c + 1] += part * (1 - right);
      }
    }
  });
  const out = new Float32Array(nx * ny);
  for (let r = 0; r < ny; r++) for (let c = 0, sum = 0; c < nx; c++) {
    sum += a[r * w + c];
    out[r * nx + c] = Math.min(1, Math.abs(sum));
  }
  return out;
}

/** Null when the parcel is not on the loaded ground. `grain`: so many cells in one, for quick tries that are never drawn. */
export function plotOf(ground: Ground, rings: Pt[][], grain = 1): Plot | null {
  const { half } = ground;
  const land = intersectRings(rings, [[[-half, -half], [half, -half], [half, half], [-half, half]]]);
  if (!land.length) return null;
  const { hole, x0, y1, ...cells } = cellsAround(ground, land);
  const [step, nx, ny] = [cells.step * grain, Math.ceil(cells.nx / grain), Math.ceil(cells.ny / grain)];
  const n = new Float32Array((nx + 1) * (ny + 1));
  for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) n[r * (nx + 1) + c] = groundAt(ground, [x0 + c * step, y1 - r * step]);
  const share = shares(land, x0, y1, step, nx, ny);
  let [low, high] = [Infinity, -Infinity];
  share.forEach((s, i) => {
    if (s < 0.5) return;
    const z = n[Math.floor(i / nx) * (nx + 1) + (i % nx)];
    [low, high] = [Math.min(low, z), Math.max(high, z)];
  });
  const parts = land.filter((r) => signedArea(r) > 0).map((r) => [r]);
  for (const h of land.filter((r) => signedArea(r) < 0)) parts.find((p) => inside(h[0], p[0]))?.push(h);
  const sides = parts.map((part) => part.flatMap((ring) => ring.flatMap((a, i): [Pt, Pt][] => {
    const b = ring[(i + 1) % ring.length];
    const ts = [0, 1];
    for (const [k, o] of [[0, x0], [1, y1]] as const) {
      const [s, e] = [(a[k] - o) / step, (b[k] - o) / step];
      for (let g = Math.ceil(Math.min(s, e)); g <= Math.max(s, e); g++) if (g !== s && g !== e) ts.push((g - s) / (e - s));
    }
    ts.sort((p, q) => p - q);
    const at = (t: number): Pt => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    return ts.slice(1).flatMap((t, j): [Pt, Pt][] => (t - ts[j] > 1e-9 ? [[at(ts[j]), at(t)]] : []));
  })));
  const grid = { ground, parts, hole, x0, y1, step, nx, ny, n, low, high };
  return { ...grid, ...onto(grid, land, share), limit: sides.flat(), limitOf: sides.flatMap((l, k) => l.map(() => k)) };
}
/** What depends on which pieces of the parcel are worked. */
function onto({ x0, y1, step, nx, ny }: Pick<Plot, 'x0' | 'y1' | 'step' | 'nx' | 'ny'>, land: Pt[][], share: Float32Array): Pick<Plot, 'land' | 'share' | 'ways' | 'where' | 'foot'> {
  const where = new Uint8Array((nx + 1) * (ny + 1));
  const foot = new Float64Array(2 * where.length);
  const limits = { sides: Float64Array.from(land.flatMap((r) => r.flatMap((a, i) => [...a, ...r[(i + 1) % r.length]]))) };
  for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) {
    const i = r * (nx + 1) + c;
    let [some, all] = [false, true];
    for (const [dr, dc] of [[-1, -1], [-1, 0], [0, -1], [0, 0]]) {
      const [rr, cc] = [r + dr, c + dc];
      const s = rr < 0 || cc < 0 || rr >= ny || cc >= nx ? 0 : share[rr * nx + cc];
      some ||= s > 0;
      all &&= s > 1 - 1e-6;
    }
    if (!some) continue;
    const p: Pt = [x0 + c * step, y1 - r * step];
    where[i] = 1;
    if (all) continue;
    const { at, d } = justInside(limits, ...p);
    if (d > 2e-3 && odd(land, p)) continue;
    where[i] = 2;
    foot.set(at, 2 * i);
  }
  return { land, share, ways: waysOf(land), where, foot };
}

/** A value of the grid's corners read anywhere on it. */
export function readGrid({ x0, y1, step, nx, ny }: Plot, z: Float32Array, [x, y]: Pt): number {
  const [u, v] = [Math.min(nx, Math.max(0, (x - x0) / step)), Math.min(ny, Math.max(0, (y1 - y) / step))];
  const [c, r] = [Math.min(nx - 1, Math.floor(u)), Math.min(ny - 1, Math.floor(v))];
  const [s, t, i] = [u - c, v - r, r * (nx + 1) + c];
  return (z[i] * (1 - s) + z[i + 1] * s) * (1 - t) + (z[i + nx + 1] * (1 - s) + z[i + nx + 2] * s) * t;
}

const odd = (rings: Pt[][], p: Pt): boolean => rings.reduce((k, r) => k + Number(inside(p, r)), 0) % 2 === 1;
export const onLand = (plot: Plot, p: Pt): boolean => odd(plot.land, p);
/** The finished ground at a point: the natural one outside the parcel, always. */
export const finishedAt = (g: Finished, p: Pt): number => groundAt(groundWith(g), p);
const laid = new WeakMap<Finished, Ground>();
/** The whole ground as it is once the earth is moved: for what is read in the state « with the project ». */
export function groundWith(g: Finished): Ground {
  let got = laid.get(g);
  if (!got) {
    const { ground, x0, y1, step, nx, ny, share, land } = g.plot;
    laid.set(g, (got = { ...ground, patches: [...(ground.patches ?? []), { x0, y1, step, nx, ny, z: g.f, on: { share, land } }] }));
  }
  return got;
}

const INSIDE = 0.02;
/** What stands on the lowest floor: the building's own ground. */
export function standing(blocks: Block[]): Pt[][] {
  let got = stood.get(blocks);
  // The same drawing, the same rings: what is known of them (`laidOut`) serves again at another level.
  if (!got) stood.set(blocks, got = blocks.filter((b) => Math.abs(b.from) < 0.005).flatMap(ringsOf));
  return got;
}
const stood = new WeakMap<Block[], Pt[][]>();

/** Mean altitude of the natural ground under rings, to the centimetre; null when nothing stands there. */
export function meanUnder(ground: Ground, rings: Pt[][]): number | null {
  const one = intersectRings(growRings(rings, 0), [[[-ground.half, -ground.half], [ground.half, -ground.half], [ground.half, ground.half], [-ground.half, ground.half]]]);
  if (!one.length) return null;
  const all = one.flat();
  const step = 0.5;
  // Its cells are those of the world, not of the building: IGN's ground is even within each.
  const [x0, y1] = [Math.floor(Math.min(...all.map((p) => p[0])) / step) * step, Math.ceil(Math.max(...all.map((p) => p[1])) / step) * step];
  const [nx, ny] = [Math.ceil((Math.max(...all.map((p) => p[0])) - x0) / step), Math.ceil((y1 - Math.min(...all.map((p) => p[1]))) / step)];
  const share = shares(one, x0, y1, step, nx, ny);
  let [sum, area] = [0, 0];
  share.forEach((s, i) => {
    if (!s) return;
    sum += s * groundAt(ground, [x0 + ((i % nx) + 0.5) * step, y1 - (Math.floor(i / nx) + 0.5) * step]);
    area += s;
  });
  return area ? Math.round((sum / area) * 100) / 100 : null;
}

/** Pieces of the parcel the building stands on: earth does not jump over the land between two pieces. */
export const touched = (plot: Plot, rings: Pt[][]): number[] => plot.parts.flatMap((p, k) => (intersectRings(rings, p).length ? [k] : []));
const worked = new WeakMap<Plot, Map<string, Plot | null>>();
function plotUnder(plot: Plot, rings: Pt[][]): Plot | null {
  const on = touched(plot, rings);
  if (on.length === plot.parts.length) return plot;
  if (!on.length) return null;
  const known = worked.get(plot) ?? new Map<string, Plot | null>();
  worked.set(plot, known);
  const key = on.join();
  if (!known.has(key)) {
    // The same grid, so that what is drawn around it stays: only the pieces worked are others.
    const land = on.flatMap((k) => plot.parts[k]);
    const mine = plot.limitOf.map((k) => on.includes(k));
    known.set(key, { ...plot, ...onto(plot, land, shares(land, plot.x0, plot.y1, plot.step, plot.nx, plot.ny)), parts: on.map((k) => plot.parts[k]), limit: plot.limit.filter((_, i) => mine[i]), limitOf: plot.limitOf.filter((_, i) => mine[i]).map((k) => on.indexOf(k)) });
  }
  return known.get(key)!;
}

/** Where the building lies on the parcel, and how far from it each corner is: the same at every level. */
interface Lay {
  plot: Plot;
  way: ReturnType<typeof reach> | null;
  edges: { ax: number; ay: number; by: number; dx: number; dy: number; l2: number }[];
  box: number[];
  /** Straight, and staying on the parcel. NaN: not asked yet; -1: under the building. */
  straight: Float64Array;
  round: Float64Array;
}
const laidOut = new WeakMap<Pt[][], { on: Plot; lay: Lay | null }>();
function layOf(all0: Plot, rings: Pt[][]): Lay | null {
  const known = laidOut.get(rings);
  if (known?.on === all0) return known.lay;
  const lay = layOut(all0, rings);
  laidOut.set(rings, { on: all0, lay });
  return lay;
}
function layOut(all0: Plot, rings: Pt[][]): Lay | null {
  const plot = rings.length ? plotUnder(all0, rings) : null;
  if (!plot) return null;
  const whole = growRings(rings, 0);
  // Round the neighbour's land, only what stands on the parcel counts.
  // Taken a little inside: a wall on the limit, rounded to the other side of it, would be seen from nowhere.
  const own = plot.ways ? intersectRings(whole, growRings(plot.land, -INSIDE)) : whole;
  if (!own.length) return null;
  const way = plot.ways && reach(plot.ways, Float64Array.from(own.flatMap((r) => r.flatMap((a, i) => [...a, ...r[(i + 1) % r.length]]))));
  const edges = whole.flatMap((r) => r.map((a, i) => {
    const b = r[(i + 1) % r.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    return { ax: a[0], ay: a[1], by: b[1], dx, dy, l2: dx * dx + dy * dy || 1 };
  }));
  const all = whole.flat();
  const box = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  return { plot, way, edges, box, straight: new Float64Array(plot.n.length).fill(NaN), round: new Float64Array(plot.n.length).fill(NaN) };
}

/** How high a bank stands `e` metres after the flat ground. It never comes down, in steps either: `grade` rests on that. */
export function climb(e: number, ratio: number, steps?: Steps): number {
  if (!steps || e === Infinity) return e / ratio;
  const long = steps.high * ratio + steps.flat;
  const k = Math.floor(e / long);
  return k * steps.high + Math.min(steps.high, (e - k * long) / ratio);
}

/** Null when no part of the building stands on the parcel. */
export function grade(all0: Plot, rings: Pt[][], level: number, { margin, fill, cut, steps }: Rules): Finished | null {
  const lay = layOf(all0, rings);
  if (!lay) return null;
  const { plot, way, edges, box, straight, round } = lay;
  const { nx, ny, step, x0, y1, n, share, where, foot } = plot;
  const f = new Float32Array(n.length);
  /** `d`: from the building's walls. Flat as far as the margin, then the banks. */
  const clamp = (z: number, d: number) => { const e = Math.max(0, d - margin); return Math.min(Math.max(z, level - climb(e, fill, steps)), level + climb(e, cut, steps)); };
  for (let r = 0; r <= ny; r++) {
    const y = y1 - r * step;
    for (let c = 0; c <= nx; c++) {
      const x = x0 + c * step;
      const i = r * (nx + 1) + c;
      const z = n[i];
      if (!where[i]) { f[i] = z; continue; }
      // Never farther than the building itself: what is untouched at that distance is untouched.
      const near = Math.hypot(Math.max(box[0] - x, 0, x - box[1]), Math.max(box[2] - y, 0, y - box[3]));
      if (clamp(z, near) === z) { f[i] = z; continue; }
      let d = straight[i];
      if (Number.isNaN(d)) {
        let d2 = Infinity;
        let under = false;
        for (const e of edges) {
          const [px, py] = [x - e.ax, y - e.ay];
          const t = Math.max(0, Math.min(1, (px * e.dx + py * e.dy) / e.l2));
          const [qx, qy] = [px - t * e.dx, py - t * e.dy];
          d2 = Math.min(d2, qx * qx + qy * qy);
          if (e.ay > y !== e.by > y && px < (py / e.dy) * e.dx) under = !under;
        }
        straight[i] = d = under ? -1 : Math.sqrt(d2);
      }
      if (d < 0) { f[i] = level; continue; }
      // Straight is the shortest there is: too far that way, untouched.
      f[i] = clamp(z, d);
      if (!way || f[i] === z) continue;
      if (Number.isNaN(round[i])) round[i] = Math.max(d, (where[i] === 2 ? way(foot[2 * i], foot[2 * i + 1], x, y) : way(x, y, x, y)) - INSIDE);
      f[i] = clamp(z, round[i]);
    }
  }
  let [dug, brought, deepest, highest] = [0, 0, 0, 0];
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const s = share[r * nx + c];
    if (!s) continue;
    const i = r * (nx + 1) + c;
    let [less, more] = [0, 0];
    for (const k of [i, i + 1, i + nx + 1, i + nx + 2]) {
      const d = f[k] - n[k];
      if (d < 0) less -= d; else more += d;
      if (s === 1) { deepest = Math.max(deepest, -d); highest = Math.max(highest, d); }
    }
    dug += less * s;
    brought += more * s;
  }
  const area = (step * step) / 4;
  const [walls, against]: Held[] = [{ length: 0, high: 0, at: null }, { length: 0, high: 0, at: null }];
  const walled = growRings(rings, 0.05);
  for (const [a, b] of plot.limit) {
    const d = [a, b].map((p) => readGrid(plot, f, p) - readGrid(plot, n, p));
    for (const v of d) { deepest = Math.max(deepest, -v); highest = Math.max(highest, v); }
    const most = Math.max(...d.map(Math.abs));
    if (most <= WALL) continue;
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const w = odd(walled, mid) ? against : walls;
    w.length += Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (most <= w.high) continue;
    w.high = most;
    const p = Math.abs(d[0]) > Math.abs(d[1]) ? a : b;
    w.at = { p, z: Math.max(readGrid(plot, f, p), readGrid(plot, n, p)) };
  }
  return { kind: 'fini', plot, level, f, dug: dug * area, brought: brought * area, deepest, highest, walls, against };
}

/** m³ as they can be read: these compare options, they are no survey. */
export function cubic(v: number): string {
  const a = Math.abs(v);
  return a < 2.5 ? 'moins de 5 m³' : `${(a > 100 ? Math.round(a / 10) * 10 : Math.round(a / 5) * 5).toLocaleString('fr-FR')} m³`;
}
