/**
 * Independent check of the roofs drawn by src/volume/lod2.ts: counts what an architect would see as a fault from a
 * bird's-eye view, and how far the roofs are from the measured heights. It uses the drawn faces only, never the way
 * they were made. Pure functions, then a small command line at the end:
 *
 *   npx esbuild scripts/roof-faults.ts --bundle --platform=node --format=esm --outfile=node_modules/.cache/roof-faults.mjs
 *   node node_modules/.cache/roof-faults.mjs <folder> <place>... [--lod2 <built module>] [--json <file>] [--worst 15]
 *
 * For each place the folder holds <place>.json ({ lon, lat, fc: BD TOPO buildings as GeoJSON }), <place>-mns.bil
 * (800 × 800 float32, 400 m wide) and <place>-mnt.bil (161 × 161 float32, posts 2.5 m apart, same square).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { differenceD, EndType, FillRule, inflatePathsD, intersectD, JoinType, unionD, type PathsD } from 'clipper2-ts';
import { makeFrame, polygons, signedArea, type Pt } from '../src/volume/frame';
import type { Footprint, Heights, P3, Roof, RoofFace, RoofMesh } from '../src/volume/lod2';
import { groundAt, type Ground } from '../src/volume/site3d';

// --- what counts as a fault ---------------------------------------------------------

export const LIMITS = {
  /** A whole face narrower than this (m) is drawn from three 0.5 m cells or fewer: too few to know its slope. */
  narrowFace: 1.5,
  /** Part of a face narrower than this (m): two cells, the width over which the heights are smeared at a wall. */
  strip: 1,
  /** m² and m: a smaller tail than this is not seen from above. */
  stripArea: 0.6, stripLength: 1.5,
  /** Inner edge shorter than this (m): two cells, so its direction is not measured. Folds along their slope, steps in plan. */
  shortEdge: 1,
  /** Degrees in plan: a hip between a 60° and a 40° slope still makes 26°; under 20° it reads as a splinter. */
  sharp: 20,
  /** Step (m) under half a metre: CityGML's LoD2 leaves out smaller roof relief, and it reads as a crack, not as a level. */
  step: 0.5, stepLength: 0.5,
  /** Below this (m) two faces are taken as joined: twice the rounding of the coordinates, unseen at any zoom. */
  joined: 0.02,
  /** Two ridges in line within this (m) side by side, and this far apart end to end, are one ridge to the eye. */
  ridgeAside: 0.8, ridgeGap: 1, ridgeOff: 0.05,
  /** Degrees between two joined faces: a 0.1 m height error over 2 m of roof turns a plane by 3°; 5° is not seen in shading. */
  coplanar: 5,
  /**
   * m above every height within 1.5 m: 0.2 m of noise, 0.25 m lost by 0.5 m cells on a 45° ridge, and a margin. It must
   * also top everything within 3 m by 0.3 m: else it is an outline a metre off, or an eave too high, which `bulge` sees.
   */
  peak: 0.6, around: 1.5, peakFar: 0.3, aroundFar: 3,
  /** Degrees: only the top of a sloping face can be a spike, and only its foot a pit. A level face too high is a bulge. */
  spikeSlope: 5,
  /** m: peaks nearer than this are one spike. */
  sameSpot: 2,
  /** m under every height within 1.5 m, inside the outline: heights at walls drop by themselves, so looser. */
  pit: 1,
  /** Roof drawn more than 1 m above the heights over 6 m²: nothing real is measured lower than it is, over that size. */
  bulge: 1, bulgeArea: 6,
  /** Heights more than 1 m above the drawn roof over 12 m²: bigger than a dormer or a stack, a volume is missing. */
  missed: 1, missedArea: 12,
  /** Both must hold this many cells with all eight neighbours in: else it is the smear along a wall or an outline a metre off. */
  solid: 4,
  /** m² missing or drawn twice: the size of a visible hole; slivers from rounding stay far below. */
  gap: 0.5,
  /** m: an outline moved by less than this is within BD TOPO's own error, and leaves no hole anyone sees. */
  gapWidth: 0.3,
  /** m out of its plane: val3dity's default is 0.01; 0.05 is where a triangle's crease starts to show in the shading. */
  flatness: 0.05,
  /** Neighbours in a row: steps between these (m), over at least this length, that the heights do not show within `rowProof`. */
  rowLow: 0.1, rowHigh: 0.5, rowLength: 2, rowProof: 0.1,
  /** Cells nearer than this (m) to the outline are left out of the errors: BD TOPO's outlines are off by up to a metre. */
  border: 0.75,
  /** m and m²: something this far above the drawn roof and this small is a chimney, a dormer or a lift housing. */
  detail: 0.5, detailArea: 8,
} as const;

/** Points per fault at its usual size. 6: seen across the district; 3: seen on looking at the building; 1: seen on zooming in. */
export const WEIGHTS = {
  'peak': 6, 'pit': 4, 'bulge': 6, 'missed volume': 3, 'gap': 6, 'overlap': 4, 'crack': 6,
  'crossed step': 3, 'narrow face': 3, 'thin strip': 3, 'sharp angle': 3, 'small step': 2, 'short edge': 2,
  'ridge missed': 2, 'coplanar': 1, 'not flat': 1, 'row step': 2, 'row ridge': 2,
} as const;
export type FaultType = keyof typeof WEIGHTS;
export const FAULT_TYPES = Object.keys(WEIGHTS) as FaultType[];

export interface Fault {
  type: FaultType;
  /** Local metres, east and north. */
  at: Pt;
  z: number;
  /** In the unit of the limit it breaks: m, m² or degrees. */
  size: number;
  points: number;
}

export interface Accuracy { cells: number; median: number; p90: number; within: number }

