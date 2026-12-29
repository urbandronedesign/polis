/**
 * The ground that answers to the building (design/adaptive-ground-plan.md §4). The natural ground N is never changed; the finished
 * ground F is worked out from it each time: flat at the building's level, then banks at a given ratio until they meet N, on the
 * parcel only, and without crossing the neighbour's land (ways.ts). Where they do not meet at its limit, the step is a
 * retaining wall. Volumes at several levels are as many platforms (design/platforms-plan.md §2): where there is no room for a bank
 * between two of them, a wall stands. Pure.
 */

import type { Block } from '../blocks';
import { grounded, ringsOf } from '../blocks';
import { signedArea, type Pt } from '../frame';
import { growRings, inside, intersectRings } from '../shape';
import { cellsAround, groundAt, type Ground } from '../site3d';
import { heightAt, type End, type Split } from './faces';
import type { Rules, Steps } from './part';
import { justInside, reach, waysOf, type Ways } from './ways';

export { LIMITS, RULES, type Rules } from './part';
/** A lower step at the limit is not called a wall. */
export const WALL = 0.2;
/** Down to this, a step between two platforms is drawn upright, though not counted: a wall fades out, it does not end in a slope. */
const DRAWN = 0.02;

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

/** Volumes on the ground at one level, whether they touch or not: their rings, seen from above. */
export interface Platform { level: number; rings: Pt[][] }

/** The finished ground. Not a `Ground` (see `groundWith`), so that nothing reads one for the other by mistake. */
export interface Finished {
  kind: 'fini';
  plot: Plot;
  /** Altitude of the platform; of the lowest one when there are several. */
  level: number;
  /** Those that touch the parcel, the lowest first. */
  platforms: Platform[];
  /** At each corner, the platform (its place in the list) whose flat ground or bank is there. Nothing to read where the ground is untouched. */
  of: Uint16Array;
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
  /** Between two platforms, in the open; `buried`: where two volumes touch, inside the building. */
  between: Held;
  buried: Held;
  /** Cells that such a wall crosses, by their place in the grid (row by row): `f` alone would make a slope of it. */
  splits: Map<number, Split>;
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
export function finishedAt(g: Finished, p: Pt): number {
  const cut = heightAt(g, p);
  return cut !== null && onLand(g.plot, p) ? cut : groundAt(groundWith(g), p);
}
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
  if (!got) stood.set(blocks, got = blocks.filter((b) => !b.air && Math.abs(b.from) < 0.005).flatMap(ringsOf));
  return got;
}
const stood = new WeakMap<Block[], Pt[][]>();

