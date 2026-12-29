/** What the flow says of one parcel: ground above it, where water comes in and goes out, low points, main ways. Pure. */

import type { Poly } from '../../context/geo';
import { paint, type Grid } from '../../context/themes/environnement/shared';
import type { Paths } from '../../particles/field';
import type { Pt } from '../../volume/frame';
import { groundAt, type Ground } from '../../volume/site3d';
import { blur, flowOf, hollows, random, reaches, reaching, type Flow } from './flow';

/** Half side of the ground looked at, and metres between two altitudes. */
export const REACH = 400;
export const CELL = 2;
export const SIDE = (2 * REACH) / CELL + 1;
/** A hollow shallower than this may only be an error of the survey (m), a smaller one a wrong point (m²). */
export const LEAST_DEPTH = 0.2;
export const LEAST_HOLLOW = 40;
/** A deeper hollow keeps its water: a way must not climb out of it. Under this, the errors of the survey make as many steps. */
export const KEEPS = 0.5;
/** Square metres of ground above a way before it is drawn; then the two steps of its width. */
export const WAYS = [150, 500, 2000];
/** Drawings of lots made to see what the errors of the survey change. */
export const TRIES = 24;
/** Errors are alike over about this length (m): a flight line or a filtered area, not each point alone. */
const ALIKE = 10;
/** The altitudes looked at, with what the project digs and fills added: the survey stays the same everywhere else. */
export function withEarth(g: Pick<Ground, 'z' | 'n' | 'half'>, natural: Ground, finished: Ground): Float32Array {
  const p = finished.patches!.at(-1)!;
  const z = g.z.slice();
  const step = (2 * g.half) / (g.n - 1);
  const [c0, c1] = [p.x0, p.x0 + p.nx * p.step].map((x) => Math.min(g.n - 1, Math.max(0, Math.round((x + g.half) / step))));
  const [r0, r1] = [p.y1, p.y1 - p.ny * p.step].map((y) => Math.min(g.n - 1, Math.max(0, Math.round((g.half - y) / step))));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const at: Pt = [c * step - g.half, g.half - r * step];
    z[r * g.n + c] += groundAt(finished, at) - groundAt(natural, at);
  }
  return z;
}

/** Deviation (m) given to the altitudes by source. LiDAR HD: 10 cm announced by IGN. RGE ALTI: varies with its origin, 20 cm taken. */
export const errorOf = (source: string): number => (source === 'LiDAR HD' ? 0.1 : 0.2);
/** Metres: a way found again this near is the same way. */
const NEAR = 4;
/** Share of the lots in which a way must be found again to be drawn as steady. */
export const STEADY = 0.8;

export interface Job {
  z: Float32Array;
  n: number;
  half: number;
  source: string;
  walls: Poly[];
  rivers: Poly[];
  parcel: Poly[];
  streets: { line: Pt[]; name: string }[];
}

export interface Crossing { at: Pt; /** Square metres of ground above. */ area: number; /** Street beside, if it has a name. */ street: string | null; more: boolean }
export interface Way { pts: Pt[]; area: number; /** Share of the lots with a way here; NaN until they are drawn. */ sure: number }
export interface Low { at: Pt; depth: number; area: number; cells: number[] }

export interface Answer {
  n: number;
  half: number;
  to: Int32Array;
  count: Float32Array;
  wall: Uint8Array;
  shut: Uint8Array;
  /** The ground above goes on past the edge. */
  open: Uint8Array;
  /** 1 = its water comes to the parcel by this calculation; 2 = after a hollow has filled and spilled. */
  above: Uint8Array;
  /** Ground outside the parcel whose water comes to it, m². */
  catchment: { area: number; behind: number; more: boolean; /** Tenth and ninetieth of the lots; null until drawn. */ range: [number, number] | null };
  /** Of the parcel: free ground, and what of it is shut in by buildings. */
  own: { area: number; free: number; shut: number };
  arrivals: Crossing[];
  exits: Crossing[];
  /** Hollows of the ground itself, deepest first. */
  lows: Low[];
  /** Where the water of at least 150 m² ends against buildings: porch, grating, wall… not known. */
  stops: { i: number; at: Pt; area: number }[];
  ways: Way[];
}