export interface BuildingReport {
  id: string;
  index: number;
  method: Roof['method'];
  at: Pt;
  area: number;
  faces: number;
  faults: Fault[];
  points: number;
  /** Every cell away from the outline; then without chimneys, dormers and lift housings. Null without heights. */
  raw: Accuracy | null;
  clean: Accuracy | null;
}

export interface DistrictReport {
  buildings: BuildingReport[];
  counts: Record<FaultType, number>;
  /** Buildings with at least one fault of the type. */
  touched: Record<FaultType, number>;
  points: number;
  pointsPer1000m2: number;
  /** Shares of all buildings, from 0 to 1. */
  spotless: number;
  /** With a fault seen without zooming in (3 points or more). */
  marred: number;
  blocks: number;
  flats: number;
  /** Share of the built area left as blocks. */
  blockArea: number;
  raw: Accuracy;
  clean: Accuracy;
  /** Steps of 0.1 to 0.5 m between neighbours that the heights confirm: no fault, but they show. */
  trueRowSteps: number;
}

// --- small tools ----------------------------------------------------------------------

const DEG = 180 / Math.PI;
const ringsOf = (f: RoofFace): P3[][] => [f.ring, ...(f.holes ?? [])];
const flat = (r: P3[]): Pt[] => r.map((p): Pt => [p[0], p[1]]);
const paths = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));
const areaOf = (ps: PathsD): number => ps.reduce((s, p) => s + signedArea(p.map(({ x, y }): Pt => [x, y])), 0);
const planArea = (f: RoofFace): number => ringsOf(f).reduce((s, r) => s + signedArea(flat(r)), 0);
const dist = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const middle = (r: ArrayLike<number>[]): Pt => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];

function toSegment(p: ArrayLike<number>, a: ArrayLike<number>, b: ArrayLike<number>): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
const toRings = (p: ArrayLike<number>, rs: ArrayLike<number>[][]): number => {
  let d = Infinity;
  for (const r of rs) for (let i = 0; i < r.length; i++) d = Math.min(d, toSegment(p, r[i], r[(i + 1) % r.length]));
  return d;
};

interface Plane { a: number; b: number; c: number; slope: number; off: number }

/** Mean plane of a ring (Newell), and how far its corners stand from it. */
function planeOf(f: RoofFace): Plane {
  let [nx, ny, nz] = [0, 0, 0];
  const [ox, oy, oz] = f.ring[0];
  for (const r of ringsOf(f)) r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    nx += (p[1] - q[1]) * (p[2] + q[2] - 2 * oz);
    ny += (p[2] - q[2]) * (p[0] + q[0] - 2 * ox);
    nz += (p[0] - q[0]) * (p[1] + q[1] - 2 * oy);
  });
  if (Math.abs(nz) < 1e-9) return { a: 0, b: 0, c: oz, slope: 0, off: 0 };
  const [a, b] = [-nx / nz, -ny / nz];
  const all = ringsOf(f).flat();
  const cs = all.map((p) => p[2] - a * p[0] - b * p[1]);
  const c = (Math.min(...cs) + Math.max(...cs)) / 2;
  const g = Math.hypot(a, b);
  return { a, b, c, slope: Math.atan(g) * DEG, off: (Math.max(...cs) - Math.min(...cs)) / 2 / Math.sqrt(1 + g * g) };
}

const zOf = (p: Plane, x: number, y: number): number => p.a * x + p.b * y + p.c;
const between = (p: Plane, q: Plane): number => Math.acos(Math.min(1, (p.a * q.a + p.b * q.b + 1) / Math.sqrt((p.a ** 2 + p.b ** 2 + 1) * (q.a ** 2 + q.b ** 2 + 1)))) * DEG;

/** What is left of a shape once every part narrower than `width` is taken away. */
function opened(ps: PathsD, width: number): PathsD {
  const core = inflatePathsD(ps, -width / 2, JoinType.Miter, EndType.Polygon, 12, 4);
  return core.length ? inflatePathsD(core, width / 2 + 0.005, JoinType.Miter, EndType.Polygon, 12, 4) : [];
}

/** A steep face laid flat: seen from above, the lower slope of a mansard is thin without being a sliver. */
function laidFlat(rings: P3[][], p: Plane): Pt[][] {
  const g = Math.hypot(p.a, p.b);
  const [ux, uy, k] = [p.a / g, p.b / g, Math.sqrt(1 + g * g)];
  return rings.map((r) => r.map(([x, y]): Pt => [-x * uy + y * ux, -(x * ux + y * uy) * k]));
}
const STEEP = 45;

// --- how the faces meet -----------------------------------------------------------------

interface Side { a: Pt; b: Pt; i: number; j: number; face: number; za: number; zb: number; other: number; oa: number; ob: number }
type EdgeClass = 'outline' | 'open' | 'fold' | 'step';
/** Sides in line, between the same two faces. `da`, `db`: how far `face` stands above `other` at the ends. */
interface Edge { a: Pt; b: Pt; za: number; zb: number; face: number; other: number; what: EdgeClass; len: number; da: number; db: number; mean: number; most: number; crossed: boolean }

