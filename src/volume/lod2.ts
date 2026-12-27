/**
 * Roof shapes of the neighbouring buildings (LoD2), worked out from IGN's LiDAR HD heights. Pure: no DOM, no network.
 *
 * The heights are never meshed as they are. For each BD TOPO footprint: flat patches are found in the 0.5 m heights,
 * their directions are straightened on the walls, the lines where they meet or step are drawn right across the
 * footprint, and each piece between the lines takes the plane that explains its heights best. Faces are therefore true
 * planes with straight edges. A building the heights do not explain stays a flat block, and says so.
 * Chimneys, dormers, lift housings and parapets are left out.
 */

import { areaPathsD, EndType, FillRule, inflatePathsD, intersectD, JoinType, type PathsD } from 'clipper2-ts';
import { Earcut } from 'three/src/extras/Earcut.js';
import { ccw, signedArea, type Pt } from './frame';
import { groundAt, type Ground } from './site3d';

export type P3 = [number, number, number];
export type RoofKind = 'plat' | 'monopente' | 'deux-pans' | 'croupe' | 'mansarde' | 'complexe' | 'inconnu';
/** `plans`: planes found in the heights. `plat`: one measured height, too small for its form to be read. `bloc`: BD TOPO's block, not measured. */
export type RoofMethod = 'plans' | 'plat' | 'bloc';

export interface RoofFace {
  /** Counter-clockwise from above, z in m NGF. */
  ring: P3[];
  /** Clockwise. */
  holes?: P3[][];
  /** Degrees; 0 = level. */
  slope: number;
  /** The way the water runs: degrees clockwise from north. Null when level. */
  azimuth: number | null;
  /** m² of roof covering, along the slope. */
  area: number;
}

export interface Roof {
  id?: string;
  kind: RoofKind;
  method: RoofMethod;
  /** Why it is not drawn from its planes, or what to beware of (French). Empty when nothing. */
  note: string;
  faces: RoofFace[];
  /** Foot of the walls, m NGF. */
  base: number;
  /** Lowest eaves of the main roof, and highest point, m NGF. Null when not measured. */
  gutter: number | null;
  ridge: number | null;
  /** Model against heights inside the footprint, border cells left out, dormers and chimneys included (m). Null when not measured. */
  rmse: number | null;
  p90: number | null;
  /** Share of the footprint within 0.5 m of the measured heights. */
  coverage: number;
  /** m² of the footprint found at ground level: a courtyard BD TOPO does not draw. */
  open: number;
  /** Declared to the tax office, not measured. Null when unknown. */
  material: string | null;
  source: string;
}

/** Square of heights centred on the site, row 0 = north. */
export interface Heights { z: Float32Array; n: number; half: number }

export interface Footprint {
  id?: string;
  ring: Pt[];
  holes: Pt[][];
  /** BD TOPO: height, foot of the walls and eaves. */
  height: number | null;
  groundZ: number;
  /** BD TOPO's two-digit code. */
  roofCode?: string | null;
}

// --- small tools ---------------------------------------------------------------

interface Plane { a: number; b: number; c: number }
const at = (p: Plane, x: number, y: number): number => p.a * x + p.b * y + p.c;
const steep = (p: Plane): number => Math.hypot(p.a, p.b);
const DEG = 180 / Math.PI;

/** Running sums of a least-squares plane. */
class Sums {
  n = 0; x = 0; y = 0; z = 0; xx = 0; xy = 0; yy = 0; xz = 0; yz = 0; zz = 0;
  add(x: number, y: number, z: number): void {
    this.n++; this.x += x; this.y += y; this.z += z;
    this.xx += x * x; this.xy += x * y; this.yy += y * y; this.xz += x * z; this.yz += y * z; this.zz += z * z;
  }
  merge(o: Sums): Sums {
    const s = new Sums();
    for (const k of ['n', 'x', 'y', 'z', 'xx', 'xy', 'yy', 'xz', 'yz', 'zz'] as const) s[k] = this[k] + o[k];
    return s;
  }
  private centred() {
    const n = this.n;
    return { mx: this.x / n, my: this.y / n, mz: this.z / n, xx: this.xx - this.x * this.x / n, xy: this.xy - this.x * this.y / n, yy: this.yy - this.y * this.y / n, xz: this.xz - this.x * this.z / n, yz: this.yz - this.y * this.z / n, zz: this.zz - this.z * this.z / n };
  }
  fit(): { p: Plane; rms: number } {
    const k = this.centred();
    const det = k.xx * k.yy - k.xy * k.xy;
    let [a, b] = [0, 0];
    if (det > 1e-6 * (k.xx + k.yy) ** 2) { a = (k.xz * k.yy - k.yz * k.xy) / det; b = (k.yz * k.xx - k.xz * k.xy) / det; }
    return { p: { a, b, c: k.mz - a * k.mx - b * k.my }, rms: Math.sqrt(Math.max(0, k.zz - a * k.xz - b * k.yz) / this.n) };
  }
  /** Best plane that rises along the unit vector `d` only; `g` fixes its steepness too. */
  along(d: Pt, g?: number): { p: Plane; rms: number } {
    const k = this.centred();
    const uu = d[0] * d[0] * k.xx + 2 * d[0] * d[1] * k.xy + d[1] * d[1] * k.yy;
    const uz = d[0] * k.xz + d[1] * k.yz;
    const s = g ?? (uu > 1e-9 ? uz / uu : 0);
    return { p: { a: s * d[0], b: s * d[1], c: k.mz - s * (d[0] * k.mx + d[1] * k.my) }, rms: Math.sqrt(Math.max(0, k.zz - 2 * s * uz + s * s * uu) / this.n) };
  }
}

/** Line n·p = o, n a unit vector. */
interface Line { n: Pt; o: number; weight: number; fold: boolean }
/** Two walls or steps nearer than this are one (m). */
const NEAR = 1.1;

const paths = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));

// --- the cells of one building ---------------------------------------------------

interface Patch {
  w: number; h: number; c0: number; r0: number; cell: number; half: number;
  /** Middle of each column, of each row. */
  xs: Float64Array;
  ys: Float64Array;
  /** 1 inside the footprint, 2 inside and not on its border. */
  mask: Uint8Array;
  z: Float32Array;
  /** Ground level found where a roof should be. */
  low: Uint8Array;
  count: number;
  /** The whole survey, for what stands around. */
  field: Heights;
}

const px = (q: Patch, i: number): number => q.xs[i % q.w];
const py = (q: Patch, i: number): number => q.ys[(i / q.w) | 0];
/** Lower than this above the ground, it is no roof (m). */
const LOW = 1.9;

function patchOf(rings: Pt[][], field: Heights, ground: (p: Pt) => number): Patch | null {
  const cell = (2 * field.half) / field.n;
  const xs = rings[0].map((p) => p[0]);
  const ys = rings[0].map((p) => p[1]);
  const lim = (v: number) => Math.max(0, Math.min(field.n - 1, v));
  // One empty cell all round, so that neighbours can be looked up without tests.
  const c0 = lim(Math.floor((Math.min(...xs) + field.half) / cell)) - 1;
  const c1 = lim(Math.floor((Math.max(...xs) + field.half) / cell)) + 1;
  const r0 = lim(Math.floor((field.half - Math.max(...ys)) / cell)) - 1;
  const r1 = lim(Math.floor((field.half - Math.min(...ys)) / cell)) + 1;
  const [w, h] = [c1 - c0 + 1, r1 - r0 + 1];
  const q: Patch = { w, h, c0, r0, cell, half: field.half, xs: Float64Array.from({ length: w }, (_, c) => (c0 + c + 0.5) * cell - field.half), ys: Float64Array.from({ length: h }, (_, r) => field.half - (r0 + r + 0.5) * cell), mask: new Uint8Array(w * h), z: new Float32Array(w * h), low: new Uint8Array(w * h), count: 0, field };
  for (let r = 1; r < h - 1; r++) {
    const y = field.half - (r0 + r + 0.5) * cell;
    const cuts: number[] = [];
    for (const g of rings) for (let i = 0; i < g.length; i++) {
      const a = g[i];
      const b = g[(i + 1) % g.length];
      if (a[1] > y !== b[1] > y) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    cuts.sort((a, b) => a - b);
    for (let k = 0; k + 1 < cuts.length; k += 2) {
      const from = Math.max(1, Math.ceil((cuts[k] + field.half) / cell - 0.5) - c0);
      const to = Math.min(w - 2, Math.ceil((cuts[k + 1] + field.half) / cell - 0.5) - 1 - c0);
      for (let c = from; c <= to; c++) {
        const i = r * w + c;
        q.mask[i] = 1;
        q.z[i] = field.z[(r0 + r) * field.n + c0 + c];
        q.low[i] = +(q.z[i] < ground([px(q, i), y]) + LOW);
        q.count++;
      }
    }
  }
  if (q.count < 4) return null;
  for (let i = 0; i < q.mask.length; i++) {
    if (q.mask[i] && [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1].every((d) => q.mask[i + d])) q.mask[i] = 2;
  }
  return q;
}

// --- planes ----------------------------------------------------------------------

const MIN_CELLS = 24;
const OPEN = -2;

interface Region { sums: Sums; plane: Plane; cells: number[]; /** Heights this plane may take: hardly beyond those it was seen at. */ from: number; to: number }

/** Flat patches, by region growing from the smoothest cells. */
function growRegions(q: Patch, label: Int32Array, regions: Region[]): Region[] {
  const { w, mask, z, low } = q;
  const size = mask.length;
  const [na, nb, rough] = [new Float32Array(size), new Float32Array(size), new Float32Array(size).fill(9)];
  const order: number[][] = Array.from({ length: 24 }, () => []);
  // Offsets are small whole numbers of cells: the normal equations stay exact and cheap.
  for (let i = 0; i < size; i++) {
    if (!mask[i] || low[i]) continue;
    let n = 0; let sx = 0; let sy = 0; let sz = 0; let xx = 0; let xy = 0; let yy = 0; let xz = 0; let yz = 0; let zz = 0;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
      const c = (i % w) + dc;
      const j = i + dr * w + dc;
      if (c < 0 || c >= w || j < 0 || j >= size || !mask[j] || low[j]) continue;
      const v = z[j] - z[i];
      if (Math.abs(v) > 3) continue;
      n++; sx += dc; sy -= dr; sz += v; xx += dc * dc; xy -= dc * dr; yy += dr * dr; xz += dc * v; yz -= dr * v; zz += v * v;
    }
    if (n < 6) continue;
    const XX = xx - sx * sx / n; const XY = xy - sx * sy / n; const YY = yy - sy * sy / n;
    const XZ = xz - sx * sz / n; const YZ = yz - sy * sz / n; const ZZ = zz - sz * sz / n;
    const det = XX * YY - XY * XY;
    if (det < 1) continue;
    const a = (XZ * YY - YZ * XY) / det;
    const b = (YZ * XX - XZ * XY) / det;
    na[i] = a / q.cell; nb[i] = b / q.cell;
    // Steep planes are noisier for the same error sideways.
    rough[i] = Math.sqrt(Math.max(0, ZZ - a * XZ - b * YZ) / n) / Math.sqrt(1 + na[i] ** 2 + nb[i] ** 2);
    const slot = Math.floor(rough[i] / 0.01);
    if (slot < order.length) order[slot].push(i);
  }
  const near = [1, -1, w, -w];
  for (const slot of order) for (const seed of slot) {
    if (label[seed] !== -1) continue;
    const id = regions.length;
    const sums = new Sums();
    const x0 = px(q, seed);
    const y0 = py(q, seed);
    let p: Plane = { a: na[seed], b: nb[seed], c: z[seed] - na[seed] * x0 - nb[seed] * y0 };
    const cells = [seed];
    label[seed] = id;
    sums.add(x0, y0, z[seed]);
    let refit = 10;
    for (let k = 0; k < cells.length; k++) {
      const len = Math.sqrt(1 + p.a * p.a + p.b * p.b);
      const tol = 0.17 * len;
      for (const d of near) {
        const j = cells[k] + d;
        if (label[j] !== -1 || !mask[j] || low[j]) continue;
        const x = px(q, j);
        const y = py(q, j);
        if (Math.abs(z[j] - at(p, x, y)) > tol) continue;
        if (rough[j] < 0.12) {
          const dot = (1 + p.a * na[j] + p.b * nb[j]) / (len * Math.sqrt(1 + na[j] ** 2 + nb[j] ** 2));
          if (dot < 0.93) continue;
        }
        label[j] = id;
        cells.push(j);
        sums.add(x, y, z[j]);
      }
      if (cells.length >= refit) { p = sums.fit().p; refit = Math.ceil(cells.length * 1.4); }
    }
    if (cells.length < MIN_CELLS) {
      // Not used again as a seed, but free to join a later patch.
      for (const i of cells) label[i] = -1;
      continue;
    }
    const fit = sums.fit().p;
    if (steep(fit) > 0.7 && !isSteepRoof(q, fit, cells)) {
      for (const i of cells) label[i] = -1;
      continue;
    }
    regions.push({ sums, plane: fit, cells, from: 0, to: 0 });
  }
  return regions;
}