export const grid = (n: number, half: number): Grid => ({ x0: -half, y0: half, cell: (2 * half) / (n - 1), w: n, h: n, z: new Float32Array(n * n) });
const mask = (n: number, half: number, polys: Poly[]): Uint8Array => { const g = grid(n, half); paint(g, polys, 1); return Uint8Array.from(g.z); };
export const placeOf = (i: number, n: number, half: number): Pt => { const s = (2 * half) / (n - 1); return [(i % n) * s - half, half - Math.floor(i / n) * s]; };
export const cellAt = (p: Pt, n: number, half: number): number => {
  const s = (2 * half) / (n - 1);
  const [c, r] = [Math.round((p[0] + half) / s), Math.round((half - p[1]) / s)];
  return c < 0 || r < 0 || c >= n || r >= n ? -1 : r * n + c;
};

function toLine(p: Pt, line: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]));
  }
  return best;
}
export function streetBy(p: Pt, streets: Job['streets'], within = 20): string | null {
  let [best, name]: [number, string | null] = [within, null];
  for (const s of streets) { const d = toLine(p, s.line); if (d < best) [best, name] = [d, s.name]; }
  return name;
}

/** A way as a line without the steps of the grid; never through a wall. */
function smooth(cells: number[], j: Pick<Job, 'n' | 'half'>, wall: Uint8Array): Pt[] {
  const raw = cells.map((i) => placeOf(i, j.n, j.half));
  const out = raw.map((p, i): Pt => {
    // Shorter at both ends, so that the ways still meet.
    const k = Math.min(i, raw.length - 1 - i, 3);
    if (!k) return p;
    const own = raw.slice(i - k, i + k + 1);
    const q: Pt = [own.reduce((s, a) => s + a[0], 0) / own.length, own.reduce((s, a) => s + a[1], 0) / own.length];
    const at = cellAt(q, j.n, j.half);
    return at >= 0 && !wall[at] ? q : p;
  });
  return out;
}

/** The crossings of the limit, joined when they are less than 8 m apart, the largest first. */
function gather(all: { i: number; area: number }[], job: Job, f: Flow, a: number): Crossing[] {
  const out: (Crossing & { most: number })[] = [];
  for (const { i, area } of all.sort((x, y) => y.area - x.area)) {
    const at = placeOf(i, job.n, job.half);
    const near = out.find((c) => Math.hypot(c.at[0] - at[0], c.at[1] - at[1]) < 8);
    if (near) { near.area += area * a; near.more ||= !!f.open[i]; } else out.push({ at, area: area * a, street: null, more: !!f.open[i], most: area });
  }
  return out.filter((c) => c.area >= 20).sort((x, y) => y.area - x.area).slice(0, 4).map(({ most: _, ...c }) => ({ ...c, street: streetBy(c.at, job.streets) }));
}

export interface Prepared { job: Job; wall: Uint8Array; /** Rivers, and the bottoms that keep their water: everything ends there. */ river: Uint8Array; inside: Uint8Array; /** The bottoms only. */ bottoms: number[] }
/**
 * The IGN ground keeps narrow holes: stairs and ramps of car parks, works, a few false points (on place du Commerce in
 * Nantes, single points 8 m under the square). One would swallow a whole street. Only points that lie in a hollow and
 * more than 50 cm under most of what is within 4 m are brought up to it: a slope or a sunken lane that drains stays.
 */