/** Every side of every face once, cut at the corners of the others, with the face across it. */
function sidesOf(faces: RoofFace[]): { rings: Side[][]; nodes: Pt[] } {
  const nodes: Pt[] = [];
  const grid = new Map<string, number[]>();
  const nodeOf = (p: ArrayLike<number>): number => {
    const [gx, gy] = [Math.floor(p[0] / 0.05), Math.floor(p[1] / 0.05)];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get(`${gx + i} ${gy + j}`) ?? []) if (dist(nodes[k], p) < 0.006) return k;
    nodes.push([p[0], p[1]]);
    grid.set(`${gx} ${gy}`, [...(grid.get(`${gx} ${gy}`) ?? []), nodes.length - 1]);
    return nodes.length - 1;
  };
  const raw = faces.flatMap((f, face) => ringsOf(f).map((r) => ({ face, pts: r.map((p) => ({ k: nodeOf(p), z: p[2] })) })));
  const rings = raw.map(({ face, pts }) => pts.flatMap((p, n): Side[] => {
    const q = pts[(n + 1) % pts.length];
    if (p.k === q.k) return [];
    const [a, b] = [nodes[p.k], nodes[q.k]];
    const len = dist(a, b);
    const on = [{ t: 0, k: p.k }, { t: len, k: q.k }];
    nodes.forEach((c, k) => {
      if (k === p.k || k === q.k) return;
      const t = ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) / len;
      if (t > 0.002 && t < len - 0.002 && toSegment(c, a, b) < 0.006) on.push({ t, k });
    });
    on.sort((x, y) => x.t - y.t);
    return on.slice(1).map((o, i): Side => ({ a: nodes[on[i].k], b: nodes[o.k], i: on[i].k, j: o.k, face, za: p.z + (on[i].t / len) * (q.z - p.z), zb: p.z + (o.t / len) * (q.z - p.z), other: -1, oa: 0, ob: 0 }));
  }));
  const map = new Map<string, Side>();
  for (const r of rings) for (const s of r) map.set(`${s.i} ${s.j}`, s);
  for (const r of rings) for (const s of r) {
    const o = map.get(`${s.j} ${s.i}`);
    if (o && o.face !== s.face) { s.other = o.face; s.oa = o.zb; s.ob = o.za; }
  }
  return { rings, nodes };
}

function edgesOf(rings: Side[][], outline: Pt[][]): Edge[] {
  return rings.flatMap((r) => {
    // Folds and steps in line are one edge: a step that closes at a corner is not two edges to the eye.
    const what = r.map((s) => (s.other >= 0 ? 'inner' : Math.max(toRings(s.a, outline), toRings(s.b, outline)) < 0.05 ? 'outline' : 'open'));
    const turn = (s: Side, o: Side) => Math.abs((s.b[0] - s.a[0]) * (o.b[1] - o.a[1]) - (s.b[1] - s.a[1]) * (o.b[0] - o.a[0])) / (dist(s.a, s.b) * dist(o.a, o.b));
    const same = (i: number, j: number) => r[i].other === r[j].other && what[i] === what[j] && turn(r[i], r[j]) < 0.03
      && (r[j].b[0] - r[j].a[0]) * (r[i].b[0] - r[i].a[0]) + (r[j].b[1] - r[j].a[1]) * (r[i].b[1] - r[i].a[1]) > 0;
    const n = r.length;
    let start = r.findIndex((_, i) => !same((i + n - 1) % n, i));
    if (start < 0) start = 0;
    const out: Edge[] = [];
    for (let k = 0; k < n;) {
      const first = (start + k) % n;
      let m = 1;
      while (k + m < n && same((start + k + m - 1) % n, (start + k + m) % n)) m++;
      const run = Array.from({ length: m }, (_, i) => r[(first + i) % n]);
      const last = run[m - 1];
      const len = run.reduce((s, e) => s + dist(e.a, e.b), 0);
      const gaps = run.flatMap((e) => (e.other < 0 ? [] : [e.za - e.oa, e.zb - e.ob]));
      const most = Math.max(0, ...gaps.map(Math.abs));
      const kind = what[first];
      out.push({
        a: run[0].a, b: last.b, za: run[0].za, zb: last.zb, face: last.face, other: last.other, what: kind !== 'inner' ? kind : most <= LIMITS.joined ? 'fold' : 'step', len,
        da: gaps[0] ?? 0, db: gaps[gaps.length - 1] ?? 0,
        mean: run.reduce((s, e) => s + (e.other < 0 ? 0 : ((Math.abs(e.za - e.oa) + Math.abs(e.zb - e.ob)) / 2) * dist(e.a, e.b)), 0) / len,
        most,
        crossed: gaps.length > 0 && Math.min(...gaps) < -LIMITS.step && Math.max(...gaps) > LIMITS.step,
      });
      k += m;
    }
    return out;
  });
}

interface Ridge { a: Pt; b: Pt; za: number; zb: number; len: number }

/** Level folds from which both faces fall away. */
function ridgesOf(edges: Edge[], planes: Plane[]): Ridge[] {
  return edges.filter((e) => e.what === 'fold' && e.face < e.other && e.len >= LIMITS.ridgeGap && Math.abs(e.za - e.zb) / e.len < 0.1).filter((e) => {
    const left: Pt = [-(e.b[1] - e.a[1]) / e.len, (e.b[0] - e.a[0]) / e.len];
    const [p, q] = [planes[e.face], planes[e.other]];
    return p.a * left[0] + p.b * left[1] < -0.05 && q.a * left[0] + q.b * left[1] > 0.05;
  });
}

/** How far aside two ridges that should be one are, or null when they are one, or are two. */
function asideOf(p: Ridge, q: Ridge): number | null {
  if ([p.a, p.b].some((s) => dist(s, q.a) < 0.02 || dist(s, q.b) < 0.02)) return null;
  const u: Pt = [(p.b[0] - p.a[0]) / p.len, (p.b[1] - p.a[1]) / p.len];
  const v: Pt = [(q.b[0] - q.a[0]) / q.len, (q.b[1] - q.a[1]) / q.len];
  if (Math.abs(u[0] * v[1] - u[1] * v[0]) > 0.17) return null;
  const ends = [q.a, q.b].map((c) => ({ t: (c[0] - p.a[0]) * u[0] + (c[1] - p.a[1]) * u[1], s: (c[0] - p.a[0]) * -u[1] + (c[1] - p.a[1]) * u[0] })).sort((x, y) => x.t - y.t);
  if (ends[0].t - p.len > LIMITS.ridgeGap || -ends[1].t > LIMITS.ridgeGap) return null;
  if (Math.abs((p.za + p.zb - q.za - q.zb) / 2) > LIMITS.step) return null;
  const aside = Math.abs(ends[0].t > p.len / 2 ? ends[0].s : ends[1].s);
  return aside >= LIMITS.ridgeOff && aside <= LIMITS.ridgeAside ? aside : null;
}