/** The survey smears every wall into a ramp a cell or two wide: only a wider one is a roof (the lower slope of a mansard). */
function isSteepRoof(q: Patch, p: Plane, cells: number[]): boolean {
  const g = steep(p);
  // Lower slopes of mansards stand at 55 to 65°: the limit is kept well away from them.
  if (g > 2.75) return false;
  const [run, side] = [[Infinity, -Infinity], [Infinity, -Infinity]];
  for (const i of cells) {
    const [x, y] = [px(q, i), py(q, i)];
    const u = (x * p.a + y * p.b) / g;
    const v = (x * p.b - y * p.a) / g;
    run[0] = Math.min(run[0], u); run[1] = Math.max(run[1], u);
    side[0] = Math.min(side[0], v); side[1] = Math.max(side[1], v);
  }
  const length = side[1] - side[0] + q.cell;
  const width = (cells.length * q.cell * q.cell) / length;
  // A lone patch that rises more than it is wide is a tree over the roof.
  const area = cells.length * q.cell * q.cell;
  const rise = g * (run[1] - run[0]);
  if (area < 60 && rise > 0.85 * Math.sqrt(area) && length < 2.5 * (run[1] - run[0])) return false;
  return g <= 1 || (width > (g > 1.9 ? 1.5 : 1) && length > 2.5 && g * width > 1.2 && g * width < 8);
}

/**
 * Narrow strips along a façade: the lower slope of a mansard, or the terrace before a set-back floor. Two to six cells
 * wide, too little for region growing, but the median height along ten metres of wall shows them plainly.
 */
function facadeStrips(q: Patch, label: Int32Array, rings: Pt[][]): Region[] {
  const { cell, half } = q;
  const cellOf = (x: number, y: number): number => {
    const c = Math.floor((x + half) / cell) - q.c0;
    const r = Math.floor((half - y) / cell) - q.r0;
    return c < 0 || r < 0 || c >= q.w || r >= q.h ? -1 : r * q.w + c;
  };
  const out: Region[] = [];
  for (const ring of rings) for (let e = 0; e < ring.length; e++) {
    const a = ring[e];
    const b = ring[(e + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 5) continue;
    const d: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const inward: Pt = [-d[1], d[0]];
    const n = Math.floor((len - 2) / cell);
    const m: number[] = [];
    for (let k = 0; k < 11; k++) {
      const off = 0.25 + k * cell;
      const zs: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = 1 + (i + 0.5) * cell;
        const c = cellOf(a[0] + d[0] * t + inward[0] * off, a[1] + d[1] * t + inward[1] * off);
        if (c >= 0 && q.mask[c] && !q.low[c]) zs.push(q.z[c]);
      }
      if (zs.length < Math.max(6, 0.6 * n)) break;
      m.push(zs.sort((x, y) => x - y)[zs.length >> 1]);
    }
    // The first cell or two are smeared by the wall, and the outline is up to a metre off.
    let best: { i: number; j: number; s: number; c: number } | null = null;
    for (const i of [1, 2]) {
      for (let j = i + 1; j < m.length - 2 && !best; j++) {
        const s = (m[j] - m[i]) / ((j - i) * cell);
        const line = (k: number) => m[i] + s * (k - i) * cell;
        let worst = 0;
        for (let k = i; k <= j; k++) worst = Math.max(worst, Math.abs(m[k] - line(k)));
        if (worst > (s > 0.9 ? 0.36 : 0.25)) break;
        const after = (m[j + 2] - m[j + 1]) / cell;
        const jump = m[j + 1] - line(j + 1);
        const lower = s > 0.9 && s < 3.7 && after < 0.45 * s && after < 0.8 && jump < 0.3 && m[j] - m[0] > 1 && m[j + 1] - line(-0.5) < 6.5;
        const terrace = Math.abs(s) < 0.35 && j - i >= 2 && m[j + 1] - line(j + 1) + (m[j + 2] - m[j + 1]) > 1.5 && m[j + 2] - line(j + 2) > 1.5;
        if (lower || terrace) best = { i, j, s: terrace && Math.abs(s) < 0.1 ? 0 : s, c: m[i] - s * i * cell };
      }
      if (best) break;
    }
    if (!best) continue;
    const plane: Plane = { a: best.s * inward[0], b: best.s * inward[1], c: 0 };
    plane.c = best.c - best.s * 0.25 - plane.a * a[0] - plane.b * a[1];
    const region: Region = { sums: new Sums(), plane, cells: [], from: 0, to: 0 };
    const tol = 0.35 * Math.sqrt(1 + best.s * best.s);
    for (let k = 0; k <= best.j + 1; k++) for (let i = 0; i < Math.floor(len / cell); i++) {
      const [x, y] = [a[0] + d[0] * (i + 0.5) * cell + inward[0] * (0.25 + k * cell), a[1] + d[1] * (i + 0.5) * cell + inward[1] * (0.25 + k * cell)];
      const c = cellOf(x, y);
      if (c < 0 || !q.mask[c] || q.low[c] || label[c] !== -1 || Math.abs(q.z[c] - at(plane, px(q, c), py(q, c))) > tol) continue;
      label[c] = out.length;
      region.cells.push(c);
      region.sums.add(px(q, c), py(q, c), q.z[c]);
    }
    if (region.cells.length >= 8) out.push(region);
    else for (const c of region.cells) label[c] = -1;
  }
  return out;
}

/** How far each plane may be carried on: to a wall a metre away, or up to a ridge hidden by its cap. */
function bound(q: Patch, regions: Region[]): void {
  for (const r of regions) {
    const g = steep(r.plane);
    const zs = r.cells.map((i) => at(r.plane, px(q, i), py(q, i))).sort((a, b) => a - b);
    r.from = zs[Math.floor(zs.length * 0.01)] - 0.2 - 1.2 * g;
    r.to = zs[Math.floor(zs.length * 0.99)] + 0.2 + 0.8 * g;
  }
}

/** Directions of the walls, strongest first, as unit vectors. `least`: share of the strongest one's length a direction must have. */
function wallDirections(rings: Pt[][], least = 0): Pt[] {
  const found: { a: number; len: number }[] = [];
  const edges = rings.flatMap((r) => r.map((a, i) => { const b = r[(i + 1) % r.length]; return { a: Math.atan2(b[1] - a[1], b[0] - a[0]), len: Math.hypot(b[0] - a[0], b[1] - a[1]) }; })).sort((a, b) => b.len - a.len);
  // Walls at right angles speak for the same direction.
  for (const e of edges) {
    const a = ((e.a % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2);
    const gap = (o: number) => { const d = Math.abs(a - o); return Math.min(d, Math.PI / 2 - d); };
    const f = found.find((o) => gap(o.a) < 0.07);
    if (f) f.len += e.len;
    else if (e.len >= 2.5) found.push({ a, len: e.len });
  }
  found.sort((a, b) => b.len - a.len);
  return found.slice(0, 4).filter((f) => f.len >= least * found[0].len).flatMap((f): Pt[] => [[Math.cos(f.a), Math.sin(f.a)], [-Math.sin(f.a), Math.cos(f.a)]]);
}

/** Water runs at right angles to a wall, nearly always: planes a few degrees off are turned to it, and refitted. */
function straighten(regions: Region[], dirs: Pt[]): void {
  for (const r of regions) {
    const free = r.sums.fit();
    const g = steep(free.p);
    const reach = Math.sqrt(r.cells.length) * 0.5;
    const level = r.sums.along([1, 0], 0);
    if (g < 0.07 || (g < 0.12 && level.rms < free.rms + 0.08 && g * reach < 0.8)) { r.plane = level.p; continue; }
    r.plane = free.p;
    let best = Math.cos((g < 0.25 ? 22 : 14) / DEG);
    for (const d of dirs) {
      const dot = Math.abs(d[0] * free.p.a + d[1] * free.p.b) / g;
      if (dot <= best) continue;
      const t = r.sums.along(d);
      if (t.rms > free.rms * 1.6 + 0.06) continue;
      best = dot;
      r.plane = t.p;
    }
  }
  // Two sides of one roof drawn with one slope, when the measures cannot tell them apart.
  const sloped = regions.filter((r) => steep(r.plane) > 0.07).sort((a, b) => b.cells.length - a.cells.length);
  const done = new Set<Region>();
  for (const r of sloped) {
    if (done.has(r)) continue;
    const g = steep(r.plane);
    const alike = sloped.filter((o) => !done.has(o) && Math.abs(Math.atan(steep(o.plane)) - Math.atan(g)) < 2.5 / DEG);
    const mean = alike.reduce((s, o) => s + steep(o.plane) * o.cells.length, 0) / alike.reduce((s, o) => s + o.cells.length, 0);
    for (const o of alike) {
      const k = steep(o.plane);
      const t = o.sums.along([o.plane.a / k, o.plane.b / k], mean);
      if (t.rms < o.sums.fit().rms * 1.6 + 0.06) o.plane = t.p;
      done.add(o);
    }
  }
}

/** Patches of one same plane share its number; returns the planes and rewrites the labels. */
function mergeRegions(regions: Region[], label: Int32Array): Region[] {
  const out: Region[] = [];
  const to = new Int32Array(regions.length);
  regions.map((r, i) => ({ r, i })).sort((a, b) => b.r.cells.length - a.r.cells.length).forEach(({ r, i }) => {
    const [mx, my] = [r.sums.x / r.sums.n, r.sums.y / r.sums.n];
    const same = out.findIndex((o) => {
      const cos = (1 + o.plane.a * r.plane.a + o.plane.b * r.plane.b) / Math.sqrt((1 + steep(o.plane) ** 2) * (1 + steep(r.plane) ** 2));
      const g = Math.sqrt(1 + steep(o.plane) ** 2);
      if (cos < 0.99 || Math.abs(at(o.plane, mx, my) - r.sums.z / r.sums.n) > 0.35 * g) return false;
      const both = o.sums.merge(r.sums).fit();
      return both.rms < 0.22 * g;
    });
    if (same < 0) { to[i] = out.length; out.push({ ...r, cells: [...r.cells] }); return; }
    const o = out[same];
    o.sums = o.sums.merge(r.sums);
    for (const c of r.cells) o.cells.push(c);
    to[i] = same;
  });
  for (let i = 0; i < label.length; i++) if (label[i] >= 0) label[i] = to[label[i]];
  return out;
}

/** Courtyards the footprint does not show: patches of ground wide enough to be one. */
function findOpen(q: Patch, label: Int32Array): boolean {
  const { w, low, mask } = q;
  const seen = new Uint8Array(mask.length);
  let any = false;
  for (let i = 0; i < mask.length; i++) {
    if (!low[i] || seen[i]) continue;
    const cells = [i];
    seen[i] = 1;
    let wide = 0;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k];
      if ([1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1].every((d) => low[c + d])) wide++;
      for (const d of [1, -1, w, -w]) if (low[c + d] && !seen[c + d]) { seen[c + d] = 1; cells.push(c + d); }
    }
    if (cells.length >= 32 && wide >= 8) { any = true; for (const c of cells) label[c] = OPEN; }
  }
  return any;
}

/** Cells without a plane (chimneys, borders) take the one next to them. */
function spread(q: Patch, label: Int32Array): Int32Array {
  const out = label.slice();
  let front: number[] = [];
  for (let i = 0; i < out.length; i++) if (out[i] !== -1) front.push(i);
  while (front.length) {
    const next: number[] = [];
    for (const i of front) for (const d of [1, -1, q.w, -q.w]) if (q.mask[i + d] && out[i + d] === -1) { out[i + d] = out[i]; next.push(i + d); }
    front = next;
  }
  return out;
}

// --- lines -------------------------------------------------------------------------

const MAX_LINES = 36;