export function withoutHoles(z: Float32Array, n: number, cell: number): Float32Array {
  const out = Float32Array.from(z);
  const none = new Uint8Array(n * n);
  const near = new Float32Array(25);
  for (let turn = 0; turn < 3; turn++) {
    const { filled } = flowOf({ z: out, n, cell, wall: none });
    const from = Float32Array.from(out);
    let some = false;
    for (let i = 0; i < out.length; i++) {
      if (filled[i] - from[i] <= KEEPS) continue;
      const [c, r] = [i % n, (i / n) | 0];
      let k = 0;
      for (let y = Math.max(0, r - 2); y <= Math.min(n - 1, r + 2); y++) for (let x = Math.max(0, c - 2); x <= Math.min(n - 1, c + 2); x++) near[k++] = from[y * n + x];
      const middle = near.subarray(0, k).sort()[k >> 1];
      if (from[i] < middle - KEEPS) { out[i] = middle; some = true; }
    }
    if (!some) break;
  }
  return out;
}

export function prepare(given: Job): Prepared {
  const { n, half } = given;
  const z = withoutHoles(given.z, n, (2 * half) / (n - 1));
  const job = { ...given, z };
  const wall = mask(n, half, job.walls);
  const river = mask(n, half, job.rivers);
  const bottoms: number[] = [];
  // Emptying a large hollow can leave smaller ones inside.
  for (let turn = 0; turn < 4; turn++) {
    const more = hollows({ z, n }, flowOf({ z, n, cell: (2 * half) / (n - 1), wall, river }), KEEPS, 1);
    if (!more.length) break;
    for (const h of more) { river[h.at] = 1; bottoms.push(h.at); }
  }
  return { job, wall, river, inside: mask(n, half, job.parcel), bottoms };
}
/** Hollows that would be there without any building. */
function natural({ job: { z, n, half }, wall }: Prepared): Low[] {
  const a = ((2 * half) / (n - 1)) ** 2;
  const bare = flowOf({ z, n, cell: Math.sqrt(a), wall: new Uint8Array(n * n) });
  return hollows({ z, n }, bare, LEAST_DEPTH, LEAST_HOLLOW / a).flatMap((h) => {
    const cells = h.cells.filter((i) => !wall[i]);
    if (cells.length * a < LEAST_HOLLOW) return [];
    const at = cells.reduce((b, i) => (z[i] < z[b] ? i : b));
    const depth = bare.filled[at] - z[at];
    return depth >= LEAST_DEPTH ? [{ at: placeOf(at, n, half), depth, area: cells.length * a, cells }] : [];
  }).sort((x, y) => y.depth - x.depth);
}

const areaAbove = (above: Uint8Array, p: Prepared, a: number): number => above.reduce((s, v, i) => s + (v && !p.inside[i] ? a : 0), 0);

export function answer(p: Prepared): Answer {
  const { job, wall, river, inside } = p;
  const { z, n, half } = job;
  const cell = (2 * half) / (n - 1);
  const a = cell * cell;
  const f = flowOf({ z, n, cell, wall, river });
  const deep = hollows({ z, n }, f, LEAST_DEPTH, LEAST_HOLLOW / a);
  const held = new Uint8Array(n * n);
  for (const h of deep) for (const i of h.cells) held[i] = 1;
  const above = reaching(f, inside);
  const direct = reaching(f, inside, held);
  let [behind, more] = [0, false];
  for (const i of f.order) if (above[i] && !inside[i]) { if (!direct[i]) { above[i] = 2; behind += a; } more ||= isEdge(i, n); }
  const [ins, outs]: { i: number; area: number }[][] = [[], []];
  let [area, free, shut] = [0, 0, 0];
  for (let i = 0; i < inside.length; i++) if (inside[i]) { area += a; if (!wall[i]) free += a; if (f.shut[i]) shut += a; }
  // What fell on the parcel, went out and comes back is not water that arrives.
  const others = new Float32Array(n * n);
  for (let o = f.order.length - 1; o >= 0; o--) { const i = f.order[o]; others[i] += +!inside[i]; if (f.to[i] >= 0) others[f.to[i]] += others[i]; }
  for (const i of f.order) {
    const j = f.to[i];
    if (j < 0 || inside[i] === inside[j]) continue;
    if (inside[j]) ins.push({ i, area: others[i] }); else outs.push({ i, area: f.count[i] });
  }
  const lows = natural(p);
  const low = new Set(lows.flatMap((l) => l.cells));
  return {
    n, half, to: f.to, count: f.count.map((c) => c * a), wall, shut: f.shut, open: f.open, above,
    catchment: { area: areaAbove(above, p, a), behind, more, range: null },
    own: { area, free, shut },
    arrivals: gather(ins, job, f, a), exits: gather(outs, job, f, a),
    lows,
    stops: p.bottoms.filter((i) => !low.has(i) && !f.shut[i] && f.count[i] * a >= WAYS[0]).map((i) => ({ i, at: placeOf(i, n, half), area: f.count[i] * a })),
    ways: reaches(f, WAYS[0] / a).map((r) => ({ pts: smooth(r.cells, job, wall), area: r.count * a, sure: NaN })),
  };
}
const isEdge = (i: number, n: number): boolean => i % n === 0 || i % n === n - 1 || i < n || i >= n * (n - 1);