// --- one building ---------------------------------------------------------------------------

const fault = (type: FaultType, at: Pt, z: number, size: number, scale = 1): Fault =>
  ({ type, at, z, size, points: WEIGHTS[type] * Math.max(0.5, Math.min(2, scale)) });

/** Inner angle at each corner of a ring with the face on its left, corners in line left out. */
function corners(ring: Pt[]): { p: Pt; angle: number; arm: number }[] {
  let r = ring.filter((p, i) => dist(p, ring[(i + 1) % ring.length]) > 0.006);
  r = r.filter((p, i) => toSegment(p, r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]) > 0.01 || r.length < 4);
  return r.map((p, i) => {
    const [o, q] = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]];
    const [ax, ay, bx, by] = [p[0] - o[0], p[1] - o[1], q[0] - p[0], q[1] - p[1]];
    return { p, angle: 180 - Math.atan2(ax * by - ay * bx, ax * bx + ay * by) * DEG, arm: Math.min(Math.hypot(ax, ay), Math.hypot(bx, by)) };
  });
}

function shapeFaults(roof: Roof, outline: Pt[][], planes: Plane[], edges: Edge[]): Fault[] {
  const out: Fault[] = [];
  const footprint = paths(outline);
  const wide = opened(footprint, LIMITS.narrowFace);
  const wideStrip = opened(footprint, LIMITS.strip);
  const own = outline.flatMap(corners);
  roof.faces.forEach((f, i) => {
    const p = planes[i];
    const rings = ringsOf(f).map(flat);
    const top = Math.max(...f.ring.map((c) => c[2]));
    const mid = middle(f.ring);
    if (p.off > LIMITS.flatness) out.push(fault('not flat', mid, top, p.off, p.off / 0.15));
    const steep = p.slope > STEEP;
    const laid = steep ? laidFlat(ringsOf(f), p) : rings;
    const area = planArea(f);
    // A wing of the building itself that is this narrow is no fault of the roof.
    const free = areaOf(intersectD(paths(rings), wide, FillRule.NonZero, 4)) > 0.5 * area;
    if (free && !inflatePathsD(paths(laid), -LIMITS.narrowFace / 2, JoinType.Miter, EndType.Polygon, 12, 4).length) {
      out.push(fault('narrow face', mid, top, (2 * area) / rings.flatMap((r) => r.map((c, k) => dist(c, r[(k + 1) % r.length]))).reduce((s, v) => s + v, 0), Math.sqrt(area) / 2));
    } else if (!steep) {
      const tails = differenceD(intersectD(paths(rings), wideStrip, FillRule.NonZero, 4), opened(paths(rings), LIMITS.strip), FillRule.NonZero, 4);
      for (const t of tails) {
        const r = t.map(({ x, y }): Pt => [x, y]);
        const a = signedArea(r);
        const long = Math.max(...r.map((c) => dist(c, r[0])));
        if (a >= LIMITS.stripArea && long >= LIMITS.stripLength) out.push(fault('thin strip', middle(r), top, a / long, long / 4));
      }
    }
    rings.forEach((r, k) => {
      const unfolded = steep ? corners(laid[k]) : null;
      corners(r).forEach((c, n, all) => {
        // Both ways of looking at a steep face: laid flat its hips open up.
        const angle = unfolded?.length === all.length ? Math.max(c.angle, unfolded[n].angle) : c.angle;
        if (angle >= LIMITS.sharp || c.arm < 0.3) return;
        if (own.some((o) => dist(o.p, c.p) < 0.05 && o.angle < c.angle + 5)) return;
        out.push(fault('sharp angle', c.p, zOf(p, ...c.p), angle, c.arm / 2));
      });
    });
  });
  for (const e of edges) {
    if (e.other < 0 || e.face > e.other) continue;
    const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
    const top = Math.max(e.za, e.zb);
    const long = e.what === 'fold' ? Math.hypot(e.len, e.za - e.zb) : e.len;
    if (long < LIMITS.shortEdge && e.len > 0.01) out.push(fault('short edge', mid, top, long, e.what === 'step' ? e.most / 1.5 : 0.75));
    if (e.what === 'fold' && e.len >= LIMITS.shortEdge && between(planes[e.face], planes[e.other]) < LIMITS.coplanar) out.push(fault('coplanar', mid, top, between(planes[e.face], planes[e.other]), e.len / 5));
    if (e.what === 'step' && e.crossed) out.push(fault('crossed step', mid, top, e.most, e.most / 1.5));
    else if (e.what === 'step' && e.mean < LIMITS.step && e.len >= LIMITS.stepLength) out.push(fault('small step', mid, top, e.mean, e.len / 5));
  }
  const ridges = ridgesOf(edges, planes);
  ridges.forEach((r, i) => ridges.slice(i + 1).forEach((q) => {
    const aside = asideOf(r, q);
    if (aside !== null) out.push(fault('ridge missed', dist(r.b, q.a) < dist(r.a, q.b) ? r.b : r.a, r.za, aside));
  }));
  return out;
}