function findLines(q: Patch, label: Int32Array, regions: Region[], dirs: Pt[], rings: Pt[][]): Line[] {
  const { w, mask } = q;
  const borders = new Map<number, Pt[]>();
  const K = regions.length + 3;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    for (const d of [1, w]) {
      const j = i + d;
      if (!mask[j] || label[i] === label[j]) continue;
      const [a, b] = [Math.min(label[i], label[j]) + 2, Math.max(label[i], label[j]) + 2];
      const list = borders.get(a * K + b) ?? [];
      list.push([(px(q, i) + px(q, j)) / 2, (py(q, i) + py(q, j)) / 2]);
      borders.set(a * K + b, list);
    }
  }
  const lines: Line[] = [];
  for (const [key, all] of borders) {
    const pa = regions[Math.floor(key / K) - 2]?.plane;
    const pb = regions[(key % K) - 2]?.plane;
    let pts = all;
    if (pa && pb) {
      const [da, db, dc] = [pa.a - pb.a, pa.b - pb.b, pa.c - pb.c];
      const g = Math.hypot(da, db);
      if (g > 0.08) {
        const n: Pt = [da / g, db / g];
        const o = -dc / g;
        // Where the planes cross at a shallow angle, the measured border wanders more.
        const reach = Math.min(1.6, Math.max(0.8, 0.25 / g));
        const rest = pts.filter((p) => Math.abs(n[0] * p[0] + n[1] * p[1] - o) > reach);
        if (pts.length - rest.length >= Math.max(3, 0.25 * pts.length)) {
          lines.push({ n, o, weight: (pts.length - rest.length) * 1.5, fold: true });
          pts = rest;
        }
      }
    }
    for (let guard = 0; guard < 6 && pts.length >= 4; guard++) {
      let best = { count: 0, n: dirs[0], o: 0 };
      for (const n of dirs) {
        const os = pts.map((p) => n[0] * p[0] + n[1] * p[1]).sort((a, b) => a - b);
        for (let i = 0, j = 0; j < os.length; j++) {
          while (os[j] - os[i] > 0.7) i++;
          if (j - i + 1 > best.count) best = { count: j - i + 1, n, o: os[(i + j) >> 1] };
        }
      }
      if (best.count < 4) break;
      const { n, o } = best;
      const rest = pts.filter((p) => Math.abs(n[0] * p[0] + n[1] * p[1] - o) > 0.7);
      lines.push({ n, o, weight: best.count, fold: false });
      if (rest.length === pts.length) break;
      pts = rest;
    }
  }
  // A step in line with a wall of the footprint is that wall, carried on.
  const walls = rings.flatMap((r) => r.map((a, i): Line => {
    const b = r[(i + 1) % r.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Pt = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    return { n, o: n[0] * a[0] + n[1] * a[1], weight: len, fold: false };
  })).filter((l) => l.weight > 1.5);
  const [cx, cy] = [q.w, q.h].map((_, k) => (k ? py(q, (q.h >> 1) * q.w) : px(q, q.w >> 1)));
  const reach = Math.hypot(q.w, q.h) * q.cell * 0.5;
  const close = (a: Line, b: Line, tol: number) => {
    const dot = a.n[0] * b.n[0] + a.n[1] * b.n[1];
    const s = Math.sign(dot);
    const turn = Math.abs(a.n[0] * b.n[1] - a.n[1] * b.n[0]);
    const gap = Math.abs((a.o - a.n[0] * cx - a.n[1] * cy) - s * (b.o - b.n[0] * cx - b.n[1] * cy));
    return turn * reach + gap < tol + Math.min(0.25, turn * reach) && turn < 0.06;
  };
  const kept: Line[] = [];
  for (const l of lines.sort((a, b) => b.weight - a.weight)) {
    if (kept.length >= MAX_LINES) break;
    if (kept.some((o) => close(l, o, l.fold && o.fold ? 0.12 : l.fold ? 0.4 : NEAR))) continue;
    const wall = l.fold ? undefined : walls.find((o) => close(l, o, NEAR));
    kept.push(wall ? { ...l, n: wall.n, o: wall.o } : l);
  }
  return kept;
}

// --- cells between the lines ----------------------------------------------------------

/** Full arrangement of the lines over a box: convex cells that share their corners. */
function arrange(box: [number, number, number, number], lines: Line[]): { pts: Pt[]; cells: number[][] } {
  const pts: Pt[] = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]];
  let cells: number[][] = [[0, 1, 2, 3]];
  for (const { n, o } of lines) {
    const cuts = new Map<number, number>();
    const side = pts.map((p) => { const d = n[0] * p[0] + n[1] * p[1] - o; return Math.abs(d) < 0.004 ? 0 : d; });
    const cutOf = (i: number, j: number): number => {
      const [a, b] = i < j ? [i, j] : [j, i];
      const key = a * 65536 + b;
      let k = cuts.get(key);
      if (k === undefined) {
        const t = side[a] / (side[a] - side[b]);
        k = pts.length;
        pts.push([pts[a][0] + t * (pts[b][0] - pts[a][0]), pts[a][1] + t * (pts[b][1] - pts[a][1])]);
        cuts.set(key, k);
      }
      return k;
    };
    const next: number[][] = [];
    for (const c of cells) {
      if (!c.some((i) => side[i] > 0) || !c.some((i) => side[i] < 0)) { next.push(c); continue; }
      const [l, r]: number[][] = [[], []];
      c.forEach((i, k) => {
        const j = c[(k + 1) % c.length];
        if (side[i] >= 0) l.push(i);
        if (side[i] <= 0) r.push(i);
        if (side[i] * side[j] < 0) { const m = cutOf(i, j); l.push(m); r.push(m); }
      });
      next.push(l, r);
    }
    cells = next;
  }
  return { pts, cells };
}

/** What a height wrong by `e` metres costs: a chimney hardly more than its size, a storey left out twice as much. */
const loss = (e: number): number => (e < 1 ? e : Math.min(2, 0.75 + 0.25 * e));
/** What it costs to cover ground with a roof, when it is a courtyard or only a cell here and there; and to leave a roof out. */
const [COVERED, DARK, BARE] = [2, 0.6, 1.5];
/**
 * What a roof costs besides its errors, in cells wrong by a metre: the simplest roof that explains the heights is wanted,
 * not the closest. A metre of ridge or valley; a metre of real step; a metre of step too low to be one, or of border that
 * is neither where two planes meet nor along a wall.
 */
const [FOLD, STEP, FAULT] = [0.8, 2, 9];
/** What a face and a plane cost, in the same unit: as found best on four districts, then with more detail, then simpler. */
const COSTS: [number, number][] = [[6, 5], [3, 2], [22, 16]];
/** Lower than this, a step inside a roof is an error of measure (m). */
export const LEAST_STEP = 0.7;

/** A side shorter than this between two faces is a notch (m), and what it may cost to be rid of it, in cells wrong by a metre. */
const [SHORT, NOTCH] = [1, 12];

interface Region2D { label: number; cells: number[] }

/** The height most of these sorted ones agree on, within a band. */
function mode(zs: number[], band: number): { z: number; share: number } {
  let [from, n] = [0, 0];
  for (let i = 0, j = 0; j < zs.length; j++) {
    while (zs[j] - zs[i] > band) i++;
    if (j - i + 1 > n) { n = j - i + 1; from = i; }
  }
  return { z: zs[from + (n >> 1)], share: zs.length ? n / zs.length : 0 };
}

/** Border with another piece: its two corners, whether it runs along a wall or step, and 1 when both pieces hold something. */
interface Border { to: number; len: number; a: number; b: number; wall: boolean; w: number }

/** Gives each cell the plane that explains its heights, with as few faces and planes as will do. */
class Solver {
  /** Pieces handed to a neighbour: not held against it. */
  readonly waived: Uint8Array;
  private spare: number;
  readonly L: number;
  readonly lab: Int32Array;
  private readonly cost: Float64Array;
  /** Measured cells in each piece. */
  readonly seen: Float64Array;
  private readonly near: Border[][];
  /** Height of each plane at each corner. */
  private readonly high: Float64Array;
  /** Pieces to look at again. */
  private readonly stale: Uint8Array;
  /** Raster cells of each piece. */
  readonly raster: number[][];
  /** Pieces that lie on the building, even too small to hold a measured cell. */
  readonly inside: Uint8Array;

  constructor(readonly q: Patch, readonly regions: Region[], private readonly measured: number, readonly pts: Pt[], readonly cells: number[][], lines: Line[], readonly open: boolean, rings: Pt[][]) {
    const L = this.L = regions.length + (open ? 1 : 0);
    const sideKey = (x: number, y: number): number => { let k = 0; for (const l of lines) k = k * 2 + (l.n[0] * x + l.n[1] * y > l.o ? 1 : 0); return k; };
    const index = new Map<number, number>();
    this.inside = new Uint8Array(cells.length);
    cells.forEach((c, k) => {
      const m: Pt = [c.reduce((t, i) => t + pts[i][0], 0) / c.length, c.reduce((t, i) => t + pts[i][1], 0) / c.length];
      index.set(sideKey(m[0], m[1]), k);
      this.inside[k] = +(insideRing(m, rings[0]) && !rings.slice(1).some((h) => insideRing(m, h)));
    });
    this.spare = measured;
    this.waived = new Uint8Array(cells.length);
    this.cost = new Float64Array(cells.length * L);
    for (let k = 0; k < cells.length; k++) for (let l = measured; l < regions.length; l++) this.cost[k * L + l] = 1e6;
    this.seen = new Float64Array(cells.length);
    this.raster = cells.map(() => []);
    for (let i = 0; i < q.mask.length; i++) {
      if (!q.mask[i]) continue;
      const x = px(q, i);
      const y = py(q, i);
      const k = index.get(sideKey(x, y));
      if (k === undefined) continue;
      this.raster[k].push(i);
      this.inside[k] = 1;
      // The outline is off by up to a metre, and heights are smeared there.
      const weight = q.mask[i] === 2 ? 1 : 0.25;
      this.seen[k] += weight;
      for (let l = 0; l < measured; l++) {
        const { a, b, c } = regions[l].plane;
        const m = a * x + b * y + c;
        // Out of the range it was seen in: a plane has no business here.
        const far = m > regions[l].to ? m - regions[l].to : m < regions[l].from ? regions[l].from - m : 0;
        this.cost[k * L + l] += weight * ((q.low[i] ? (open ? COVERED : DARK) : loss(Math.abs(q.z[i] - m))) + Math.min(3, 2 * far));
      }
      if (open && !q.low[i]) this.cost[k * L + L - 1] += weight * BARE;
    }
    const links = new Map<number, number>();
    this.near = cells.map(() => []);
    cells.forEach((c, k) => c.forEach((i, e) => {
      const j = c[(e + 1) % c.length];
      const key = Math.min(i, j) * 65536 + Math.max(i, j);
      const o = links.get(key);
      if (o === undefined) { links.set(key, k); return; }
      const [a, b] = [pts[i], pts[j]];
      const len = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (len < 1e-6) return;
      const wall = lines.some((l) => !l.fold && Math.abs(l.n[0] * a[0] + l.n[1] * a[1] - l.o) < 0.02 && Math.abs(l.n[0] * b[0] + l.n[1] * b[1] - l.o) < 0.02);
      // Pieces outside the footprint hold nothing: their borders cost next to nothing.
      const w = this.inside[k] && this.inside[o] ? 1 : 0.02;
      this.near[k].push({ to: o, len, a: i, b: j, wall, w });
      this.near[o].push({ to: k, len, a: i, b: j, wall, w });
    }));
    this.high = new Float64Array(pts.length * L);
    pts.forEach(([x, y], i) => regions.forEach((g, l) => { this.high[i * L + l] = at(g.plane, x, y); }));
    this.stale = new Uint8Array(cells.length).fill(1);
    this.lab = new Int32Array(cells.length);
  }

  /** What a face and a plane cost, in this run. */
  face = 0;
  private plane = 0;
  private solved: Int32Array | null = null;

  /** Works out the roof from scratch, at these costs. */
  run([face, plane]: [number, number]): this {
    const { L, lab, cost } = this;
    [this.face, this.plane] = [face, plane];
    this.spare = this.measured;
    this.waived.fill(0);
    this.stale.fill(1);
    lab.fill(0);
    for (let k = 0; k < this.cells.length; k++) {
      for (let l = this.measured; l < this.regions.length; l++) cost[k * L + l] = 1e6;
      for (let l = 1; l < L; l++) if (cost[k * L + l] < cost[k * L + lab[k]]) lab[k] = l;
    }
    this.settle();
    this.prune();
    this.smooth();
    this.solved = lab.slice();
    return this;
  }

  /** Back to what `run` gave, before any face was refused. */
  again(): this {
    this.lab.set(this.solved!);
    this.waived.fill(0);
    this.stale.fill(0);
    this.spare = this.measured;
    return this;
  }

  private price(a: number, b: number, e: Border): number {
    if (a === b) return 0;
    const n = this.regions.length;
    if (a >= n || b >= n) return (e.wall ? 1 : FAULT) * e.len;
    const [i, j] = [e.a * this.L, e.b * this.L];
    const step = Math.max(Math.abs(this.high[i + a] - this.high[i + b]), Math.abs(this.high[j + a] - this.high[j + b]));
    return (step < 0.06 ? FOLD : e.wall && step > LEAST_STEP ? STEP : FAULT) * e.len;
  }

  groups(): Region2D[] {
    const done = new Uint8Array(this.cells.length);
    const out: Region2D[] = [];
    for (let k = 0; k < this.cells.length; k++) {
      if (done[k]) continue;
      const g: Region2D = { label: this.lab[k], cells: [k] };
      done[k] = 1;
      for (let i = 0; i < g.cells.length; i++) for (const e of this.near[g.cells[i]]) if (!done[e.to] && this.lab[e.to] === g.label) { done[e.to] = 1; g.cells.push(e.to); }
      out.push(g);
    }
    return out;
  }

  private set(k: number, l: number): void {
    this.lab[k] = l;
    this.stale[k] = 1;
    for (const e of this.near[k]) this.stale[e.to] = 1;
  }

  /** `gain`: what the change saves besides. `leave`: the present plane is refused. */
  improve(set: number[], gain = 0, leave = false): boolean {
    const { L, lab, cost, near } = this;
    const now = lab[set[0]];
    const mine = set.length > 1 ? new Set(set) : null;
    const around: Border[] = [];
    const ways: number[] = [];
    for (const k of set) for (const e of near[k]) {
      if (mine?.has(e.to)) continue;
      around.push(e);
      const l = lab[e.to];
      if (e.w === 1 && l !== now && !ways.includes(l)) ways.push(l);
    }
    if (!ways.length) return false;
    const total = (l: number) => {
      let t = 0;
      for (const k of set) t += cost[k * L + l];
      for (const e of around) t += e.w * this.price(l, lab[e.to], e);
      return t;
    };
    let best = now;
    let least = leave ? Infinity : total(now) - 1e-6 + gain;
    for (const l of ways) {
      const t = total(l);
      if (t < least) { least = t; best = l; }
    }
    if (best === now) return false;
    for (const k of set) this.set(k, best);
    return true;
  }

