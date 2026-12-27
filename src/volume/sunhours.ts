/**
 * Hours of direct sun on the ground over one day: neighbours as straight prisms or,
 * where LiDAR exists, as measured from above. Pure geometry: no weather.
 */

import type { Pt } from './frame';
import { hitRelief, type Relief } from './roofs';
import { ringsOf, topOf, type Block } from './blocks';
import { groundAt, type Ground, type Neighbour } from './site3d';
import { sunPosition, sunVector } from './sunpos';

/** Very low sun is not counted: its shadows come from beyond the loaded neighbours. */
export const MIN_ALTITUDE = 5;
export const STEP_MIN = 10;
const MARGIN = 20;
const TARGET_CELLS = 20000;

export interface Occluder {
  rings: Pt[][];
  /** Altitude (m NGF) of the top. */
  top: number;
  /** Underside of a volume that does not reach the ground; the sun passes below it. */
  bottom?: number;
}

export interface SunGrid {
  /** West and north edges, cell size (m). Row 0 is the north. */
  x0: number;
  y1: number;
  cell: number;
  cols: number;
  rows: number;
  /** Hours; NaN under a building. */
  hours: Float32Array;
  /** Hours on open ground that day. */
  max: number;
}

/** `measured`: heights come from the survey, so buildings whose height BD TOPO does not know count too. */
export function occluders(neighbours: Neighbour[], withExisting: boolean, measured = false): Occluder[] {
  return neighbours
    .filter((n) => (measured || (n.height !== null && Number.isFinite(n.groundZ))) && (withExisting || !n.onParcel))
    .map((n) => ({ rings: [n.ring, ...n.holes], top: n.groundZ + (n.height ?? 0) }));
}

/** The project's volumes. Those on the lowest floor go down to the ground, whatever its slope. */
export const projectOccluders = (blocks: Block[], baseZ: number): Occluder[] =>
  blocks.map((b) => ({ rings: ringsOf(b), top: baseZ + topOf(b), ...(b.from > 0.01 ? { bottom: baseZ + b.from } : {}) }));

export function insideRings([x, y]: Pt, rings: Pt[][]): boolean {
  let odd = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[j];
      const [bx, by] = r[i];
      if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd;
    }
  }
  return odd;
}

/** Sun directions of a day, one per time step, starting at `midnight` (UTC instant). */
export function daySun(midnight: Date, lon: number, lat: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let m = STEP_MIN / 2; m < 1440; m += STEP_MIN) {
    const s = sunPosition(new Date(midnight.getTime() + m * 60_000), lon, lat);
    if (s.altitudeDeg > MIN_ALTITUDE) out.push(sunVector(s));
  }
  return out;
}

export function sunGridFor(parcel: Pt[]): Omit<SunGrid, 'hours' | 'max'> {
  const xs = parcel.map((p) => p[0]);
  const ys = parcel.map((p) => p[1]);
  const x0 = Math.min(...xs) - MARGIN;
  const y1 = Math.max(...ys) + MARGIN;
  const w = Math.max(...xs) + MARGIN - x0;
  const h = y1 - Math.min(...ys) + MARGIN;
  const cell = Math.max(0.25, Math.sqrt((w * h) / TARGET_CELLS));
  return { x0, y1, cell, cols: Math.ceil(w / cell), rows: Math.ceil(h / cell) };
}

export const cellCentre = (g: Pick<SunGrid, 'x0' | 'y1' | 'cell'>, c: number, r: number): Pt =>
  [g.x0 + (c + 0.5) * g.cell, g.y1 - (r + 0.5) * g.cell];

type Cells = Omit<SunGrid, 'hours' | 'max'>;

/** Everything that stays put while the project is edited: the shade of the neighbours, step by step. */
export interface SunBase {
  g: Cells;
  suns: [number, number, number][];
  z: Float32Array;
  zMin: number;
  built: Uint8Array;
  /** One layer of cells per time step: 1 = shaded by a neighbour or under one. */
  shade: Uint8Array;
}

/** Marks the cells standing under a block. */
function stamp(g: Cells, b: Occluder, built: Uint8Array): void {
  const pts = b.rings.flat();
  if (!pts.length) return;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const c1 = Math.min(g.cols - 1, Math.ceil((Math.max(...xs) - g.x0) / g.cell));
  const r1 = Math.min(g.rows - 1, Math.ceil((g.y1 - Math.min(...ys)) / g.cell));
  for (let r = Math.max(0, Math.floor((g.y1 - Math.max(...ys)) / g.cell) - 1); r <= r1; r++) {
    for (let c = Math.max(0, Math.floor((Math.min(...xs) - g.x0) / g.cell) - 1); c <= c1; c++) {
      if (insideRings(cellCentre(g, c, r), b.rings)) built[r * g.cols + c] = 1;
    }
  }
}