function coverFaults(roof: Roof, outline: Pt[][], half: number): Fault[] {
  const box = paths([[[-half, -half], [half, -half], [half, half], [-half, half]]]);
  const asked = intersectD(paths(outline), box, FillRule.NonZero, 4);
  const each = roof.faces.map((f) => paths(ringsOf(f).map(flat)));
  const all = unionD(each.flat(), FillRule.Positive, 4);
  const out: Fault[] = [];
  const biggest = (ps: PathsD): Pt => middle([...ps].sort((a, b) => areaOf([b]) - areaOf([a]))[0].map(({ x, y }) => [x, y]));
  const [missing, beyond] = [opened(differenceD(asked, all, FillRule.NonZero, 4), LIMITS.gapWidth), opened(differenceD(all, asked, FillRule.NonZero, 4), LIMITS.gapWidth)];
  // Courtyards that the roof says it leaves open are no gap.
  const lack = areaOf(missing) - roof.open - (roof.open ? 1 : 0);
  if (lack > LIMITS.gap) out.push(fault('gap', biggest(missing), roof.base, lack, Math.sqrt(lack) / 2));
  const twice = roof.faces.reduce((s, f) => s + planArea(f), 0) - areaOf(all) + areaOf(beyond);
  if (twice > LIMITS.gap) out.push(fault('overlap', beyond.length ? biggest(beyond) : middle(roof.faces[0].ring), roof.base, twice, Math.sqrt(twice) / 2));
  return out;
}

/** Triangle sides without their opposite: holes and cracks in the closed solid. */
function crackFault(roof: Roof, mesh: (roofs: Roof[], datum: number, down?: number, underside?: boolean) => RoofMesh): Fault[] {
  const { roof: top, walls } = mesh([roof], 0, 1, true);
  const pts = [...top, ...walls];
  if (pts.some((v) => !Number.isFinite(v))) return [fault('crack', middle(roof.faces[0].ring), roof.base, pts.length, 2)];
  const sides = new Map<string, number>();
  const key = (i: number) => `${Math.round(pts[3 * i] * 1000)},${Math.round(pts[3 * i + 1] * 1000)},${Math.round(pts[3 * i + 2] * 1000)}`;
  for (let t = 0; t < pts.length / 9; t++) for (let e = 0; e < 3; e++) {
    const [a, b] = [key(3 * t + e), key(3 * t + ((e + 1) % 3))];
    if (a !== b) sides.set(`${a} ${b}`, (sides.get(`${a} ${b}`) ?? 0) + 1);
  }
  let [open, longest] = [0, 0];
  let where: Pt = [0, 0];
  for (const [k, n] of sides) {
    const [a, b] = k.split(' ');
    const m = n - (sides.get(`${b} ${a}`) ?? 0);
    if (m <= 0) continue;
    const [p, q] = [a.split(',').map(Number), b.split(',').map(Number)];
    const len = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / 1000;
    open += m;
    if (len > longest) { longest = len; where = [p[0] / 1000, -p[2] / 1000]; }
  }
  // Under 5 cm it is rounding, not a hole.
  return open && longest > 0.05 ? [fault('crack', where, roof.base, open, open / 6)] : [];
}

/** Cells of the heights under one roof. */
interface Cells { w: number; h: number; c0: number; r0: number; cell: number; face: Int32Array; inner: Uint8Array; model: Float32Array; seen: Float32Array }