  energy(): number {
    let t = 0;
    const used = new Set<number>();
    for (let k = 0; k < this.cells.length; k++) {
      if (this.seen[k]) used.add(this.lab[k]);
      t += this.cost[k * this.L + this.lab[k]];
      for (const e of this.near[k]) if (e.to > k) t += e.w * this.price(this.lab[k], this.lab[e.to], e);
    }
    return t + this.face * this.groups().filter((g) => g.cells.some((k) => this.inside[k])).length + this.plane * used.size;
  }

  settle(rounds = 8): void {
    for (let round = 0; round < rounds; round++) {
      let changed = false;
      for (let k = 0; k < this.cells.length; k++) {
        if (!this.stale[k]) continue;
        this.stale[k] = 0;
        if (this.improve([k])) changed = true;
      }
      if (round && !changed) return;
      for (const g of this.groups().sort((a, b) => a.cells.length - b.cells.length)) {
        if (g.cells.every((k) => this.lab[k] === g.label) && this.improve(g.cells, this.face)) changed = true;
      }
      if (!changed) return;
    }
  }

  /** Does without a plane, when the whole comes out cheaper. */
  prune(): void {
    let now = this.energy();
    for (let guard = 0; guard < 3; guard++) {
      const size = new Map<number, number>();
      this.lab.forEach((l, k) => { if (this.seen[k]) size.set(l, (size.get(l) ?? 0) + this.seen[k]); });
      if (size.size < 2) return;
      let changed = false;
      for (const [l] of [...size].sort((a, b) => a[1] - b[1])) {
        const kept = this.lab.slice();
        const others = [...size.keys()].filter((o) => o !== l && this.lab.includes(o));
        if (!others.length) break;
        this.lab.forEach((v, k) => { if (v === l) this.set(k, others.reduce((b, o) => (this.cost[k * this.L + o] < this.cost[k * this.L + b] ? o : b), others[0])); });
        this.settle(3);
        const e = this.energy();
        if (e < now - 1e-6) { now = e; changed = true; } else { this.lab.set(kept); this.stale.fill(0); }
      }
      if (!changed) return;
    }
  }

  /** Refuses a face: a neighbour takes it, or a level roof at the height most of its cells agree on, whichever is nearer the heights. False when nothing is, within `most`. */
  refuse(g: Region2D, most: number): boolean {
    const { q, regions, L } = this;
    const l = this.spare;
    const zs = g.cells.flatMap((k) => this.raster[k].filter((i) => q.mask[i] === 2 && !q.low[i]).map((i) => q.z[i])).sort((a, b) => a - b);
    const level = l < regions.length && zs.length >= 40 && !(g.label < regions.length && steep(regions[g.label].plane) === 0);
    let own = Infinity;
    if (level) {
      const { z } = mode(zs, 1);
      regions[l] = { ...regions[l], plane: { a: 0, b: 0, c: z }, from: z, to: z };
      for (let k = 0; k < this.cells.length; k++) {
        let t = 0;
        for (const i of this.raster[k]) t += (q.mask[i] === 2 ? 1 : 0.25) * (q.low[i] ? (this.open ? COVERED : DARK) : loss(Math.abs(q.z[i] - z)));
        this.cost[k * L + l] = t;
      }
      for (let i = 0; i < this.pts.length; i++) this.high[i * L + l] = z;
      own = this.total(g.cells, l) + this.face;
    }
    const kept = g.cells.map((k) => this.lab[k]);
    const limit = this.total(g.cells, g.label) + most;
    const moved = this.improve(g.cells, 0, true);
    const theirs = moved ? this.total(g.cells, this.lab[g.cells[0]]) : Infinity;
    if (Math.min(own, theirs) > limit) { g.cells.forEach((k, i) => this.set(k, kept[i])); return false; }
    if (level && own < theirs) {
      this.spare++;
      for (const k of g.cells) this.set(k, l);
      return true;
    }
    for (const k of g.cells) this.waived[k] = 1;
    return true;
  }

  /** Takes the notches out of the borders: a side under a metre between two faces goes, when the heights hardly mind. */
  smooth(): void {
    const { pts, near, lab, inside, cells } = this;
    const width = cells.map((c) => Math.min(...c.map((i, e) => {
      const [a, b] = [pts[i], pts[c[(e + 1) % c.length]]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return l < 1e-6 ? Infinity : Math.max(...c.map((j) => Math.abs((pts[j][0] - a[0]) * (b[1] - a[1]) - (pts[j][1] - a[1]) * (b[0] - a[0])) / l));
    })));
    const at: { k: number; e: Border }[][] = pts.map(() => []);
    near.forEach((l, k) => { if (inside[k]) for (const e of l) if (e.to > k && inside[e.to]) { at[e.a].push({ k, e }); at[e.b].push({ k, e }); } });
    /** The side that `e` is part of: how long it is, with the same two faces beside it. */
    const run = (k: number, e: Border): number => {
      const [p, o] = [lab[k], lab[e.to]];
      let len = e.len;
      for (const start of [e.a, e.b]) {
        let [i, last] = [start, e];
        for (let guard = 0; guard < 40 && len < SHORT; guard++) {
          const from = last.a === i ? last.b : last.a;
          const d: Pt = [(pts[i][0] - pts[from][0]) / last.len, (pts[i][1] - pts[from][1]) / last.len];
          const next = at[i].find((n) => {
            if (n.e === last) return false;
            const j = n.e.a === i ? n.e.b : n.e.a;
            const [x, y] = [(pts[j][0] - pts[i][0]) / n.e.len, (pts[j][1] - pts[i][1]) / n.e.len];
            if (x * d[0] + y * d[1] < 0.9995) return false;
            const [s, t] = [lab[n.k], lab[n.e.to]];
            return (s === p && t === o) || (s === o && t === p);
          });
          if (!next) break;
          len += next.e.len;
          i = next.e.a === i ? next.e.b : next.e.a;
          last = next.e;
        }
      }
      return len;
    };
    const strip = (k: number): number[] => {
      const out = [k];
      if (width[k] < SHORT) for (let i = 0; i < out.length; i++) for (const e of near[out[i]]) if (e.len < SHORT && width[e.to] < SHORT && inside[e.to] && lab[e.to] === lab[k] && !out.includes(e.to)) out.push(e.to);
      return out;
    };
    for (let round = 0; round < 4; round++) {
      let changed = false;
      for (let k = 0; k < cells.length; k++) for (const e of near[k]) {
        if (e.to < k || e.len >= SHORT || e.len < 0.01 || !inside[k] || !inside[e.to] || lab[k] === lab[e.to] || run(k, e) >= SHORT) continue;
        let best: { set: number[]; l: number } | null = null;
        let least = NOTCH;
        for (const [from, l] of [[k, lab[e.to]], [e.to, lab[k]]]) for (const set of [[from], strip(from)]) {
          const more = this.total(set, l) - this.total(set, lab[from]);
          if (more < least) { least = more; best = { set, l }; }
        }
        if (!best) continue;
        for (const i of best.set) this.set(i, best.l);
        changed = true;
      }
      if (!changed) return;
    }
  }

  /** What these pieces cost under one plane, with their borders. */
  private total(set: number[], l: number): number {
    const mine = new Set(set);
    let t = 0;
    for (const k of set) {
      t += this.cost[k * this.L + l];
      for (const e of this.near[k]) if (!mine.has(e.to)) t += e.w * this.price(l, this.lab[e.to], e);
    }
    return t;
  }
}

/** Parts of the building drawn over a metre too high or too low: each becomes a level plane. False when there is none. */
function leftOut(q: Patch, s: Solver, regions: Region[], label: Int32Array): boolean {
  const off = new Int8Array(q.mask.length);
  const drawn = new Float32Array(q.mask.length);
  s.raster.forEach((l, k) => {
    const r = s.regions[s.lab[k]];
    for (const i of l) {
      if (q.mask[i] !== 2 || q.low[i]) continue;
      if (!r) continue;
      drawn[i] = at(r.plane, px(q, i), py(q, i));
      const e = q.z[i] - drawn[i];
      off[i] = e > 1 ? 1 : e < -1 ? -1 : 0;
    }
  });
  let any = false;
  const near = [1, -1, q.w, -q.w];
  for (let seed = 0; seed < off.length; seed++) {
    const sign = off[seed];
    if (!sign) continue;
    const cells = [seed];
    off[seed] = 0;
    for (let k = 0; k < cells.length; k++) for (const d of near) if (off[cells[k] + d] === sign) { off[cells[k] + d] = 0; cells.push(cells[k] + d); }
    if (cells.length < 24) continue;
    const zs = cells.map((i) => q.z[i]).sort((a, b) => a - b);
    const { z } = mode(zs, 1);
    const same = cells.filter((i) => Math.abs(q.z[i] - z) < 0.6);
    // Three cells wide somewhere: no smear along a wall.
    const solid = (l: number[]) => { const own = new Set(l); return l.filter((i) => [1, -1, q.w, -q.w, q.w + 1, q.w - 1, 1 - q.w, -q.w - 1].every((d) => own.has(i + d))).length; };
    if (same.length < 20 || same.length < 0.4 * cells.length || solid(same) < 5) {
      // Far below the roofs and all heights at once: a courtyard with trees.
      const drop = cells.map((i) => drawn[i] - q.z[i]).sort((a, b) => a - b)[cells.length >> 1];
      if (sign < 0 && drop > 4 && cells.length >= 60 && solid(cells) >= 12) { for (const i of cells) { q.low[i] = 1; label[i] = OPEN; } any = true; }
      continue;
    }
    const sums = new Sums();
    for (const i of same) { sums.add(px(q, i), py(q, i), q.z[i]); label[i] = regions.length; }
    regions.push({ sums, plane: { a: 0, b: 0, c: z }, cells: same, from: z - 0.2, to: z + 0.2 });
    any = true;
  }
  return any;
}

/**
 * Hipped ends the survey shows badly: small triangles, under a chimney or a tree. Where a gable end stands well above the
 * heights and a slope rising from that wall explains them clearly better, that slope is proposed. False when there is none.
 */
function hippedEnds(q: Patch, s: Solver, regions: Region[], label: Int32Array, rings: Pt[][]): boolean {
  const drawn = new Float32Array(q.mask.length).fill(NaN);
  s.raster.forEach((l, k) => { const r = s.regions[s.lab[k]]; if (r && steep(r.plane) > 0.2) for (const i of l) drawn[i] = at(r.plane, px(q, i), py(q, i)); });
  let any = false;
  for (const ring of rings) for (let e = 0; e < ring.length; e++) {
    const [a, b] = [ring[e], ring[(e + 1) % ring.length]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 4 || len > 25) continue;
    const d: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const cells: number[] = [];
    let high = 0;
    for (let i = 0; i < drawn.length; i++) {
      if (q.mask[i] !== 2 || q.low[i] || Number.isNaN(drawn[i])) continue;
      const [x, y] = [px(q, i) - a[0], py(q, i) - a[1]];
      const [off, t] = [-x * d[1] + y * d[0], x * d[0] + y * d[1]];
      if (off < 0 || t < 0 || t > len || off > 0.8 * len) continue;
      cells.push(i);
      if (drawn[i] - q.z[i] > 0.5) high++;
    }
    if (high < 16) continue;
    // Fitted to what lies too low for the present planes, then to what agrees with it.
    let set = cells.filter((i) => drawn[i] - q.z[i] > 0.5 && drawn[i] - q.z[i] < 5);
    let p: Plane | null = null;
    for (let turn = 0; turn < 5 && set.length >= 16; turn++) {
      const sums = new Sums();
      for (const i of set) sums.add(px(q, i), py(q, i), q.z[i]);
      p = sums.along([-d[1], d[0]]).p;
      const now = p;
      set = cells.filter((i) => { const m = at(now, px(q, i), py(q, i)); return m < drawn[i] + 0.1 && Math.abs(q.z[i] - m) < 0.6; });
    }
    if (!p || set.length < 16) continue;
    const g = -p.a * d[1] + p.b * d[0];
    if (g < 0.25 || g > 2.2) continue;
    const plane = p;
    let [now, then] = [0, 0];
    for (const i of cells) {
      const m = at(plane, px(q, i), py(q, i));
      if (m >= drawn[i]) continue;
      now += loss(Math.abs(q.z[i] - drawn[i]));
      then += loss(Math.abs(q.z[i] - m));
    }
    if (then > 0.7 * now || now - then < 10) continue;
    const sums = new Sums();
    for (const i of set) { label[i] = regions.length; sums.add(px(q, i), py(q, i), q.z[i]); }
    const zs = set.map((i) => at(plane, px(q, i), py(q, i)));
    regions.push({ sums, plane, cells: set, from: Math.min(...zs) - 0.2 - 1.2 * g, to: Math.max(...zs) + 0.2 + 0.8 * g });
    any = true;
  }
  return any;
}

// --- faces -----------------------------------------------------------------------------

interface Piece { label: number; ring: Pt[]; holes: Pt[][] }

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** Ten times finer than the coordinates are worked out: they are turned afterwards, and must stay apart. */
const keyOf = (p: ArrayLike<number>): number => Math.round(p[0] * 1e4) * 16777216 + Math.round(p[1] * 1e4);

function insideRing([x, y]: Pt, r: Pt[]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) odd = !odd;
  return odd;
}