/**
 * The same calculation on altitudes moved by their own error, `TRIES` times: what stays is believable.
 * Returns the share of the lots in which each way is found again within `NEAR`, and the spread of the ground above the parcel.
 */
export function doubt(p: Prepared, ways: Way[], tries = TRIES, seed = 1): { sure: number[]; range: [number, number] } {
  const { job, wall, river, inside } = p;
  const { z, n, half } = job;
  const cell = (2 * half) / (n - 1);
  const a = cell * cell;
  const rnd = random(seed);
  const hits = new Float32Array(ways.length);
  const areas: number[] = [];
  const reach = Math.round(NEAR / cell);
  for (let t = 0; t < tries; t++) {
    const noise = blur(n, cell, errorOf(job.source), ALIKE, rnd);
    const f = flowOf({ z: Float32Array.from(z, (v, i) => v + noise[i]), n, cell, wall, river });
    areas.push(areaAbove(reaching(f, inside), p, a));
    ways.forEach((w, k) => {
      let own = 0;
      for (const q of w.pts) {
        const i = cellAt(q, n, half);
        const [c, r] = [i % n, Math.floor(i / n)];
        let there = false;
        for (let y = Math.max(0, r - reach); y <= Math.min(n - 1, r + reach) && !there; y++) for (let x = Math.max(0, c - reach); x <= Math.min(n - 1, c + reach); x++) if (f.count[y * n + x] * a >= w.area / 2) { there = true; break; }
        own += +there;
      }
      hits[k] += own / w.pts.length;
    });
  }
  areas.sort((x, y) => x - y);
  const at = (q: number) => areas[Math.round(q * (areas.length - 1))];
  return { sure: Array.from(hits, (h) => h / tries), range: [at(0.1), at(0.9)] };
}

/** For the particles: drops along the ways, in number by the ground above them. `heightAt`: altitude of the ground. */
export function toPaths(a: Answer, source: string, heightAt: (p: Pt) => number, within = 200): Paths {
  return {
    kind: 'calcul approché',
    source: `Calcul de Polis sur les altitudes de l’IGN (${source}) et les bâtiments de la BD TOPO`,
    limit: 'Pente du sol seule : ni égouts, ni caniveaux, ni murs. Ce n’est ni une hauteur d’eau, ni un débit.',
    unit: 'm² de sol dont l’eau passe ici',
    speedIsDrawn: true,
    paths: a.ways.flatMap((w) => {
      const pts = w.pts.filter((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) <= within);
      // A way that leaves the model and comes back would be joined by a straight line.
      if (pts.length < 2 || pts.some((p, i) => i && Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 8)) return [];
      return [{ points: Float32Array.from(pts.flatMap((p) => [p[0], p[1], heightAt(p)])), speed: 1, amount: Math.round(w.area) }];
    }),
  };
}