function cellsOf(roof: Roof, planes: Plane[], outline: Pt[][], field: Heights): Cells | null {
  const cell = (2 * field.half) / field.n;
  const all = roof.faces.flatMap((f) => f.ring);
  const lim = (v: number) => Math.max(0, Math.min(field.n - 1, Math.floor(v)));
  const [x0, x1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const [c0, c1, r0, r1] = [lim((x0 + field.half) / cell), lim((x1 + field.half) / cell), lim((field.half - y1) / cell), lim((field.half - y0) / cell)];
  const [w, h] = [c1 - c0 + 1, r1 - r0 + 1];
  if (!(w > 0 && h > 0)) return null;
  const q: Cells = { w, h, c0, r0, cell, face: new Int32Array(w * h).fill(-1), inner: new Uint8Array(w * h), model: new Float32Array(w * h), seen: new Float32Array(w * h) };
  roof.faces.forEach((f, k) => {
    const rings = ringsOf(f);
    const [lo, hi] = [Math.min(...f.ring.map((p) => p[2])), Math.max(...f.ring.map((p) => p[2]))];
    for (let r = 0; r < h; r++) {
      const y = field.half - (r0 + r + 0.5) * cell;
      const cuts: number[] = [];
      for (const g of rings) g.forEach((a, i) => { const b = g[(i + 1) % g.length]; if (a[1] > y !== b[1] > y) cuts.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) for (let c = Math.max(0, Math.ceil((cuts[i] + field.half) / cell - 0.5) - c0); c < w; c++) {
        const x = (c0 + c + 0.5) * cell - field.half;
        if (x >= cuts[i + 1]) break;
        const at = r * w + c;
        q.face[at] = k;
        q.model[at] = Math.max(lo, Math.min(hi, zOf(planes[k], x, y)));
        q.seen[at] = field.z[(r0 + r) * field.n + c0 + c];
        q.inner[at] = toRings([x, y], outline) > LIMITS.border ? 1 : 0;
      }
    }
  });
  return q;
}

const placeOf = (q: Cells, field: Heights, i: number): Pt => [(q.c0 + (i % q.w) + 0.5) * q.cell - field.half, field.half - (q.r0 + Math.floor(i / q.w) + 0.5) * q.cell];

/** Groups of touching inner cells that pass a test. */
function clusters(q: Cells, test: (i: number) => boolean): number[][] {
  const done = new Uint8Array(q.face.length);
  const out: number[][] = [];
  for (let i = 0; i < done.length; i++) {
    if (done[i] || !q.inner[i] || !test(i)) continue;
    const list = [i];
    done[i] = 1;
    for (let k = 0; k < list.length; k++) {
      const [c, r] = [list[k] % q.w, Math.floor(list[k] / q.w)];
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (c + dc < 0 || c + dc >= q.w || r + dr < 0 || r + dr >= q.h) continue;
        const j = (r + dr) * q.w + c + dc;
        if (!done[j] && q.inner[j] && test(j)) { done[j] = 1; list.push(j); }
      }
    }
    out.push(list);
  }
  return out;
}

const accuracy = (errors: number[]): Accuracy => {
  const e = errors.map(Math.abs).sort((a, b) => a - b);
  const pick = (k: number) => Math.round((e[Math.min(e.length - 1, Math.floor(k * e.length))] ?? 0) * 100) / 100;
  return { cells: e.length, median: pick(0.5), p90: pick(0.9), within: e.length ? e.filter((v) => v <= 0.5).length / e.length : 0 };
};

function heightFaults(roof: Roof, planes: Plane[], q: Cells, field: Heights, outline: Pt[][]): { faults: Fault[]; raw: number[]; clean: number[] } {
  const faults: Fault[] = [];
  const room = q.cell * q.cell;
  const list = (test: (i: number) => boolean, least: number) => clusters(q, test).filter((l) => {
    if (l.length * room < least) return false;
    const own = new Set(l);
    return l.filter((i) => i % q.w > 0 && i % q.w < q.w - 1 && [-1, 0, 1].every((r) => [-1, 0, 1].every((c) => own.has(i + r * q.w + c)))).length >= LIMITS.solid;
  });
  if (roof.method !== 'bloc') {
    for (const [type, l] of [
      ...list((i) => q.model[i] - q.seen[i] > LIMITS.bulge, LIMITS.bulgeArea).map((l) => ['bulge', l] as const),
      ...list((i) => q.seen[i] - q.model[i] > LIMITS.missed, LIMITS.missedArea).map((l) => ['missed volume', l] as const),
    ]) faults.push(fault(type, middle(l.map((i) => placeOf(q, field, i))), q.model[l[0]], l.length * room, Math.sqrt(l.length * room) / 4));
    const reach = Math.ceil(LIMITS.aroundFar / q.cell);
    const found: { type: 'peak' | 'pit'; p: P3; by: number }[] = [];
    const ends = roof.faces.flatMap((f, k) => {
      if (planes[k].slope < LIMITS.spikeSlope) return [];
      const zs = f.ring.map((p) => p[2]);
      const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
      return f.ring.filter((p) => p[2] > hi - 0.05 || p[2] < lo + 0.05).map((p) => ({ p, top: p[2] > hi - 0.05 }));
    });
    for (const { p, top } of ends) {
      let [high, far, low] = [-Infinity, -Infinity, Infinity];
      const [c, r] = [Math.floor((p[0] + field.half) / q.cell), Math.floor((field.half - p[1]) / q.cell)];
      if (c < reach || r < reach || c >= field.n - reach || r >= field.n - reach) continue;
      for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) {
        const d = Math.hypot(i, j) * q.cell;
        if (d > LIMITS.aroundFar) continue;
        const z = field.z[(r + j) * field.n + c + i];
        far = Math.max(far, z);
        if (d > LIMITS.around) continue;
        high = Math.max(high, z);
        low = Math.min(low, z);
      }
      if (top && p[2] - high > LIMITS.peak && p[2] - far > LIMITS.peakFar) found.push({ type: 'peak', p, by: p[2] - high });
      if (!top && low - p[2] > LIMITS.pit && toRings(p, outline) > LIMITS.around) found.push({ type: 'pit', p, by: low - p[2] });
    }
    const kept: typeof found = [];
    for (const f of found.sort((a, b) => b.by - a.by)) {
      if (kept.some((o) => o.type === f.type && dist(o.p, f.p) < LIMITS.sameSpot)) continue;
      kept.push(f);
      faults.push(fault(f.type, [f.p[0], f.p[1]], f.p[2], f.by, f.type === 'peak' ? f.by : f.by / 1.5));
    }
  }
  const detail = new Set(clusters(q, (i) => q.seen[i] - q.model[i] > LIMITS.detail).filter((l) => l.length * room <= LIMITS.detailArea).flat());
  const raw: number[] = [];
  const clean: number[] = [];
  for (let i = 0; i < q.inner.length; i++) {
    if (!q.inner[i]) continue;
    raw.push(q.seen[i] - q.model[i]);
    if (!detail.has(i)) clean.push(q.seen[i] - q.model[i]);
  }
  return { faults, raw, clean };
}

// --- neighbours -------------------------------------------------------------------------------