/** Outer rings with their holes, from a clipping. */
function pieces(label: number, subject: Pt[][], clip: Pt[][]): Piece[] {
  return nest(label, intersectD(paths(subject), paths(clip), FillRule.NonZero, 3).map((p) => p.map(({ x, y }): Pt => [mm(x), mm(y)])));
}

/** Each hole with the outer ring around it. */
function nest(label: number, all: Pt[][]): Piece[] {
  const rs = all.filter((r) => r.length > 2 && Math.abs(signedArea(r)) > 1e-4);
  const outer = rs.filter((r) => signedArea(r) > 0).map((ring): Piece => ({ label, ring, holes: [] })).sort((a, b) => signedArea(a.ring) - signedArea(b.ring));
  for (const h of rs) if (signedArea(h) < 0) outer.find((o) => h.some((p) => insideRing(p, o.ring)) && -signedArea(h) < signedArea(o.ring))?.holes.push(h);
  return outer;
}

const ringsIn = (p: Piece): Pt[][] => [p.ring, ...p.holes];
const net = (p: Piece): number => ringsIn(p).reduce((s, r) => s + signedArea(r), 0);

/** Adds to each side the corners that others have on it, so that neighbouring faces share whole sides. */
function stitch(rings: Pt[][]): Pt[][] {
  const bin = 4;
  const at4 = (x: number, y: number) => Math.floor(x / bin) * 100003 + Math.floor(y / bin);
  const grid = new Map<number, Pt[]>();
  const known = new Set<number>();
  for (const r of rings) for (const p of r) {
    const k = keyOf(p);
    if (known.has(k)) continue;
    known.add(k);
    const g = at4(p[0], p[1]);
    const cell = grid.get(g);
    if (cell) cell.push(p); else grid.set(g, [p]);
  }
  return rings.map((r) => r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy);
    if (len < 0.004) return [a];
    const on: { t: number; p: Pt }[] = [];
    for (let gx = Math.floor((Math.min(a[0], b[0]) - 0.01) / bin); gx <= Math.floor((Math.max(a[0], b[0]) + 0.01) / bin); gx++) {
      for (let gy = Math.floor((Math.min(a[1], b[1]) - 0.01) / bin); gy <= Math.floor((Math.max(a[1], b[1]) + 0.01) / bin); gy++) {
        for (const p of grid.get(gx * 100003 + gy) ?? []) {
          const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
          if (t < 0.002 || t > len - 0.002) continue;
          if (Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / len < 0.004) on.push({ t, p });
        }
      }
    }
    return [a, ...on.sort((p, o) => p.t - o.t).map((o) => o.p)];
  }));
}

/** Corners less than 5 mm apart are one. */
function weldPoints(rings: Pt[][]): Pt[][] {
  const seen = new Map<number, Pt[]>();
  const bin = (x: number, y: number) => Math.floor(x * 100) * 1000003 + Math.floor(y * 100);
  const one = (p: Pt): Pt => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const o = seen.get(bin(p[0] + i / 100, p[1] + j / 100))?.find((k) => Math.hypot(k[0] - p[0], k[1] - p[1]) < 0.005);
      if (o) return o;
    }
    const b = bin(p[0], p[1]);
    seen.set(b, [...(seen.get(b) ?? []), p]);
    return p;
  };
  return rings.map((r) => r.map(one).filter((p, i, l) => p !== l[(i + 1) % l.length]));
}

interface Edge { a: Pt; b: Pt }

/** Rings from their sides, once those that run both ways (spurs, necks of no width) are taken away. Outer rings with their holes. */
function untangle(p: Piece): Piece[] {
  const from = new Map<number, Edge[]>();
  const sides = new Set<string>();
  const all = ringsIn(p).flatMap((r) => r.map((a, i) => ({ a, b: r[(i + 1) % r.length] }))).filter((s) => keyOf(s.a) !== keyOf(s.b));
  for (const s of all) sides.add(`${keyOf(s.a)} ${keyOf(s.b)}`);
  const kept = all.filter((s) => !sides.has(`${keyOf(s.b)} ${keyOf(s.a)}`));
  if (kept.length === ringsIn(p).reduce((n, r) => n + r.length, 0)) return [p];
  for (const s of kept) { const l = from.get(keyOf(s.a)) ?? []; l.push(s); from.set(keyOf(s.a), l); }
  const rings: Pt[][] = [];
  for (const start of kept) {
    if (!from.get(keyOf(start.a))?.includes(start)) continue;
    const ring: Pt[] = [];
    let s: Edge | undefined = start;
    while (s) {
      const l: Edge[] = from.get(keyOf(s.a))!;
      l.splice(l.indexOf(s), 1);
      ring.push(s.a);
      if (keyOf(s.b) === keyOf(start.a)) break;
      const [dx, dy]: Pt = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
      const turn = (o: Edge): number => Math.atan2(dx * (o.b[1] - o.a[1]) - dy * (o.b[0] - o.a[0]), dx * (o.b[0] - o.a[0]) + dy * (o.b[1] - o.a[1]));
      s = [...(from.get(keyOf(s.b)) ?? [])].sort((x, y) => turn(y) - turn(x))[0];
    }
    if (ring.length > 2) rings.push(ring);
  }
  return nest(p.label, rings);
}

const rimOf = (p: Piece): number => ringsIn(p).reduce((s, r) => s + r.reduce((t, a, i) => { const b = r[(i + 1) % r.length]; return t + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0), 0);

/** Slivers join the face they share the most border with. */
function tidy(list: Piece[], least: number): Piece[] {
  let out = list;
  for (let guard = 0; guard < 40; guard++) {
    const s = out.filter((p) => net(p) < least || net(p) / rimOf(p) < 0.33).sort((a, b) => net(a) - net(b))[0];
    if (!s || out.length < 2) return out;
    const share = (o: Piece) => {
      const rs = stitch([...ringsIn(s), ...ringsIn(o)]);
      const n = ringsIn(s).length;
      const sides = new Set(rs.slice(n).flatMap((r) => r.map((a, i) => `${keyOf(a)} ${keyOf(r[(i + 1) % r.length])}`)));
      return rs.slice(0, n).reduce((t, r) => t + r.reduce((u, a, i) => { const b = r[(i + 1) % r.length]; return sides.has(`${keyOf(b)} ${keyOf(a)}`) ? u + Math.hypot(a[0] - b[0], a[1] - b[1]) : u; }, 0), 0);
    };
    let best: Piece | null = null;
    let most = 0.01;
    for (const o of out) if (o !== s) { const v = share(o); if (v > most) { most = v; best = o; } }
    if (!best) { out = out.filter((o) => o !== s); continue; }
    const all = [...stitch([...ringsIn(best), ...ringsIn(s)])];
    const box: Pt[] = [[-1e4, -1e4], [1e4, -1e4], [1e4, 1e4], [-1e4, 1e4]];
    out = [...out.filter((o) => o !== s && o !== best), ...pieces(best.label, all, [box])];
  }
  return out;
}

/** Heights at the corners. Where planes meet within 15 cm they are made to meet; where two faces cross along a side, the crossing becomes a corner of both. */
function raise(pieced: Piece[], planes: Pick<Region, 'plane' | 'from' | 'to'>[], floor: number): RoofFace[] {
  const stitched = stitch(weldPoints(pieced.flatMap(ringsIn)));
  let at0 = 0;
  const list = pieced.flatMap((p) => { const [ring, ...holes] = stitched.slice(at0, at0 += 1 + p.holes.length); return untangle({ label: p.label, ring, holes }); });
  const owner = list.flatMap((p, i) => ringsIn(p).map(() => i));
  let rings = list.flatMap(ringsIn);
  const z = new Map<number, { z: number; owner: number }[]>();
  /** Heights settled where two faces cross, by corner, for those two. */
  const settled = new Map<number, { z: number; owners: number[] }>();
  const height = (i: number, p: Pt) => {
    const f = settled.get(keyOf(p));
    if (f?.owners.includes(i)) return f.z; const r = planes[list[i].label]; return Math.max(floor, at(r.plane, p[0], p[1])); };
  const weld = () => {
    z.clear();
    rings.forEach((r, k) => { for (const p of r) { const key = keyOf(p); const l = z.get(key) ?? []; l.push({ z: height(owner[k], p), owner: owner[k] }); z.set(key, l); } });
    for (const l of z.values()) {
      l.sort((a, b) => a.z - b.z);
      for (let i = 0; i < l.length;) {
        let j = i + 1;
        while (j < l.length && l[j].z - l[j - 1].z < 0.15 && l[j].z - l[i].z < 0.3) j++;
        const mean = l.slice(i, j).reduce((s, e) => s + e.z, 0) / (j - i);
        for (; i < j; i++) l[i].z = mean;
      }
    }
  };
  const top = (k: number, p: Pt) => z.get(keyOf(p))!.find((e) => e.owner === owner[k])!.z;
  weld();
  // Making a corner can make another pair cross: again, until none does.
  for (let guard = 0; guard < 5; guard++) {
    const sides = new Map<string, number>();
    rings.forEach((r, k) => r.forEach((a, i) => sides.set(`${keyOf(a)} ${keyOf(r[(i + 1) % r.length])}`, k)));
    let crossed = false;
    const next = rings.map((r, k) => r.flatMap((a, i): Pt[] => {
      const b = r[(i + 1) % r.length];
      const o = sides.get(`${keyOf(b)} ${keyOf(a)}`);
      if (o === undefined) return [a];
      const [da, db] = [top(k, a) - top(o, a), top(k, b) - top(o, b)];
      if (da * db >= 0) return [a];
      // Worked out from the same end by both faces, so that they agree to the millimetre.
      const [p, q, s] = keyOf(a) < keyOf(b) ? [a, b, da / (da - db)] : [b, a, db / (db - da)];
      const m: Pt = [mm(p[0] + s * (q[0] - p[0])), mm(p[1] + s * (q[1] - p[1]))];
      if (keyOf(m) === keyOf(a) || keyOf(m) === keyOf(b)) {
        // Too close to an end to be a corner: they meet at that end.
        const e = keyOf(m) === keyOf(a) ? a : b;
        settled.set(keyOf(e), { z: Math.max(top(k, e), top(o, e)), owners: [owner[k], owner[o]] });
        crossed = true;
        return [a];
      }
      const t = keyOf(a) < keyOf(b) ? s : 1 - s;
      settled.set(keyOf(m), { z: top(k, a) + t * (top(k, b) - top(k, a)), owners: [owner[k], owner[o]] });
      crossed = true;
      return [a, m];
    }));
    if (!crossed) break;
    rings = next;
    weld();
  }
  const out: RoofFace[] = [];
  let k = 0;
  for (const p of list) {
    const { plane } = planes[p.label];
    const g = steep(plane);
    const lift = (r: Pt[]): P3[] => { const q = r.map((c): P3 => [c[0], c[1], mm(top(k, c))]); k++; return q; };
    const ring = lift(rings[k]);
    const holes = p.holes.map(() => lift(rings[k]));
    out.push({
      ring, ...(holes.length ? { holes } : {}),
      slope: Math.round(Math.atan(g) * DEG * 10) / 10,
      azimuth: g < 1e-6 ? null : Math.round((Math.atan2(-plane.a, -plane.b) * DEG + 360) % 360),
      area: Math.round(net(p) * Math.sqrt(1 + g * g) * 10) / 10,
    });
  }
  return out;
}

const flatten = (r: P3[]): Pt[] => r.map((p): Pt => [p[0], p[1]]);
const ringsOf3 = (f: RoofFace): P3[][] => [f.ring, ...(f.holes ?? [])];
export const planArea = (f: RoofFace): number => ringsOf3(f).reduce((s, r) => s + signedArea(flatten(r)), 0);
const gradient = (f: RoofFace): Pt => {
  if (f.azimuth === null) return [0, 0];
  const g = Math.tan(f.slope / DEG);
  return [-g * Math.sin(f.azimuth / DEG), -g * Math.cos(f.azimuth / DEG)];
};

/** The highest measure within `reach` metres of a point. */
function highest({ z, n, half }: Heights, p: Pt, reach: number): number {
  const cell = (2 * half) / n;
  const lim = (v: number) => Math.max(0, Math.min(n - 1, Math.floor(v / cell)));
  let top = -Infinity;
  for (let r = lim(half - p[1] - reach); r <= lim(half - p[1] + reach); r++) for (let c = lim(p[0] + half - reach); c <= lim(p[0] + half + reach); c++) top = Math.max(top, z[r * n + c]);
  return top;
}

/** Why a face cannot stay; empty when it is clean. */
function faultOf(s: Solver, g: Region2D, made: Piece[], rings: Pt[][]): string {
  const { q, regions } = s;
  const size = made.reduce((t, p) => t + net(p), 0);
  if (size < 4) return 'too small';
  if (g.label < regions.length) {
    const { plane } = regions[g.label];
    let [good, all] = [0, 0];
    let top = -Infinity;
    const zs: number[] = [];
    for (const k of g.cells) if (!s.waived[k]) for (const i of s.raster[k]) {
      if (q.low[i] || q.mask[i] !== 2) continue;
      const m = at(plane, px(q, i), py(q, i));
      all++;
      zs.push(q.z[i]);
      top = Math.max(top, m);
      if (Math.abs(q.z[i] - m) < 0.5) good++;
    }
    if (all < 6) return 'not measured';
    if (steep(plane) && good < 0.5 * all) return 'not explained';
    zs.sort((a, b) => a - b);
    // Carried on over what it was not seen on: too high there, too.
    for (const k of g.cells) if (s.waived[k]) for (const i of s.raster[k]) top = Math.max(top, at(plane, px(q, i), py(q, i)));
    // Half a metre off in plan is a metre in height on the lower slope of a mansard.
    const spare = 1 + (steep(plane) > 1.1 ? steep(plane) : 0);
    if (top > zs[Math.floor(zs.length * 0.98)] + spare) return 'above the heights';
    if (steep(plane) > 0.08 && made.some((p) => p.ring.some((c) => at(plane, c[0], c[1]) > highest(q.field, c, 2) + spare))) return 'above the heights';
  }
  // Two metres wide at least; one for the lower slope of a mansard, and for what the outline itself makes narrow.
  const steepOne = g.label < regions.length && steep(regions[g.label].plane) > 1.1;
  const slim = steepOne ? 0.45 : 0.95;
  const core = made.reduce((t, p) => t + inflatePathsD(paths(ringsIn(p)), -slim, JoinType.Miter, EndType.Polygon, 2, 3).reduce((u, r) => u + areaPathsD([r]), 0), 0);
  if (core < 0.06 * size) return 'narrow';
  if (size > 40) return '';
  for (const p of made) for (const r of ringsIn(p)) for (let i = 0; i < r.length; i++) {
    const [a, b, c] = [r[(i + r.length - 1) % r.length], r[i], r[(i + 1) % r.length]];
    const [ux, uy, vx, vy] = [a[0] - b[0], a[1] - b[1], c[0] - b[0], c[1] - b[1]];
    const cos = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
    if (cos > 0.94 && !rings.some((o) => o.some((w) => Math.hypot(w[0] - b[0], w[1] - b[1]) < 0.02))) return 'pointed';
  }
  return '';
}

// --- sides: what each one is -------------------------------------------------------------

export type RoofLineKind = 'faitage' | 'aretier' | 'noue' | 'brisure' | 'egout' | 'rive' | 'rupture';
export interface RoofLine { a: P3; b: P3; kind: RoofLineKind }

interface Side { a: P3; b: P3; face: number; other: { face: number; a: number; b: number } | null }

/** Each side once per face, with the face across it if there is one. */
function sidesOf(faces: RoofFace[]): Side[] {
  const map = new Map<string, { face: number; a: number; b: number }>();
  const list: Side[] = [];
  faces.forEach((f, face) => ringsOf3(f).forEach((r) => r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    map.set(`${keyOf(a)} ${keyOf(b)}`, { face, a: a[2], b: b[2] });
    list.push({ a, b, face, other: null });
  })));
  for (const s of list) {
    const o = map.get(`${keyOf(s.b)} ${keyOf(s.a)}`);
    if (o) s.other = { face: o.face, a: o.b, b: o.a };
  }
  return list;
}

