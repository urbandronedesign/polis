/** Where the scan stands on the site. Pure: metres, x east, y north, z NGF. */

import type { Pt } from '../volume/frame';
import { inside } from '../volume/shape';
import { groundAt, type Ground } from '../volume/site3d';

/** Direction of the sky in the file. Training tools mostly write "y down"; survey tools "z up". */
export type Up = 'z' | '-z' | 'y' | '-y' | 'x' | '-x';
export const UPS: [Up, string][] = [['-y', '−Y (cas courant)'], ['z', '+Z (topographie)'], ['y', '+Y'], ['-z', '−Z'], ['x', '+X'], ['-x', '−X']];

export interface Place {
  up: Up;
  /** Point of the scan that everything turns and grows around: the middle of its foot, in the file's units, sky upwards. */
  foot: V3;
  /** Where that point stands. */
  at: Pt;
  z: number;
  /** Degrees, counter-clockwise seen from above, as for imported models. */
  turn: number;
  /** Degrees; the scan leans to the north, to the east. For a scan that is not level. */
  north: number;
  east: number;
  /** Metres for one unit of the file. */
  scale: number;
}

export type V3 = [number, number, number];
/** Rows of a matrix. */
type M3 = [V3, V3, V3];

/** Turns only, never a mirror image. */
const AXES: Record<Up, M3> = {
  z: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  '-z': [[1, 0, 0], [0, -1, 0], [0, 0, -1]],
  y: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  '-y': [[1, 0, 0], [0, 0, 1], [0, -1, 0]],
  x: [[0, 0, -1], [0, 1, 0], [1, 0, 0]],
  '-x': [[0, 0, 1], [0, 1, 0], [-1, 0, 0]],
};
const RAD = Math.PI / 180;
const times = (a: M3, b: M3): M3 => a.map((r) => [0, 1, 2].map((k) => r[0] * b[0][k] + r[1] * b[1][k] + r[2] * b[2][k])) as M3;
const apply = (m: M3, v: V3): V3 => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as V3;

export interface Extent {
  /** Middle of the scan's foot, in the file's units, sky upwards. */
  foot: V3;
  /** East-west, north-south and height, in the file's units, without stray splats. */
  size: V3;
}

const at = (v: Float64Array, k: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(k * (v.length - 1))))];

export function extentOf(sample: Float32Array, up: Up): Extent {
  const m = AXES[up];
  const count = sample.length / 3;
  const [lo, hi] = [[0, 0, 0], [0, 0, 0]] as [V3, V3];
  for (let a = 0; a < 3; a++) {
    const v = new Float64Array(count);
    for (let i = 0; i < count; i++) v[i] = m[a][0] * sample[3 * i] + m[a][1] * sample[3 * i + 1] + m[a][2] * sample[3 * i + 2];
    v.sort();
    lo[a] = at(v, 0.02);
    hi[a] = at(v, 0.98);
  }
  return { foot: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]], size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] };
}

/** The ground makes a thick layer at one end of the vertical axis. A guess, shown as one. */
export function guessUp(sample: Float32Array): Up {
  let best: [Up, number] = ['-y', 0];
  const BINS = 40;
  for (const [axis, plus, minus] of [[1, ['y', 1] as const, ['-y', 1.25] as const], [2, ['z', 1.25] as const, ['-z', 0.8] as const], [0, ['x', 0.5] as const, ['-x', 0.5] as const]] as const) {
    const v = new Float64Array(sample.length / 3);
    for (let i = 0; i < v.length; i++) v[i] = sample[3 * i + axis];
    v.sort();
    const [lo, hi] = [at(v, 0.02), at(v, 0.98)];
    const bins = new Array<number>(BINS).fill(0);
    for (const x of v) if (x >= lo && x <= hi) bins[Math.min(BINS - 1, Math.floor(((x - lo) / (hi - lo || 1)) * BINS))]++;
    for (const [[up, weight], end] of [[plus, bins.slice(0, BINS / 2)], [minus, bins.slice(BINS / 2)]] as const) {
      const score = (Math.max(...end) / v.length) * weight;
      if (score > best[1]) best = [up, score];
    }
  }
  return best[0];
}

export interface Motion { m: M3; from: V3; to: V3 }
/** site = m · (raw, sky upwards − from) + to */
export function motion(p: Place): Motion {
  const [ct, st] = [Math.cos(p.turn * RAD), Math.sin(p.turn * RAD)];
  const [cn, sn] = [Math.cos(p.north * RAD), Math.sin(p.north * RAD)];
  const [ce, se] = [Math.cos(p.east * RAD), Math.sin(p.east * RAD)];
  const turn: M3 = [[ct, -st, 0], [st, ct, 0], [0, 0, 1]];
  const north: M3 = [[1, 0, 0], [0, cn, sn], [0, -sn, cn]];
  const east: M3 = [[ce, 0, se], [0, 1, 0], [-se, 0, ce]];
  // Leaning is in the site's directions, so a handle does the same thing whatever the turn.
  const m = times(times(east, north), turn).map((r) => r.map((v) => v * p.scale)) as M3;
  return { m: times(m, AXES[p.up]), from: apply(transpose(AXES[p.up]), p.foot), to: [p.at[0], p.at[1], p.z] };
}
const transpose = (m: M3): M3 => [0, 1, 2].map((k) => [m[0][k], m[1][k], m[2][k]]) as M3;