/** Roofs that share a wall: steps of a few decimetres that nobody measured, and ridges that just miss each other. */
function rowFaults(roofs: Roof[], sides: Side[][], ridges: Ridge[][], cells: (Cells | null)[], field: Heights | null): { faults: Fault[][]; trueSteps: number } {
  const faults: Fault[][] = roofs.map(() => []);
  let trueSteps = 0;
  const bin = 5;
  const grid = new Map<string, number[]>();
  const all = sides.flatMap((l, roof) => (roofs[roof].method === 'bloc' ? [] : l.filter((s) => s.other < 0 && dist(s.a, s.b) > 0.3).map((s) => ({ ...s, roof }))));
  all.forEach((s, k) => {
    for (let x = Math.floor((Math.min(s.a[0], s.b[0]) - 0.4) / bin); x <= Math.floor((Math.max(s.a[0], s.b[0]) + 0.4) / bin); x++) {
      for (let y = Math.floor((Math.min(s.a[1], s.b[1]) - 0.4) / bin); y <= Math.floor((Math.max(s.a[1], s.b[1]) + 0.4) / bin); y++) grid.set(`${x} ${y}`, [...(grid.get(`${x} ${y}`) ?? []), k]);
    }
  });
  /** Measured less drawn, a metre inside the wall. */
  const rest = (roof: number, p: Pt, into: Pt): number | null => {
    const q = cells[roof];
    if (!q || !field) return null;
    const list: number[] = [];
    for (const d of [0.9, 1.4]) {
      const c = Math.floor((p[0] + into[0] * d + field.half) / q.cell) - q.c0;
      const r = Math.floor((field.half - p[1] - into[1] * d) / q.cell) - q.r0;
      if (c < 0 || r < 0 || c >= q.w || r >= q.h || q.face[r * q.w + c] < 0) continue;
      list.push(q.seen[r * q.w + c] - q.model[r * q.w + c]);
    }
    return list.length ? list.reduce((s, v) => s + v, 0) / list.length : null;
  };
  const step = 0.5;
  const pairs = new Map<string, { at: Pt; z: number; drawn: number; real: number | null; alike: boolean }[]>();
  all.forEach((s, k) => {
    const len = dist(s.a, s.b);
    const u: Pt = [(s.b[0] - s.a[0]) / len, (s.b[1] - s.a[1]) / len];
    const near = new Set<number>();
    for (let x = Math.floor(Math.min(s.a[0], s.b[0]) / bin); x <= Math.floor(Math.max(s.a[0], s.b[0]) / bin); x++) {
      for (let y = Math.floor(Math.min(s.a[1], s.b[1]) / bin); y <= Math.floor(Math.max(s.a[1], s.b[1]) / bin); y++) for (const o of grid.get(`${x} ${y}`) ?? []) if (o > k && all[o].roof !== s.roof) near.add(o);
    }
    for (const n of near) {
      const o = all[n];
      const ol = dist(o.a, o.b);
      const v: Pt = [(o.b[0] - o.a[0]) / ol, (o.b[1] - o.a[1]) / ol];
      if (u[0] * v[0] + u[1] * v[1] > -0.99) continue;
      const [t0, t1] = [o.b, o.a].map((c) => (c[0] - s.a[0]) * u[0] + (c[1] - s.a[1]) * u[1]);
      const list = pairs.get(`${s.roof} ${o.roof}`) ?? [];
      for (let t = Math.max(0, t0) + step / 2; t < Math.min(len, t1); t += step) {
        const p: Pt = [s.a[0] + u[0] * t, s.a[1] + u[1] * t];
        if (toSegment(p, o.a, o.b) > 0.35) continue;
        const [zs, zo] = [s.za + (t / len) * (s.zb - s.za), o.zb + ((t - t0) / (t1 - t0)) * (o.za - o.zb)];
        const [rs, ro] = [rest(s.roof, p, [-u[1], u[0]]), rest(o.roof, p, [u[1], -u[0]])];
        const alike = Math.abs((s.zb - s.za) / len + (o.zb - o.za) / ol) < 0.1;
        list.push({ at: p, z: Math.max(zs, zo), drawn: zs - zo, real: rs === null || ro === null ? null : zs + rs - zo - ro, alike });
      }
      pairs.set(`${s.roof} ${o.roof}`, list);
    }
  });
  for (const [key, list] of pairs) {
    const off = list.filter((p) => p.alike && Math.abs(p.drawn) >= LIMITS.rowLow && Math.abs(p.drawn) <= LIMITS.rowHigh);
    if (off.length * step < LIMITS.rowLength) continue;
    const real = off.flatMap((p) => (p.real === null ? [] : [p.drawn - p.real])).sort((a, b) => a - b);
    const drawn = off.map((p) => p.drawn).sort((a, b) => a - b)[off.length >> 1];
    if (real.length && Math.abs(real[real.length >> 1]) <= LIMITS.rowProof) { trueSteps++; continue; }
    const m = off[off.length >> 1];
    faults[Number(key.split(' ')[0])].push(fault('row step', m.at, m.z, Math.abs(drawn), (off.length * step) / 6));
  }
  for (const key of pairs.keys()) {
    const [i, j] = key.split(' ').map(Number);
    for (const r of ridges[i]) for (const q of ridges[j]) {
      const aside = asideOf(r, q);
      if (aside !== null && aside >= LIMITS.rowLow) faults[i].push(fault('row ridge', Math.min(dist(r.b, q.a), dist(r.b, q.b)) < Math.min(dist(r.a, q.a), dist(r.a, q.b)) ? r.b : r.a, r.za, aside));
    }
  }
  return { faults, trueSteps };
}

// --- a district ---------------------------------------------------------------------------------

export interface Checked { roofs: Roof[]; footprints: Footprint[]; heights: Heights | null; mesh?: (roofs: Roof[], datum: number, down?: number, underside?: boolean) => RoofMesh }

export function checkRoofs({ roofs, footprints, heights, mesh }: Checked): DistrictReport {
  const sides: Side[][] = [];
  const ridges: Ridge[][] = [];
  const cells: (Cells | null)[] = [];
  const [rawAll, cleanAll]: number[][] = [[], []];
  const buildings = roofs.map((roof, index): BuildingReport => {
    const b = footprints[index];
    const outline = [b.ring, ...b.holes];
    const planes = roof.faces.map(planeOf);
    const { rings } = sidesOf(roof.faces);
    const edges = edgesOf(rings, outline);
    sides.push(rings.flat());
    ridges.push(ridgesOf(edges, planes));
    const area = roof.faces.reduce((s, f) => s + planArea(f), 0);
    const faults = roof.faces.length ? [...shapeFaults(roof, outline, planes, edges), ...coverFaults(roof, outline, heights?.half ?? 1e4), ...(mesh ? crackFault(roof, mesh) : [])] : [];
    const q = heights && roof.faces.length ? cellsOf(roof, planes, outline, heights) : null;
    cells.push(q);
    let [raw, clean]: (Accuracy | null)[] = [null, null];
    if (q && heights) {
      const e = heightFaults(roof, planes, q, heights, outline);
      faults.push(...e.faults);
      if (e.raw.length) [raw, clean] = [accuracy(e.raw), accuracy(e.clean)];
      if (roof.method !== 'bloc') { for (const v of e.raw) rawAll.push(v); for (const v of e.clean) cleanAll.push(v); }
    }
    return { id: roof.id ?? b.id ?? String(index), index, method: roof.method, at: middle(b.ring), area, faces: roof.faces.length, faults, points: 0, raw, clean };
  });
  const row = rowFaults(roofs, sides, ridges, cells, heights);
  row.faults.forEach((l, i) => buildings[i].faults.push(...l));
  for (const b of buildings) b.points = b.faults.reduce((s, f) => s + f.points, 0);
  const none = () => Object.fromEntries(FAULT_TYPES.map((t) => [t, 0])) as Record<FaultType, number>;
  const [counts, touched] = [none(), none()];
  for (const b of buildings) {
    for (const f of b.faults) counts[f.type]++;
    for (const t of new Set(b.faults.map((f) => f.type))) touched[t]++;
  }
  const n = Math.max(1, buildings.length);
  const area = buildings.reduce((s, b) => s + b.area, 0) || 1;
  const points = buildings.reduce((s, b) => s + b.points, 0);
  const share = (test: (b: BuildingReport) => boolean) => buildings.filter(test).length / n;
  return {
    buildings, counts, touched, points, pointsPer1000m2: (points / area) * 1000,
    spotless: share((b) => !b.faults.length), marred: share((b) => b.faults.some((f) => f.points >= 3)),
    blocks: share((b) => b.method === 'bloc'), flats: share((b) => b.method === 'plat'),
    blockArea: buildings.filter((b) => b.method === 'bloc').reduce((s, b) => s + b.area, 0) / area,
    raw: accuracy(rawAll), clean: accuracy(cleanAll), trueRowSteps: row.trueSteps,
  };
}