/** Walls as flat numbers: ax, ay, bx - ax, by - ay. */
const wallsOf = (b: Occluder): Float64Array => Float64Array.from(b.rings.flatMap((r) => r.flatMap((a, i) => {
  const c = r[(i + 1) % r.length];
  return [a[0], a[1], c[0] - a[0], c[1] - a[1]];
})));

/** Adds one block's shadow for one sun direction. */
function cast(g: Cells, z: Float32Array, zMin: number, top: number, w: Float64Array, [sx, sy, sz]: [number, number, number], shade: Uint8Array, bottom?: number): void {
  const flat = Math.hypot(sx, sy);
  const ux = sx / flat;
  const uy = sy / flat;
  const rise = sz / flat;
  const reach = (top - zMin) / rise;
  if (reach <= 0) return;
  // The shadow lies in the block's box swept away from the sun, between two lines along the sun's direction.
  let [bx0, bx1, by0, by1, s0, s1] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < w.length; i += 4) {
    const [x, y] = [w[i], w[i + 1]];
    const s = x * uy - y * ux;
    bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x);
    by0 = Math.min(by0, y); by1 = Math.max(by1, y);
    s0 = Math.min(s0, s); s1 = Math.max(s1, s);
  }
  const c0 = Math.max(0, Math.floor((Math.min(bx0, bx0 - ux * reach) - g.x0) / g.cell - 0.5));
  const c1 = Math.min(g.cols - 1, Math.ceil((Math.max(bx1, bx1 - ux * reach) - g.x0) / g.cell - 0.5));
  const r0 = Math.max(0, Math.floor((g.y1 - Math.max(by1, by1 - uy * reach)) / g.cell - 0.5));
  const r1 = Math.min(g.rows - 1, Math.ceil((g.y1 - Math.min(by0, by0 - uy * reach)) / g.cell - 0.5));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const i = r * g.cols + c;
      if (shade[i]) continue;
      const px = g.x0 + (c + 0.5) * g.cell;
      const py = g.y1 - (r + 0.5) * g.cell;
      const s = px * uy - py * ux;
      if (s < s0 || s > s1) continue;
      const limit = (top - z[i]) / rise;
      const free = bottom === undefined ? 0 : (bottom - z[i]) / rise; // the ray is still under the volume before this
      const hits: number[] = [];
      for (let e = 0; e < w.length; e += 4) {
        // Ray p + t·u against wall a + v·d: hit in front, before the ray clears the roof.
        const det = w[e + 2] * uy - w[e + 3] * ux;
        if (det === 0) continue;
        const qx = w[e] - px;
        const qy = w[e + 1] - py;
        const t = (w[e + 2] * qy - w[e + 3] * qx) / det;
        const v = (ux * qy - uy * qx) / det;
        if (free > 0) {
          if (t > 0 && v >= 0 && v < 1) hits.push(t);
          continue;
        }
        if (t > 0 && t < limit && v >= 0 && v <= 1) {
          shade[i] = 1;
          break;
        }
      }
      if (free <= 0) continue;
      // Raised volume: shaded where the ray is inside its outline between its underside and its roof.
      hits.sort((a, b) => a - b);
      if (hits.length % 2) hits.unshift(0);
      for (let e = 0; e < hits.length; e += 2) if (hits[e] < limit && hits[e + 1] > free) shade[i] = 1;
    }
  }
}

/** The slow part, done once per site and day, in short slices. Null when `cancelled()` turns true. */
export async function prepareSun(
  parcel: Pt[], blocks: Occluder[], suns: [number, number, number][], ground: Ground | null, flatZ: number, cancelled: () => boolean = () => false, relief: Relief | null = null,
): Promise<SunBase | null> {
  const g = sunGridFor(parcel);
  const n = g.cols * g.rows;
  const z = new Float32Array(n);
  const built = new Uint8Array(n);
  let zMin = Infinity;
  for (let i = 0; i < n; i++) {
    z[i] = ground ? groundAt(ground, cellCentre(g, i % g.cols, Math.floor(i / g.cols))) : flatZ;
    zMin = Math.min(zMin, z[i]);
  }
  for (const b of blocks) stamp(g, b, built);
  const walls = blocks.map(wallsOf);
  const shade = new Uint8Array(n * suns.length);
  let slice = performance.now();
  for (let k = 0; k < suns.length; k++) {
    if (performance.now() - slice > 12) {
      await new Promise((r) => setTimeout(r));
      if (cancelled()) return null;
      slice = performance.now();
    }
    const layer = shade.subarray(k * n, (k + 1) * n);
    layer.set(built);
    if (!relief) blocks.forEach((b, j) => cast(g, z, zMin, b.top, walls[j], suns[k], layer));
    else {
      for (let i = 0; i < n; i++) {
        // Starts a little ahead: the measured wall may overlap the free cell at its foot.
        if (!layer[i] && hitRelief(relief, [...cellCentre(g, i % g.cols, Math.floor(i / g.cols)), z[i] + 0.1], suns[k], 0.75) !== null) layer[i] = 1;
      }
    }
  }
  return { g, suns, z, zMin, built, shade };
}