const levels = new WeakMap<Block[], Platform[]>();
/** What stands on the ground, level by level (from ±0,00, to the centimetre), the lowest first. */
export function platformsOf(blocks: Block[]): Platform[] {
  let got = levels.get(blocks);
  if (!got) {
    const on = grounded(blocks);
    const by = new Map<number, Block[]>();
    for (const b of blocks) if (on.has(b.id)) { const z = Math.round(b.from * 100) / 100 || 0; by.set(z, [...(by.get(z) ?? []), b]); }
    levels.set(blocks, got = [...by].sort((a, b) => a[0] - b[0]).map(([level, all]) => ({ level, rings: together(all) })));
  }
  return got;
}
/** The same outlines, the same rings: a platform that did not move keeps what is known of it while another one slides. */
function together(all: Block[]): Pt[][] {
  const key = all.flatMap((b) => [b.outline, ...b.holes]);
  const known = rung.get(key[0]);
  if (known && known.key.length === key.length && known.key.every((r, i) => r === key[i])) return known.rings;
  const rings = all.flatMap(ringsOf);
  rung.set(key[0], { key, rings });
  return rings;
}
const rung = new WeakMap<Pt[], { key: Pt[][]; rings: Pt[][] }>();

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
function plotUnder(plot: Plot, on: number[]): Plot | null {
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
const laidOut = new WeakMap<Pt[][], { on: Plot; pieces: number[]; plot: Plot | null; lay: Lay | null }>();
/** All on the same pieces of the parcel: those that one of them at least stands on. */
function laysOf(all0: Plot, on: Platform[]): (Lay | null)[] {
  const known = on.map(({ rings }) => {
    let k = laidOut.get(rings);
    if (k?.on !== all0) laidOut.set(rings, k = { on: all0, pieces: rings.length ? touched(all0, rings) : [], plot: null, lay: null });
    return k;
  });
  const pieces = known.length === 1 ? known[0].pieces : all0.parts.flatMap((_, i) => (known.some((k) => k.pieces.includes(i)) ? [i] : []));
  const plot = pieces.length ? plotUnder(all0, pieces) : null;
  return known.map((k, i) => {
    if (!plot || !k.pieces.length) return null;
    if (k.plot !== plot) [k.plot, k.lay] = [plot, layOut(plot, on[i].rings)];
    return k.lay;
  });
}
function layOut(plot: Plot, rings: Pt[][]): Lay | null {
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
export const grade = (plot: Plot, rings: Pt[][], level: number, rules: Rules): Finished | null => gradeAll(plot, [{ level, rings }], rules);

/** What `groundRule` found at the last point asked: the altitude, the platform it comes from, and which side of a wall it is on (0: none near). */
interface Found { z: number; of: number; side: number }
/**
 * The rule of the ground between platforms (design/platforms-plan.md §2). Each one holds the ground between the bank that goes down
 * from it and the one that goes up; where two of them cannot both, the nearest platform wins, and a wall stands at equal distance.
 *
 * Distances are asked for as late as possible: to the box around the building, then straight, then on the parcel. Each is never
 * longer than the next, so an answer that does not depend on the platforms left at the first ones is final.
 *
 * Between two platforms, the bank that goes up can be made of brought earth, and the one that goes down cut in the ground: each then
 * keeps the gentler of the two slopes. Elsewhere this changes nothing.
 */
function groundRule(lays: Lay[], on: Platform[], { margin, fill, cut, steps }: Rules) {
  const K = lays.length;
  const { plot } = lays[0];
  const [dist, low, high] = [new Float64Array(K), new Float64Array(K), new Float64Array(K)];
  /** How well each distance is known: 0, 1, 2 as above. */
  const known = new Uint8Array(K);
  const last = plot.ways ? 2 : 1;
  const gentle = Math.max(fill, cut);
  /** The natural ground at the point asked. */
  let natural = 0;
  const found: Found = { z: 0, of: 0, side: 0 };
  const say = (z: number, of: number, side: number): Found => { found.z = z; found.of = of; found.side = side; return found; };
  const set = (k: number, d: number): void => {
    dist[k] = d;
    // Flat as far as the margin, then the banks.
    const e = Math.max(0, d - margin);
    const { level } = on[k];
    low[k] = level - climb(e, fill, steps);
    high[k] = level + climb(e, cut, steps);
    if (K === 1) return;
    if (gentle > fill && natural > low[k]) low[k] = Math.min(natural, level - climb(e, gentle, steps));
    if (gentle > cut && natural < high[k]) high[k] = Math.max(natural, level + climb(e, gentle, steps));
  };
  /** From the walls of the building, as the crow flies; -1 under it. `i`: the corner of the grid, -1 for any other point. */
  function straight(k: number, x: number, y: number, i: number): number {
    const lay = lays[k];
    if (i >= 0 && !Number.isNaN(lay.straight[i])) return lay.straight[i];
    let d2 = Infinity;
    let under = false;
    for (const e of lay.edges) {
      const [px, py] = [x - e.ax, y - e.ay];
      const t = Math.max(0, Math.min(1, (px * e.dx + py * e.dy) / e.l2));
      const [qx, qy] = [px - t * e.dx, py - t * e.dy];
      d2 = Math.min(d2, qx * qx + qy * qy);
      if (e.ay > y !== e.by > y && px < (py / e.dy) * e.dx) under = !under;
    }
    const d = under ? -1 : Math.sqrt(d2);
    if (i >= 0) lay.straight[i] = d;
    return d;
  }
  function round(k: number, x: number, y: number, i: number): number {
    const { way, round: had } = lays[k];
    if (i >= 0 && !Number.isNaN(had[i])) return had[i];
    let [qx, qy] = [x, y];
    if (i >= 0) { if (plot.where[i] === 2) [qx, qy] = [plot.foot[2 * i], plot.foot[2 * i + 1]]; }
    else if (!odd(plot.land, [x, y])) [qx, qy] = justInside(plot.ways!, x, y).at;
    const d = Math.max(dist[k], way!(qx, qy, x, y) - INSIDE);
    if (i >= 0) had[i] = d;
    return d;
  }
  /** One step better. True when the point is under that platform's volumes. */
  function closer(k: number, x: number, y: number, i: number): boolean {
    if (known[k] === 0) {
      const d = straight(k, x, y, i);
      if (d < 0) return true;
      known[k] = 1;
      set(k, d);
    } else {
      known[k] = 2;
      set(k, round(k, x, y, i));
    }
    return false;
  }
  /** Under a volume, its level; where two overlap on plan, the lower one. */
  function under(x: number, y: number, i: number): Found {
    for (let k = 0; ; k++) if (inBox(lays[k].box, x, y) && straight(k, x, y, i) < 0) return say(on[k].level, k, 1 + k);
  }
  /** `z`: the natural ground there. The answer is written over by the next one. */
  function at(x: number, y: number, z: number, i = -1): Found {
    natural = z;
    for (let k = 0; k < K; k++) {
      const { box } = lays[k];
      known[k] = 0;
      set(k, Math.hypot(Math.max(box[0] - x, 0, x - box[1]), Math.max(box[2] - y, 0, y - box[3])));
    }
    for (;;) {
      let [a, b] = [0, 0];
      for (let k = 1; k < K; k++) { if (low[k] > low[a]) a = k; if (high[k] < high[b]) b = k; }
      if (low[a] <= z && z <= high[b]) return say(z, 0, 0);
      if (known[a] < last) { if (closer(a, x, y, i)) return under(x, y, i); continue; }
      if (known[b] < last) { if (closer(b, x, y, i)) return under(x, y, i); continue; }
      if (low[a] <= high[b]) return z < low[a] ? say(low[a], a, 0) : say(high[b], b, 0);
      let near = 0;
      for (let k = 1; k < K; k++) if (dist[k] < dist[near] || (dist[k] === dist[near] && known[k] < known[near])) near = k;
      if (known[near] < last) { if (closer(near, x, y, i)) return under(x, y, i); continue; }
      const up = dist[a] <= dist[b];
      // Beside a third platform, never farther from its level than its own banks go.
      const f = Math.min(Math.max(up ? low[a] : high[b], low[near]), high[near]);
      return say(f, f === low[a] ? a : f === high[b] ? b : near, 1 + K + 2 * near + Number(up));
    }
  }
  /** Volumes that are there, or almost: the lowest one of them, -1 for none. */
  const beside = (x: number, y: number): number => lays.findIndex((l, k) => inBox(l.box, x, y, TOUCH) && straight(k, x, y, -1) <= TOUCH);
  return { at, beside };
}
/** Two volumes nearer than this (m) from the wall between them touch. */
const TOUCH = 0.05;
const inBox = (b: number[], x: number, y: number, by = 0): boolean => x >= b[0] - by && x <= b[1] + by && y >= b[2] - by && y <= b[3] + by;

/** Volumes at several levels. Null when none of them stands on the parcel. */
export function gradeAll(all0: Plot, all: Platform[], rules: Rules): Finished | null {
  const order = [...all].sort((a, b) => a.level - b.level);
  const got = laysOf(all0, order);
  const platforms = order.filter((_, k) => got[k]);
  const lays = got.filter((l) => l !== null);
  if (!lays.length) return null;
  const { plot } = lays[0];
  const { nx, ny, step, x0, y1, n, share, where } = plot;
  const f = new Float32Array(n.length);
  const of = new Uint16Array(n.length);
  const side = new Uint16Array(n.length);
  const rule = groundRule(lays, platforms, rules);
  for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) {
    const i = r * (nx + 1) + c;
    if (!where[i]) { f[i] = n[i]; continue; }
    const at = rule.at(x0 + c * step, y1 - r * step, n[i], i);
    f[i] = at.z;
    of[i] = at.of;
    side[i] = at.side;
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
  const walled = growRings(platforms.flatMap((p) => p.rings), 0.05);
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
  return { kind: 'fini', plot, level: platforms[0].level, platforms, of, f, dug: dug * area, brought: brought * area, deepest, highest, walls, against, ...wallsBetween(plot, f, side, rule, lays.length) };
}

/**
 * Walls between platforms, cell by cell: where two corners are not on the same side, the step between them is looked for by halving,
 * on the exact ground and not on the grid. The wall goes from one side of the cell to the other.
 */
function wallsBetween(plot: Plot, f: Float32Array, side: Uint16Array, rule: ReturnType<typeof groundRule>, count: number): Pick<Finished, 'between' | 'buried' | 'splits'> {
  const none = (): Held => ({ length: 0, high: 0, at: null });
  const out = { between: none(), buried: none(), splits: new Map<number, Split>() };
  if (count < 2) return out;
  const { nx, ny, step, x0, y1, n, share } = plot;
  const w = nx + 1;
  /** `z`: beside the first corner, then beside the second. */
  interface Cross { p: Pt; z: [number, number]; high: number; buried: boolean }
  const crosses = new Map<number, Cross | null>();
  function cross(i: number, j: number): Cross | null {
    if (side[i] === side[j] || Math.abs(f[i] - f[j]) <= DRAWN) return null;
    const key = 2 * i + Number(j === i + 1);
    const had = crosses.get(key);
    if (had !== undefined) return had;
    const at = (k: number): Pt => [x0 + (k % w) * step, y1 - Math.floor(k / w) * step];
    let [p, q, zp, zq] = [at(i), at(j), f[i], f[j]];
    for (let k = 0; k < 7; k++) {
      const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      const { z } = rule.at(...m, readGrid(plot, n, m));
      if (Math.abs(z - zp) > Math.abs(z - zq)) [q, zq] = [m, z]; else [p, zp] = [m, z];
    }
    const high = Math.abs(zp - zq);
    let one: Cross | null = null;
    if (high > DRAWN) {
      const [a, b] = high > WALL ? [rule.beside(...p), rule.beside(...q)] : [-1, -1];
      one = { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], z: [zp, zq], high, buried: a >= 0 && b >= 0 };
    }
    crosses.set(key, one);
    return one;
  }
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const s = share[r * nx + c];
    const i = r * w + c;
    if (!s || (side[i] === side[i + 1] && side[i] === side[i + w] && side[i] === side[i + w + 1])) continue;
    // Round the cell: south, east, north, west (faces.ts). East and north are met from their second corner.
    const round = [cross(i + w, i + w + 1), cross(i + 1, i + w + 1), cross(i, i + 1), cross(i, i + w)];
    const all = round.filter((x) => x !== null);
    if (!all.length) continue;
    // What of it is on the parcel: a wall along the limit, or a jump over the neighbour's land, which is none.
    const onIt = (p: Pt, q: Pt): number => (s > 1 - 1e-6 ? 1 : [1, 3, 5, 7].filter((k) => odd(plot.land, [p[0] + ((q[0] - p[0]) * k) / 8, p[1] + ((q[1] - p[1]) * k) / 8])).length / 4);
    // Two ends: straight across. One, the wall stops there; three or four, it branches: each goes to the middle.
    const middle = (l: Cross[]): Pt => (l.length === 1 ? [x0 + (c + 0.5) * step, y1 - (r + 0.5) * step] : [0, 1].map((k) => l.reduce((t, e) => t + e.p[k], 0) / l.length) as Pt);
    out.splits.set(r * nx + c, { mid: middle(all), ends: round.flatMap((e, k): End[] => (e ? [{ p: e.p, side: k, z: k === 1 || k === 2 ? [e.z[1], e.z[0]] : e.z }] : [])) });
    const ends = all.filter((e) => e.high > WALL);
    if (!ends.length) continue;
    const mid = middle(ends);
    for (const e of ends) {
      const to = e.buried ? out.buried : out.between;
      to.length += Math.hypot(e.p[0] - mid[0], e.p[1] - mid[1]) * onIt(e.p, mid);
      if (e.high > to.high && (s > 1 - 1e-6 || odd(plot.land, e.p))) { to.high = e.high; to.at = { p: e.p, z: Math.max(...e.z) }; }
    }
  }
  return out;
}

/** m³ as they can be read: these compare options, they are no survey. */
export function cubic(v: number): string {
  const a = Math.abs(v);
  return a < 2.5 ? 'moins de 5 m³' : `${(a > 100 ? Math.round(a / 10) * 10 : Math.round(a / 5) * 5).toLocaleString('fr-FR')} m³`;
}