const pc = (v: number): string => `${(v * 100).toFixed(1)} %`;

export function describe(name: string, d: DistrictReport, worst = 15): string {
  const acc = (a: Accuracy) => `median ${a.median.toFixed(2)} m, p90 ${a.p90.toFixed(2)} m, ${pc(a.within)} within 0.5 m`;
  return [
    `\n== ${name}: ${d.buildings.length} buildings, ${Math.round(d.points)} points, ${d.pointsPer1000m2.toFixed(1)} per 1000 m²`,
    `without any fault ${pc(d.spotless)} ; with one seen without zooming in ${pc(d.marred)} ; left as blocks ${pc(d.blocks)} (${pc(d.blockArea)} of the area) ; flat at a measured height ${pc(d.flats)}`,
    `errors, blocks left out: ${acc(d.raw)} ; without chimneys and dormers: ${acc(d.clean)}`,
    `steps of 0.1 to 0.5 m between neighbours that the heights confirm (no fault): ${d.trueRowSteps}`,
    ...FAULT_TYPES.map((t) => `  ${t.padEnd(14)} ${String(d.counts[t]).padStart(5)}  on ${String(d.touched[t]).padStart(4)} buildings`),
    `worst ${worst}:`,
    ...[...d.buildings].sort((a, b) => b.points - a.points).slice(0, worst).map((b) => {
      const by = new Map<string, Fault[]>();
      for (const f of b.faults) by.set(f.type, [...(by.get(f.type) ?? []), f]);
      const text = [...by].sort((x, y) => y[1].reduce((s, f) => s + f.points, 0) - x[1].reduce((s, f) => s + f.points, 0)).map(([t, l]) => {
        const f = [...l].sort((x, y) => y.points - x.points)[0];
        return `${t} ×${l.length} (${f.size.toFixed(2)} at ${f.at.map((v) => v.toFixed(1)).join(',')})`;
      });
      return `  ${b.points.toFixed(0).padStart(4)}  ${b.id}  at ${b.at.map((v) => v.toFixed(0)).join(',')}  ${Math.round(b.area)} m²  ${b.faces} faces  ${text.join(' ; ')}`;
    }),
  ].join('\n');
}

// --- command line -----------------------------------------------------------------------------------

const floats = (file: string): Float32Array => { const b = readFileSync(file); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };

export function loadPlace(folder: string, name: string): { footprints: Footprint[]; heights: Heights; ground: Ground } {
  const { lon, lat, fc } = JSON.parse(readFileSync(`${folder}/${name}.json`, 'utf8'));
  const frame = makeFrame(lon, lat);
  const [z, g] = [floats(`${folder}/${name}-mns.bil`), floats(`${folder}/${name}-mnt.bil`)];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const footprints = fc.features.flatMap((x: any) => polygons(x.geometry, frame).map(({ ring, holes }): Footprint => ({
    id: x.properties.cleabs, ring, holes, height: x.properties.hauteur, groundZ: x.properties.altitude_minimale_sol ?? NaN, roofCode: x.properties.materiaux_de_la_toiture,
  })));
  return { footprints, heights: { z, n: Math.sqrt(z.length), half: 200 }, ground: { z: g, n: Math.sqrt(g.length), half: 200, source: '' } };
}

async function main(args: string[]): Promise<void> {
  const option = (name: string): string | undefined => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
  const [module, json, worst] = [option('lod2'), option('json'), Number(option('worst') ?? 15)];
  const [folder, ...places] = args;
  if (!folder || !places.length) { console.log('node roof-faults.mjs <folder> <place>... [--lod2 <module>] [--json <file>] [--worst 15]'); return; }
  const lod2: typeof import('../src/volume/lod2') = module ? await import(/* @vite-ignore */ pathToFileURL(module).href) : await import('../src/volume/lod2');
  const out: Record<string, unknown> = {};
  for (const name of places) {
    const { footprints, heights, ground } = loadPlace(folder, name);
    const t = performance.now();
    const roofs = footprints.map((b) => lod2.reconstruct(b, heights, ground));
    const made = performance.now() - t;
    const report = checkRoofs({ roofs, footprints, heights, mesh: lod2.roofMesh });
    console.log(describe(name, report, worst));
    console.log(`(roofs made in ${Math.round(made)} ms, checked in ${Math.round(performance.now() - t - made)} ms ; ground at the centre ${groundAt(ground, [0, 0]).toFixed(1)} m)`);
    out[name] = { ...report, roofs };
  }
  if (json) writeFileSync(json, JSON.stringify(out));
}

if (/roof-faults\.mjs$/.test(process.argv[1] ?? '')) await main(process.argv.slice(2));