/** Ridges, hips, valleys, breaks of slope, eaves, gable edges and steps. For the plan masse, and the drawn edges of the maquette. */
export function roofLines(roof: Roof): RoofLine[] {
  const grads = roof.faces.map(gradient);
  return sidesOf(roof.faces).flatMap((s): RoofLine[] => {
    const { a, b, other } = s;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.01) return [];
    // The face lies on the left of its side.
    const left: Pt = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
    const g = grads[s.face];
    const up = g[0] * left[0] + g[1] * left[1];
    if (!other) return [{ a, b, kind: Math.abs(a[2] - b[2]) / len > 0.05 || up < -0.05 ? 'rive' : 'egout' }];
    const [da, db] = [a[2] - other.a, b[2] - other.b];
    if (Math.max(Math.abs(da), Math.abs(db)) > 0.02) return da + db > 0 ? [{ a, b, kind: 'rupture' }] : [];
    if (keyOf(a) > keyOf(b)) return [];
    const h = grads[other.face];
    const over = -(h[0] * left[0] + h[1] * left[1]);
    if (Math.abs(up + over) < 0.05) return [];
    const level = Math.abs(a[2] - b[2]) / len < 0.05;
    const kind: RoofLineKind = up + over < 0 ? (up < 0.03 && over < 0.03 && (up < -0.03 && over < -0.03) ? (level ? 'faitage' : 'aretier') : 'brisure') : up > 0.03 && over > 0.03 ? 'noue' : 'brisure';
    return [{ a, b, kind }];
  });
}

function kindOf(faces: RoofFace[]): RoofKind {
  const total = faces.reduce((s, f) => s + planArea(f), 0);
  const share = (l: RoofFace[]) => l.reduce((s, f) => s + planArea(f), 0) / total;
  const steepOnes = faces.filter((f) => f.slope >= 48);
  if (share(steepOnes) > 0.04 && share(faces.filter((f) => f.slope < 45)) > 0.35) return 'mansarde';
  const sloped = faces.filter((f) => f.slope >= 5);
  if (share(sloped) < 0.2) return 'plat';
  const ways: { az: number; list: RoofFace[] }[] = [];
  for (const f of [...sloped].sort((a, b) => planArea(b) - planArea(a))) {
    const w = ways.find((o) => Math.abs(((f.azimuth! - o.az + 540) % 360) - 180) < 20);
    if (w) w.list.push(f); else ways.push({ az: f.azimuth!, list: [f] });
  }
  if (share(ways[0].list) > 0.85) return 'monopente';
  const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  if (ways[1] && Math.abs(turn(ways[0].az, ways[1].az) - 180) < 20 && share([...ways[0].list, ...ways[1].list]) > 0.85) return 'deux-pans';
  // A hip roof: two long sides that face away from each other, and one or two ends. Small faces do not count.
  const large = (l: RoofFace[]) => share(l) > 0.04;
  const main = ways.filter((w) => large(w.list));
  const opposite = main.some((w) => main.some((o) => Math.abs(turn(w.az, o.az) - 180) < 20));
  if (main.length >= 3 && main.length <= 4 && opposite && share(main.flatMap((w) => w.list)) > 0.8 && faces.filter((f) => large([f])).length <= 5) return 'croupe';
  return 'complexe';
}

/** Steep all over, or a small thing with a face rising more than it is wide: a tree or a wall read as a roof. */
function isBlade(faces: RoofFace[]): boolean {
  const total = faces.reduce((s, f) => s + planArea(f), 0);
  if (total < 200 && faces.reduce((s, f) => s + (f.slope > 50 ? planArea(f) : 0), 0) > 0.5 * total) return true;
  const rise = (f: RoofFace) => { const zs = f.ring.map((p) => p[2]); return Math.max(...zs) - Math.min(...zs); };
  return total < 60 && faces.some((f) => f.slope > 5 && rise(f) > 0.85 * Math.sqrt(total));
}

/**
 * Usual height of the eaves: half of the level eaves, by length, are lower. On a mansard, the foot of its steep slopes
 * only; null when they do not reach the façade over three metres, since the height is then not known.
 */
function gutterOf(faces: RoofFace[], kind: RoofKind): number | null {
  const outer = sidesOf(faces).filter((s) => !s.other && (kind !== 'mansarde' || faces[s.face].slope >= 48));
  const level = outer.filter((s) => Math.abs(s.a[2] - s.b[2]) < 0.3);
  const list = (level.length || kind === 'mansarde' ? level : outer).map((s) => ({ z: Math.min(s.a[2], s.b[2]), len: Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) })).sort((a, b) => a.z - b.z);
  const total = list.reduce((s, l) => s + l.len, 0);
  if (!total || (kind === 'mansarde' && total < 3)) return null;
  let left = total / 2;
  for (const l of list) { left -= l.len; if (left <= 0) return Math.round(l.z * 10) / 10; }
  return Math.round(list[list.length - 1].z * 10) / 10;
}

const MATERIAL: Record<string, string> = { 1: 'tuiles', 2: 'ardoises', 3: 'zinc ou aluminium', 4: 'béton', 9: 'autre' };
/** The tax files' code: up to two materials, one digit each. "0": not declared. */
export function materialOf(code: string | null | undefined): string | null {
  const names = [...new Set((code ?? '').split('').map((d) => MATERIAL[d]).filter(Boolean))];
  return names.length ? names.join(' et ') : null;
}

// --- one building ------------------------------------------------------------------------

export const SOURCE = 'IGN LiDAR HD (MNS 0,5 m) et BD TOPO';

function clipToBoard(rings: Pt[][], half: number): Pt[][] {
  if (rings[0].every(([x, y]) => Math.abs(x) <= half && Math.abs(y) <= half)) return rings;
  const box: Pt[] = [[-half, -half], [half, -half], [half, half], [-half, half]];
  const p = pieces(0, rings, [box]).sort((a, b) => net(b) - net(a))[0];
  return p ? ringsIn(p) : [];
}

/** Slots and tabs narrower than this are left out of an outline (m): they only make thin strips on the walls. */
const SLOT = 0.9;

/** Pilasters and offsets of the outline shallower than this go (m): under a steep roof they make a jagged eave. */
const RELIEF = 0.3;

function straightened(ring: Pt[]): Pt[] {
  const n = ring.length;
  if (n < 6) return [...ring];
  const far = (from: number, to: number, keep: Set<number>): void => {
    const [a, b] = [ring[from], ring[to % n]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let [k, most] = [-1, RELIEF];
    for (let i = from + 1; i < to; i++) {
      const p = ring[i];
      const t = len < 1e-6 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len ** 2));
      const d = Math.hypot(p[0] - a[0] - t * (b[0] - a[0]), p[1] - a[1] - t * (b[1] - a[1]));
      if (d > most) { most = d; k = i; }
    }
    if (k < 0) return;
    keep.add(k);
    far(from, k, keep);
    far(k, to, keep);
  };
  // From two corners that surely stay: one end of the outline, and the point farthest from it.
  let s = 0;
  ring.forEach((p, i) => { if (p[0] < ring[s][0] || (p[0] === ring[s][0] && p[1] < ring[s][1])) s = i; });
  const turned = [...ring.slice(s), ...ring.slice(0, s)];
  let e = 0;
  turned.forEach((p, i) => { if (Math.hypot(p[0] - turned[0][0], p[1] - turned[0][1]) > Math.hypot(turned[e][0] - turned[0][0], turned[e][1] - turned[0][1])) e = i; });
  ring = turned;
  const keep = new Set([0, e]);
  far(0, e, keep);
  far(e, n, keep);
  return keep.size < 3 ? ring : [...keep].sort((a, b) => a - b).map((i) => ring[i]);
}

/** The outline without its narrow slots and tabs: two walls that go out and come back side by side. */
function withoutSlots(ring: Pt[]): Pt[] {
  let r = straightened(ring);
  for (let guard = 0; guard < 60; guard++) {
    const n = r.length;
    if (n < 6) break;
    const i = r.findIndex((v1, k) => {
      const [v0, v2, v3] = [r[(k + n - 1) % n], r[(k + 1) % n], r[(k + 2) % n]];
      const [ax, ay, cx, cy] = [v1[0] - v0[0], v1[1] - v0[1], v3[0] - v2[0], v3[1] - v2[1]];
      const [la, lc] = [Math.hypot(ax, ay), Math.hypot(cx, cy)];
      return Math.hypot(v2[0] - v1[0], v2[1] - v1[1]) < SLOT && la > 0.4 && lc > 0.4 && (ax * cx + ay * cy) / (la * lc) < -0.96;
    });
    if (i < 0) break;
    const [v0, v1, v2, v3] = [-1, 0, 1, 2].map((d) => r[(i + d + n) % n]);
    const first = Math.hypot(v1[0] - v0[0], v1[1] - v0[1]) <= Math.hypot(v3[0] - v2[0], v3[1] - v2[1]);
    // The shorter of the two walls goes; the other is cut level with its start.
    const [p, a, b] = first ? [v0, v3, v2] : [v3, v0, v1];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
    const w: Pt = [a[0] + t * dx, a[1] + t * dy];
    const next = r.flatMap((v): Pt[] => (v === v1 ? [w] : v === v2 ? [] : [v])).filter((v, k, l) => { const o = l[(k + 1) % l.length]; return Math.hypot(v[0] - o[0], v[1] - o[1]) > 0.02; });
    if (next.length < 3 || Math.abs(signedArea(next)) < 0.7 * Math.abs(signedArea(ring))) break;
    r = next;
  }
  return r;
}

const level = (rings: Pt[][], z: number): RoofFace[] => raise([{ label: 0, ring: rings[0], holes: rings.slice(1) }], [{ plane: { a: 0, b: 0, c: z }, from: z, to: z }], -1e3);

/** Drawn height of each cell; NaN where nothing is drawn. */
function drawnOn(q: Patch, list: Piece[], planes: Region[]): Float32Array {
  const boxes = list.map((p) => ({ p, x0: Math.min(...p.ring.map((c) => c[0])), x1: Math.max(...p.ring.map((c) => c[0])), y0: Math.min(...p.ring.map((c) => c[1])), y1: Math.max(...p.ring.map((c) => c[1])) }));
  const z = new Float32Array(q.mask.length).fill(NaN);
  let hit: (typeof boxes)[number] | undefined;
  for (let i = 0; i < z.length; i++) {
    if (q.mask[i] !== 2) continue;
    const c: Pt = [px(q, i), py(q, i)];
    const holds = (o: (typeof boxes)[number]) => c[0] >= o.x0 && c[0] <= o.x1 && c[1] >= o.y0 && c[1] <= o.y1 && insideRing(c, o.p.ring) && !o.p.holes.some((h) => insideRing(c, h));
    // Most often the same face as the cell before.
    if (!hit || !holds(hit)) hit = boxes.find(holds);
    if (hit && hit.p.label < planes.length) z[i] = at(planes[hit.p.label].plane, c[0], c[1]);
  }
  return z;
}