export const toSite = ({ m, from, to }: Motion, v: V3): V3 => {
  const r = apply(m, [v[0] - from[0], v[1] - from[1], v[2] - from[2]]);
  return [r[0] + to[0], r[1] + to[1], r[2] + to[2]];
};

/** The sample on the site, metres. */
export function placed(sample: Float32Array, mo: Motion): Float32Array {
  const out = new Float32Array(sample.length);
  for (let i = 0; i < sample.length; i += 3) out.set(toSite(mo, [sample[i], sample[i + 1], sample[i + 2]]), i);
  return out;
}

const CELL = 2;

export interface Settled { dz: number; spread: number; cells: number }
/**
 * Height to add so that the scan's ground meets IGN's. In each 2 m square the scan's lowest splats are compared with
 * the ground; squares where only a roof was seen disagree with the others, so the most common gap is taken.
 */
export function settle(points: Float32Array, ground: Ground): Settled | null {
  const cells = new Map<string, number[]>();
  for (let i = 0; i < points.length; i += 3) {
    const [x, y] = [points[i], points[i + 1]];
    if (Math.abs(x) > ground.half || Math.abs(y) > ground.half) continue;
    const key = `${Math.floor(x / CELL)} ${Math.floor(y / CELL)}`;
    const list = cells.get(key);
    if (list) list.push(points[i + 2]); else cells.set(key, [points[i + 2]]);
  }
  const gaps: number[] = [];
  for (const [key, zs] of cells) {
    if (zs.length < 8) continue;
    zs.sort((a, b) => a - b);
    const [i, j] = key.split(' ').map(Number);
    gaps.push(groundAt(ground, [(i + 0.5) * CELL, (j + 0.5) * CELL]) - zs[Math.floor(zs.length * 0.1)]);
  }
  if (gaps.length < 4) return null;
  gaps.sort((a, b) => a - b);
  let best: number[] = [];
  for (let i = 0, j = 0; i < gaps.length; i++) {
    while (j < gaps.length && gaps[j] - gaps[i] <= 0.6) j++;
    if (j - i > best.length) best = gaps.slice(i, j);
  }
  const dz = best[Math.floor(best.length / 2)];
  const off = gaps.map((g) => Math.abs(g - dz)).sort((a, b) => a - b);
  return { dz, spread: off[Math.floor(off.length / 2)], cells: gaps.length };
}

/** Half the squares within 1 m, over enough of them: a façade alone, seen from the street, is not (1.6 m). */
export const isSure = ({ spread, cells }: Settled): boolean => spread <= 1 && cells >= 12;

/** Squares of 2 m where the scan shows something higher than a person. */
export function builtCells(points: Float32Array, ground: Ground | null, foot: number): Set<string> {
  const count = new Map<string, number>();
  for (let i = 0; i < points.length; i += 3) {
    const p: Pt = [points[i], points[i + 1]];
    if (points[i + 2] < (ground ? groundAt(ground, p) : foot) + 2.2) continue;
    const key = `${Math.floor(p[0] / CELL)} ${Math.floor(p[1] / CELL)}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return new Set([...count].filter(([, c]) => c >= 3).map(([k]) => k));
}
/** Does the scan show this building? A third of its squares is enough: scans from the street see façades, not roofs. */
export function showsBuilding(cells: Set<string>, ring: Pt[]): boolean {
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  let [all, seen] = [0, 0];
  for (let i = Math.floor(Math.min(...xs) / CELL); i * CELL <= Math.max(...xs); i++) {
    for (let j = Math.floor(Math.min(...ys) / CELL); j * CELL <= Math.max(...ys); j++) {
      if (!inside([(i + 0.5) * CELL, (j + 0.5) * CELL], ring)) continue;
      all++;
      if (cells.has(`${i} ${j}`)) seen++;
    }
  }
  return all > 0 && seen >= all / 3;
}

/** Null when the size is that of a place; otherwise what looks wrong. */
const SMALL = 3;
export function oddSize([a, b, h]: V3): string | null {
  const wide = Math.max(a, b);
  if (wide < SMALL) return 'C’est petit pour un site : le fichier n’est sans doute pas en mètres.';
  if (wide > 500 || h > 200) return 'C’est grand pour un scan de site : le fichier n’est sans doute pas en mètres.';
  if (h > wide * 3) return 'Plus haut que large : vérifiez le haut du scan, puis son échelle.';
  return null;
}
/**
 * Scale a new scan starts with. Scans made from a phone video have no real size: at 1.5 m wide, one would open hidden
 * inside the volume. It then starts about 20 m wide, and the panel asks for a real distance.
 */
export function firstScale([a, b]: V3): number {
  const wide = Math.max(a, b);
  return wide > 0 && wide < SMALL ? Math.min(SCALE[1], Number((20 / wide).toPrecision(2))) : 1;
}
/** Scale that makes the distance between two points of the scan the real one. */
export function scaleFor(scale: number, a: V3, b: V3, real: number): number | null {
  const now = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const next = (scale * real) / now;
  return now > 1e-6 && real > 0 && next >= SCALE[0] && next <= SCALE[1] ? next : null;
}
export const SCALE = [0.0001, 10000] as const;