/** The fast part, redone on every edit: the project's own shadow. No volume = the site without it. */
export function sunWith(base: SunBase, project: Occluder[]): SunGrid {
  const { g, suns, z, zMin } = base;
  const n = g.cols * g.rows;
  const built = base.built.slice();
  const lit = new Uint16Array(n);
  const layer = new Uint8Array(n);
  const walls = project.map(wallsOf);
  for (const b of project) if (b.bottom === undefined) stamp(g, b, built);
  for (let k = 0; k < suns.length; k++) {
    layer.set(base.shade.subarray(k * n, (k + 1) * n));
    project.forEach((b, j) => cast(g, z, zMin, b.top, walls[j], suns[k], layer, b.bottom));
    for (let i = 0; i < n; i++) lit[i] += 1 - layer[i];
  }
  const hours = Float32Array.from(lit, (v, i) => (built[i] ? NaN : (v * STEP_MIN) / 60));
  return { ...g, hours, max: (suns.length * STEP_MIN) / 60 };
}

/** Mean hours on the ground around the parcel, with and without the project, over the same cells. */
export function aroundMeans(withIt: SunGrid, without: SunGrid, parcel: Pt[]): { with: number; without: number } | null {
  let [a, b, k] = [0, 0, 0];
  for (let i = 0; i < withIt.hours.length; i++) {
    if (Number.isNaN(withIt.hours[i]) || insideRings(cellCentre(withIt, i % withIt.cols, Math.floor(i / withIt.cols)), [parcel])) continue;
    a += withIt.hours[i];
    b += without.hours[i];
    k++;
  }
  return k ? { with: a / k, without: b / k } : null;
}

/** Hours at a point, null outside the map or under a building. */
export function hoursAt(g: SunGrid, [x, y]: Pt): number | null {
  const c = Math.floor((x - g.x0) / g.cell);
  const r = Math.floor((g.y1 - y) / g.cell);
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return null;
  const h = g.hours[r * g.cols + c];
  return Number.isNaN(h) ? null : h;
}

/** Shade dark, sun light: one hue, six steps, the same in both themes. The map is a continuous area, so its lightest step may sit close to the paper. */
export const RAMP = ['#4f2f0c', '#744713', '#99621f', '#bb8033', '#d8a24f', '#f0c778'];
/** Class starts (h). Fixed, so two dates or two designs compare by colour; finer where dense streets differ. */
export const BREAKS = [0, 1, 2, 3, 4, 6];
export const classOf = (h: number): number => BREAKS.filter((b) => h >= b - 1e-6).length - 1;

/** Unbuilt ground of the parcel: share (0..1) per class, and mean hours. Shares, not m²: cells are too coarse for areas. Null when nothing is free. */
export function parcelSummary(g: SunGrid, parcel: Pt[]): { shares: number[]; mean: number } | null {
  const count = RAMP.map(() => 0);
  let sum = 0;
  let k = 0;
  for (let i = 0; i < g.hours.length; i++) {
    const h = g.hours[i];
    if (Number.isNaN(h) || !insideRings(cellCentre(g, i % g.cols, Math.floor(i / g.cols)), [parcel])) continue;
    count[classOf(h)]++;
    sum += h;
    k++;
  }
  return k ? { shares: count.map((c) => c / k), mean: sum / k } : null;
}

/** One pixel per cell, transparent inside buildings. Both views draw this same image. */
export function paint(g: SunGrid): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = g.cols;
  cv.height = g.rows;
  const ctx = cv.getContext('2d')!;
  for (let i = 0; i < g.hours.length; i++) {
    const c = i % g.cols;
    const r = Math.floor(i / g.cols);
    let h = g.hours[i];
    // A cell half under a wall borrows its neighbour's colour, so no gap shows at the foot of the wall.
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (!Number.isNaN(h)) break;
      if (c + dc >= 0 && c + dc < g.cols && r + dr >= 0 && r + dr < g.rows) h = g.hours[i + dc + dr * g.cols];
    }
    if (Number.isNaN(h)) continue;
    ctx.fillStyle = RAMP[classOf(h)];
    ctx.fillRect(c, r, 1, 1);
  }
  return cv;
}