/** A roof with less than this wrong is drawn as it is (m²). */
const PASS = 6;
/** Roof more than half a metre off, against roof that looks wrong, when two ways to draw it are compared. */
const MISFIT = 0.2;

/**
 * How wrong a finished roof looks, in square metres: parts drawn a metre too high or too low, corners standing above
 * everything around them, and what the eye takes for a fault whatever the heights: splinters, notches, low steps.
 */
function wrongness(q: Patch, z: ArrayLike<number>, faces: RoofFace[], rings: Pt[][]): number {
  const { w, mask, cell } = q;
  const off = new Int8Array(mask.length);
  for (let i = 0; i < off.length; i++) if (mask[i] === 2 && !Number.isNaN(z[i])) { const e = z[i] - q.z[i]; off[i] = e > 1 ? 1 : e < -1 ? -1 : 0; }
  let wrong = 0;
  // Only where three cells side by side agree: chimneys, dormers and the smear along walls do not count.
  const core = off.map((v, i) => (v && [1, -1, w, -w, w + 1, w - 1, 1 - w, -w - 1].every((d) => off[i + d] === v) ? v : 0));
  for (let seed = 0; seed < core.length; seed++) {
    const v = core[seed];
    if (!v) continue;
    const cells = [seed];
    core[seed] = 0;
    for (let k = 0; k < cells.length; k++) for (const d of [1, -1, w, -w]) if (core[cells[k] + d] === v) { core[cells[k] + d] = 0; cells.push(cells[k] + d); }
    // The core has lost a cell all round.
    const side = Math.sqrt(cells.length) + 2;
    const area = side * side * cell * cell;
    if (area >= (v > 0 ? 5 : 9)) wrong += area * (v > 0 ? 1 : 0.7);
  }
  for (const f of faces) {
    if (f.slope > 4) {
      const top = Math.max(...f.ring.map((p) => p[2]));
      const over = Math.max(0, ...f.ring.filter((p) => p[2] > top - 0.05).map((p) => p[2] - highest(q.field, [p[0], p[1]], 1.5)));
      if (over > 0.5) wrong += 6 + 4 * Math.min(4, over);
    }
    for (const r of ringsOf3(f)) for (let i = 0; i < r.length; i++) {
      const [a, b, c] = [r[(i + r.length - 1) % r.length], r[i], r[(i + 1) % r.length]];
      const [ux, uy, vx, vy] = [a[0] - b[0], a[1] - b[1], c[0] - b[0], c[1] - b[1]];
      if ((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1) > 0.9 && !rings.some((o) => o.some((p) => Math.hypot(p[0] - b[0], p[1] - b[1]) < 0.05))) wrong += 4;
    }
  }
  for (const n of notches(faces)) wrong += n;
  return wrong;
}

/** Sides between two faces that are shorter than a metre, and steps too low to be real: 2 m² for each. */
function notches(faces: RoofFace[]): number[] {
  const low = new Map<string, number>();
  const runs: Side[] = [];
  for (const s of sidesOf(faces)) {
    if (!s.other || s.face > s.other.face) continue;
    const last = runs[runs.length - 1];
    const same = last && last.face === s.face && last.other!.face === s.other.face && keyOf(last.b) === keyOf(s.a)
      && Math.abs((last.b[0] - last.a[0]) * (s.b[1] - s.a[1]) - (last.b[1] - last.a[1]) * (s.b[0] - s.a[0])) < 0.03 * Math.hypot(last.b[0] - last.a[0], last.b[1] - last.a[1]) * Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    if (same) runs[runs.length - 1] = { ...last, b: s.b }; else runs.push({ ...s });
    const step = Math.max(Math.abs(s.a[2] - s.other.a), Math.abs(s.b[2] - s.other.b));
    const pair = `${s.face} ${s.other.face}`;
    if (Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 0.5) low.set(pair, Math.max(low.get(pair) ?? 0, step));
  }
  return [...runs.filter((s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) < SHORT), ...[...low.values()].filter((v) => v > 0.03 && v < 0.5)].map(() => 2);
}

/** Model against heights. `z` gives the drawn height of a cell, or NaN where nothing is drawn. */
function errors(q: Patch, z: (i: number) => number): { rmse: number; p90: number; coverage: number } {
  const all: number[] = [];
  let [good, seen] = [0, 0];
  for (let i = 0; i < q.mask.length; i++) {
    if (q.mask[i] !== 2) continue;
    seen++;
    const m = z(i);
    const e = Number.isNaN(m) ? (q.low[i] ? 0 : 9) : Math.abs(m - q.z[i]);
    if (e < 0.5) good++;
    if (!q.low[i] && !Number.isNaN(m)) all.push(e);
  }
  all.sort((a, b) => a - b);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { rmse: r2(Math.sqrt(all.reduce((s, e) => s + e * e, 0) / Math.max(1, all.length))), p90: r2(all[Math.floor(all.length * 0.9)] ?? 0), coverage: r2(good / Math.max(1, seen)) };
}

/**
 * The heights on a grid of the building's own: along its walls, and always placed the same way on them. The survey's grid
 * falls anywhere on a building, and what is read from it would change with that.
 */
function ownGrid(rings: Pt[][], field: Heights): { rings: Pt[][]; field: Heights; out: (p: Pt) => Pt; back: (r: Roof) => Roof } {
  const [c, s] = wallDirections(rings)[0] ?? [1, 0];
  const turned = rings.map((r) => r.map(([x, y]): Pt => [x * c + y * s, y * c - x * s]));
  const [xs, ys] = [turned[0].map((p) => p[0]), turned[0].map((p) => p[1])];
  const [mx, my] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  const cell = (2 * field.half) / field.n;
  const half = Math.ceil(Math.max(Math.max(...xs) - mx, Math.max(...ys) - my) + 4);
  const n = Math.round((2 * half) / cell);
  const out = ([x, y]: Pt): Pt => [(x + mx) * c - (y + my) * s, (x + mx) * s + (y + my) * c];
  const z = new Float32Array(n * n);
  const lim = (v: number) => Math.max(0, Math.min(field.n - 1, v));
  for (let i = 0; i < z.length; i++) {
    const [x, y] = out([((i % n) + 0.5) * cell - half, half - (Math.floor(i / n) + 0.5) * cell]);
    const [u, v] = [(x + field.half) / cell - 0.5, (field.half - y) / cell - 0.5];
    const [u0, v0] = [Math.floor(u), Math.floor(v)];
    const get = (du: number, dv: number) => field.z[lim(v0 + dv) * field.n + lim(u0 + du)];
    const [a, b, d, e] = [get(0, 0), get(1, 0), get(0, 1), get(1, 1)];
    const [fu, fv] = [u - u0, v - v0];
    // At a wall the nearest measure: a mean of roof and street is the height of nothing.
    z[i] = Math.max(a, b, d, e) - Math.min(a, b, d, e) > 1.5 ? get(Math.round(fu), Math.round(fv)) : (a * (1 - fu) + b * fu) * (1 - fv) + (d * (1 - fu) + e * fu) * fv;
  }
  const lift = (r: P3[]): P3[] => r.map(([x, y, h]): P3 => { const p = out([x, y]); return [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4, h]; });
  const angle = Math.atan2(s, c) * DEG;
  return {
    rings: turned.map((r) => r.map(([x, y]): Pt => [x - mx, y - my])), field: { z, n, half }, out,
    back: (r) => ({ ...r, faces: r.faces.map((f) => ({ ...f, ring: lift(f.ring), ...(f.holes ? { holes: f.holes.map(lift) } : {}), azimuth: f.azimuth === null ? null : Math.round(f.azimuth - angle + 360) % 360 })) }),
  };
}

export function reconstruct(b: Footprint, field: Heights | null, ground: Ground | null): Roof {
  const half = field?.half ?? 200;
  let rings = clipToBoard([withoutSlots(ccw(b.ring)), ...b.holes.map((h) => withoutSlots([...ccw(h)].reverse())).filter((h) => Math.abs(signedArea(h)) > 3)], half);
  // On a slope BD TOPO's foot is at times above the ground, even above a low roof: the lower of the two then.
  const soil = ground ? Math.min(...b.ring.map((p) => groundAt(ground, p))) : NaN;
  const base = !Number.isFinite(b.groundZ) ? soil || 0 : soil < b.groundZ - 1 ? soil : b.groundZ;
  const material = materialOf(b.roofCode);
  const block = (note: string): Roof => ({
    id: b.id, kind: 'inconnu', method: 'bloc', note, faces: rings.length ? level(rings, base + (b.height ?? 0.2)) : [], base, gutter: null, ridge: null,
    rmse: null, p90: null, coverage: 0, open: 0, material, source: 'IGN BD TOPO',
  });
  if (!rings.length) return block('hors du relevé');
  if (!field || !ground) return block('pas de relevé LiDAR HD ici');
  const own = ownGrid(rings, field);
  rings = own.rings;
  return own.back(build());

  function build(): Roof {
    const q = patchOf(rings, own.field, (p) => groundAt(ground!, own.out(p)));
    if (!q) return block('trop petit pour être mesuré');
    let low = 0;
    for (let i = 0; i < q.low.length; i++) low += q.low[i];
    if (low > 0.7 * q.count) return block('rien de bâti à cet endroit dans le relevé : construit ou démoli depuis, ou couvert très bas');

    /** The level most cells agree on, within 75 cm; BD TOPO's block when fewer than half do. */
    const plain = (why: string): Roof => {
      const zs: number[] = [];
      for (let i = 0; i < q.mask.length; i++) if (q.mask[i] === 2 && !q.low[i]) zs.push(q.z[i]);
      zs.sort((x, y) => x - y);
      const m = mode(zs, 1.5);
      if (zs.length < 3 || m.share < 0.5) return block(why);
      const mid = m.z;
      return { ...block(`${why} : hauteur mesurée, dessiné plat`), method: 'plat', faces: level(rings, mid), ridge: Math.round(mid * 10) / 10, ...errors(q, () => mid), source: SOURCE };
    };

    const label = new Int32Array(q.mask.length).fill(-1);
    const found = growRegions(q, label, facadeStrips(q, label, rings));
    const flat = found.reduce((s, r) => s + r.cells.length, 0) / Math.max(1, q.count - low);
    if (!found.length || flat < 0.35) {
      return plain(q.count - low < 40 ? 'trop petit pour que sa forme se lise' : 'relevé trop confus, sans doute sous des arbres');
    }
    const dirs = wallDirections(rings);
    if (!dirs.length) dirs.push([1, 0], [0, 1]);
    // One short oblique wall does not make oblique steps.
    const square = wallDirections(rings, 0.2);
    straighten(found, dirs);
    const regions = mergeRegions(found, label);
    straighten(regions, dirs);
    bound(q, regions);
    let open = findOpen(q, label);
    const xs = rings[0].map((p) => p[0]);
    const ys = rings[0].map((p) => p[1]);
    const box: [number, number, number, number] = [Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) + 1, Math.max(...ys) + 1];
    const solve = (steps: Pt[]) => {
      const lines = findLines(q, spread(q, label), regions, steps, rings);
      const { pts, cells } = arrange(box, lines);
      // Room for the level roofs that replace what no plane explains.
      const all = [...regions, ...Array.from({ length: 8 }, (): Region => ({ sums: new Sums(), plane: { a: 0, b: 0, c: 0 }, cells: [], from: 0, to: 0 }))];
      const solver = new Solver(q, all, regions.length, pts, cells, lines, open, rings).run(COSTS[0]);
      return solver;
    };
    const steps = square.length ? square : dirs;
    let first = solve(steps);
    // Wings and light wells no plane was found for: they get a level roof of their own.
    for (let i = 0; i < 2 && leftOut(q, first, regions, label); i++) { open ||= label.includes(OPEN); first = solve(steps); }
    if (hippedEnds(q, first, regions, label, rings)) first = solve(steps);
    /** One way to draw this roof, and what is wrong with it. */
    const attempt = (solver: Solver, strict: boolean) => {
      const { pts, cells } = solver;
      const planes = solver.regions;
      let list: Piece[] = [];
      // A face that is not clean goes, and the rest is worked out again; at the worst a single plane is left.
      for (let guard = 0; guard < 40; guard++) {
        const groups = solver.groups().filter((g) => g.cells.some((k) => solver.inside[k]));
        const made = groups.map((g) => (groups.length === 1 && g.label < planes.length ? [{ label: g.label, ring: rings[0], holes: rings.slice(1) }]
          : pieces(g.label, g.cells.map((k) => cells[k].map((i) => pts[i])), rings)));
        list = made.flat();
        if (groups.length < 2) break;
        const bad = groups.map((g, i) => ({ g, n: g.cells.reduce((t, k) => t + solver.seen[k], 0), bad: faultOf(solver, g, made[i], rings) })).filter((o) => o.bad).sort((x, y) => x.n - y.n);
        if (!bad.some((o) => solver.refuse(o.g, o.bad === 'not explained' || o.bad === 'above the heights' ? (strict ? 40 + 0.25 * o.n : 0) : 1e9))) break;
        for (const g of solver.groups()) solver.improve(g.cells, solver.face);
        solver.smooth();
      }
      list = tidy(list, 3);
      const court = list.filter((p) => p.label >= planes.length);
      const roofs = list.filter((p) => p.label < planes.length);
      if (!roofs.length) return null;
      const faces = raise(roofs, planes, base + 1.5);
      const z = drawnOn(q, list, planes);
      let [far, all] = [0, 0];
      for (let i = 0; i < z.length; i++) if (q.mask[i] === 2) { all++; if (Number.isNaN(z[i]) ? !q.low[i] : Math.abs(z[i] - q.z[i]) > 0.5) far++; }
      const wrong = wrongness(q, z, faces, rings);
      return { roofs, court, faces, z, wrong, pass: wrong <= PASS && far < 0.15 * all, score: wrong + MISFIT * far * q.cell * q.cell };
    };
    // The best of a few: as found first, then the others only when it does not pass.
    let best = attempt(first, false);
    const ways: (() => ReturnType<typeof attempt>)[] = [() => attempt(first.again(), true), () => attempt(first.run(COSTS[1]), false), () => attempt(first.run(COSTS[2]), true)];
    if (square.length && square.length < dirs.length) ways.push(() => attempt(solve(dirs), false));
    for (const way of ways) {
      if (best?.pass) break;
      const other = way();
      if (other && (!best || other.score < best.score - 1)) best = other;
    }
    if (!best) return block('rien de bâti à cet endroit dans le relevé');
    const { roofs, court, faces, z } = best;
    const err = errors(q, (i) => z[i]);
    // None passes: a flat roof, when it is no further from the heights than the shape is.
    if (best.wrong > PASS) {
      const flat = plain('forme incertaine');
      // A slope that explains the heights better stays, whatever is wrong with it.
      if (flat.method === 'plat' && flat.coverage > err.coverage && best.wrong > wrongness(q, z.map((v) => (Number.isNaN(v) ? v : flat.ridge!)), flat.faces, rings)) return flat;
    }
    if (err.coverage < 0.5) {
      const flat = plain('forme non reconnue dans le relevé, sans doute sous des arbres');
      if (err.coverage < 0.35 || flat.coverage >= err.coverage) return flat;
    }
    // A small roof is simple: poorly explained, it is something else.
    if (roofs.reduce((t, p) => t + net(p), 0) < 40 && (err.rmse > 0.6 || err.coverage < 0.7)) return plain('forme incertaine sur une si petite surface');
    if (isBlade(faces)) return plain('forme peu vraisemblable, sans doute un arbre ou un mur');
    const ridge = Math.max(...faces.flatMap((f) => f.ring.map((p) => p[2])));
    const kind = kindOf(faces);
    const gutter = gutterOf(faces, kind);
    const notes = [
      ...(err.coverage < 0.75 || best.wrong > Math.max(PASS, 0.1 * roofs.reduce((t, p) => t + net(p), 0)) ? [`forme approchée : ${Math.round((1 - err.coverage) * 100)} % du toit est à plus de 50 cm du relevé, cheminées, lucarnes et bords compris`] : []),
      ...(gutter === null ? ['hauteur d’égout non lue : le brisis ne se voit pas jusqu’à la façade'] : []),
    ];
    return {
      id: b.id, kind, method: 'plans', note: notes.join(' ; '), faces, base,
      gutter, ridge: Math.round(ridge * 10) / 10, ...err,
      open: Math.round(court.reduce((s, p) => s + net(p), 0)), material, source: SOURCE,
    };
  }
}

// --- a row of buildings --------------------------------------------------------------------

/** Eaves or ridges of attached buildings closer than this are one line (m). */
const ROW = 0.4;

/**
 * Buildings side by side whose ridges or eaves differ by a few decimetres are given the same ones: that is less than the
 * outlines and the survey can tell. Planes stay planes: heights are only stretched, a few per cent at most, or moved.
 */
export function alignRoofs<T extends Roof | null>(roofs: T[]): T[] {
  const cell = 1;
  const at1 = (x: number, y: number) => Math.floor(x / cell) * 100003 + Math.floor(y / cell);
  const marks = new Map<number, Set<number>>();
  const walls = roofs.map((r) => (r && r.method !== 'bloc' && r.ridge !== null ? sidesOf(r.faces).filter((s) => !s.other) : []));
  const along = (s: Side, f: (x: number, y: number) => void) => {
    const n = Math.max(1, Math.round(Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1])));
    for (let i = 0; i < n; i++) f(s.a[0] + ((i + 0.5) / n) * (s.b[0] - s.a[0]), s.a[1] + ((i + 0.5) / n) * (s.b[1] - s.a[1]));
  };
  walls.forEach((l, i) => l.forEach((s) => along(s, (x, y) => { const k = at1(x, y); const m = marks.get(k); if (m) m.add(i); else marks.set(k, new Set([i])); })));
  // Metres of wall two buildings have in common, within a metre.
  const beside: Map<number, number>[] = roofs.map(() => new Map());
  walls.forEach((l, i) => l.forEach((s) => along(s, (x, y) => {
    const near = new Set<number>();
    for (const [dx, dy] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) for (const o of marks.get(at1(x + dx, y + dy)) ?? []) if (o !== i) near.add(o);
    for (const o of near) beside[i].set(o, (beside[i].get(o) ?? 0) + 1);
  })));
  const size = roofs.map((r) => (r ? r.faces.reduce((t, f) => t + planArea(f), 0) : 0));
  const order = roofs.map((_, i) => i).filter((i) => walls[i].length).sort((a, b) => size[b] - size[a]);
  const goal = (of: (r: Roof) => number | null): (number | null)[] => {
    const out: (number | null)[] = roofs.map((r) => (r ? of(r) : null));
    const done = new Set<number>();
    for (const seed of order) {
      const z = of(roofs[seed]!);
      if (done.has(seed) || z === null) continue;
      const row = [seed];
      done.add(seed);
      for (let i = 0; i < row.length; i++) for (const [o, len] of beside[row[i]]) {
        const v = of(roofs[o]!);
        if (!done.has(o) && len >= 3 && v !== null && Math.abs(v - z) <= ROW) { done.add(o); row.push(o); }
      }
      if (row.length < 2) continue;
      const mean = row.reduce((t, i) => t + size[i] * of(roofs[i]!)!, 0) / row.reduce((t, i) => t + size[i], 0);
      for (const i of row) out[i] = mean;
    }
    return out;
  };
  const [ridges, gutters] = [goal((r) => r.ridge), goal((r) => r.gutter)];
  return roofs.map((r, i) => {
    if (!r || !walls[i].length || (ridges[i] === r.ridge && gutters[i] === r.gutter)) return r;
    const [top, low] = [r.ridge!, r.gutter];
    let k = 1;
    if (low !== null && top - low > 1.5) k = (ridges[i]! - gutters[i]!) / (top - low);
    if (Math.abs(k - 1) > 0.2) k = 1;
    const move = (z: number) => mm(ridges[i]! + (z - top) * k);
    const lift = (q: P3[]) => q.map((p): P3 => [p[0], p[1], move(p[2])]);
    const r1 = (v: number) => Math.round(v * 10) / 10;
    return {
      ...r, ridge: r1(move(top)), gutter: low === null ? null : r1(move(low)),
      faces: r.faces.map((f) => ({
        ...f, ring: lift(f.ring), ...(f.holes ? { holes: f.holes.map(lift) } : {}), slope: r1(Math.atan(Math.tan(f.slope / DEG) * k) * DEG),
        area: r1((f.area * Math.cos(f.slope / DEG)) * Math.sqrt(1 + (Math.tan(f.slope / DEG) * k) ** 2)),
      })),
    };
  });
}

// --- drawing it ------------------------------------------------------------------------------

export interface RoofMesh {
  /** Triangles in three's axes (x east, y up from `datum`, z south). */
  roof: Float32Array;
  walls: Float32Array;
  /** Pairs of points: ridges, hips, valleys, eaves, steps, and the upright corners. */
  edges: Float32Array;
}

/** Roof and walls of some buildings. Sides are shared corner for corner: no gap, no overlap. `down`: how far walls go under their foot. */
export function roofMesh(roofs: Roof[], datum: number, down = 1, underside = false): RoofMesh {
  const [roof, walls, edges]: number[][] = [[], [], []];
  for (const r of roofs) {
    const foot = r.base - down;
    const put = (out: number[], x: number, y: number, z: number) => { out.push(x, z - datum, -y); };
    const heights = new Map<number, number[]>();
    for (const f of r.faces) for (const ring of ringsOf3(f)) for (const p of ring) {
      const k = keyOf(p);
      const l = heights.get(k) ?? [foot];
      if (!l.includes(p[2])) l.push(p[2]);
      heights.set(k, l);
    }
    for (const l of heights.values()) l.sort((a, b) => a - b);
    for (const f of r.faces) {
      const rings = ringsOf3(f);
      const all = rings.flat();
      for (const t of triangulate(rings)) {
        for (const i of t) put(roof, all[i][0], all[i][1], all[i][2]);
        if (underside) for (const i of [t[0], t[2], t[1]]) put(walls, all[i][0], all[i][1], foot);
      }
    }
    const corner = new Map<number, Pt[]>();
    for (const { a, b, other } of sidesOf(r.faces)) {
      const [la, lb] = [other ? other.a : foot, other ? other.b : foot];
      if (a[2] - la < 1e-6 && b[2] - lb < 1e-6) continue;
      const chain = (p: P3, from: number) => heights.get(keyOf(p))!.filter((z) => z >= from - 1e-9 && z <= p[2] + 1e-9);
      const [ca, cb] = [chain(a, la), chain(b, lb)];
      let [i, j] = [0, 0];
      while (i + 1 < ca.length || j + 1 < cb.length) {
        const goA = j + 1 >= cb.length || (i + 1 < ca.length && ca[i + 1] - la <= cb[j + 1] - lb);
        put(walls, a[0], a[1], ca[i]);
        put(walls, b[0], b[1], cb[j]);
        if (goA) put(walls, a[0], a[1], ca[++i]); else put(walls, b[0], b[1], cb[++j]);
      }
      if (!other) {
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const d: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
        for (const p of [a, b]) { const l = corner.get(keyOf(p)) ?? []; l.push(d); corner.set(keyOf(p), l); }
      }
    }
    for (const f of r.faces) for (const ring of ringsOf3(f)) for (const p of ring) {
      const d = corner.get(keyOf(p));
      if (!d) continue;
      corner.delete(keyOf(p));
      if (d.length > 1 && Math.abs(d[0][0] * d[1][1] - d[0][1] * d[1][0]) < 0.4) continue;
      put(edges, p[0], p[1], foot);
      put(edges, p[0], p[1], p[2]);
    }
    for (const l of roofLines(r)) { put(edges, ...l.a); put(edges, ...l.b); }
  }
  return { roof: Float32Array.from(roof), walls: Float32Array.from(walls), edges: Float32Array.from(edges) };
}

function triangulate(rings: P3[][]): number[][] {
  const starts: number[] = [];
  let n = 0;
  for (const r of rings) { if (n) starts.push(n); n += r.length; }
  const [ox, oy] = rings[0][0];
  const t = Earcut.triangulate(rings.flat().flatMap((p) => [p[0] - ox, p[1] - oy]), starts, 2);
  return Array.from({ length: t.length / 3 }, (_, i) => [t[3 * i], t[3 * i + 1], t[3 * i + 2]]);
}

/** One stretch of a section: the building fills from `z0` up to a line going from `za` to `zb`. */
export interface RoofSlice { from: number; to: number; z0: number; za: number; zb: number }

/** The roof along a section line, left to right, in metres from `cut.a`. */
export function sliceRoof(roof: Roof, cut: { a: Pt; b: Pt }): RoofSlice[] {
  const len = Math.hypot(cut.b[0] - cut.a[0], cut.b[1] - cut.a[1]) || 1;
  const u: Pt = [(cut.b[0] - cut.a[0]) / len, (cut.b[1] - cut.a[1]) / len];
  const side = (p: P3) => (p[0] - cut.a[0]) * -u[1] + (p[1] - cut.a[1]) * u[0];
  const along = (p: P3) => (p[0] - cut.a[0]) * u[0] + (p[1] - cut.a[1]) * u[1];
  return roof.faces.flatMap((f) => {
    const hits = ringsOf3(f).flatMap((r) => r.flatMap((a, i) => {
      const b = r[(i + 1) % r.length];
      const [sa, sb] = [side(a), side(b)];
      if (sa > 0 === sb > 0) return [];
      const k = sa / (sa - sb);
      return [{ t: along(a) + k * (along(b) - along(a)), z: a[2] + k * (b[2] - a[2]) }];
    })).sort((a, b) => a.t - b.t);
    return Array.from({ length: hits.length >> 1 }, (_, i): RoofSlice => ({ from: hits[2 * i].t, to: hits[2 * i + 1].t, z0: roof.base, za: hits[2 * i].z, zb: hits[2 * i + 1].z }));
  }).filter((s) => s.to - s.from > 1e-3).sort((a, b) => a.from - b.from);
}
