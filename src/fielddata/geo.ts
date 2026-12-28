/** Places on the ground: distances, Lambert-93 back to degrees, positions made vague on purpose. Pure. */

import { toLambert93 } from '../dxf/lambert';
import { makeFrame } from '../volume/frame';

export type LonLat = [number, number];

/** Metres; good to 0.1 % at the size of a town. */
export function metres(a: LonLat, b: LonLat): number {
  const [x, y] = makeFrame(a[0], (a[1] + b[1]) / 2).toLocal(b);
  const [, y0] = makeFrame(a[0], (a[1] + b[1]) / 2).toLocal(a);
  return Math.hypot(x, y - y0);
}
export const goodPlace = (v: unknown): v is LonLat => Array.isArray(v) && v.length === 2 && v.every((c) => typeof c === 'number' && Number.isFinite(c)) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90;
/** Degrees kept to about a centimetre. */
export const round7 = (p: LonLat): LonLat => [+p[0].toFixed(7), +p[1].toFixed(7)];

export function fromLambert93([x, y]: [number, number]): LonLat {
  // Newton with the forward formula: four rounds are below a millimetre in France.
  let p: LonLat = [3 + (x - 700000) / 73000, 46.5 + (y - 6600000) / 111200];
  for (let i = 0; i < 8; i++) {
    const e = 1e-5;
    const [a, b] = toLambert93(p);
    const [ax, ay] = toLambert93([p[0] + e, p[1]]);
    const [bx, by] = toLambert93([p[0], p[1] + e]);
    const [m, n, q, r] = [(ax - a) / e, (bx - a) / e, (ay - b) / e, (by - b) / e];
    const det = m * r - n * q;
    const [dx, dy] = [x - a, y - b];
    p = [p[0] + (dx * r - n * dy) / det, p[1] + (m * dy - q * dx) / det];
  }
  return p;
}

/**
 * A home told only to 50 or 100 m: the middle of a square of a fixed grid. Always the same answer for one home, so that
 * several notes made there cannot be averaged back to it. The true point is not kept.
 */
export function vague(at: LonLat, by: number): LonLat {
  const step = by * Math.SQRT2;
  // One latitude for the whole square: the grid must not depend on the point itself.
  const dLat = step / 111200;
  const lat = (Math.floor(at[1] / dLat) + 0.5) * dLat;
  const dLon = step / (111320 * Math.cos((lat * Math.PI) / 180));
  return round7([(Math.floor(at[0] / dLon) + 0.5) * dLon, lat]);
}

/** Roughly metropolitan France: tells two swapped columns, and a place that is surely wrong. */
export const inFrance = ([lon, lat]: LonLat): boolean => lon > -5.6 && lon < 9.9 && lat > 41 && lat < 51.5;

const RAD = Math.PI / 180;
export function bearing(a: LonLat, b: LonLat): number {
  const [x, y] = makeFrame(a[0], a[1]).toLocal(b);
  return ((Math.atan2(x, y) / RAD) + 360) % 360;
}
/** What a view takes in, as a slice of circle on the ground. */
export function cone(at: LonLat, dir: number, open: number, reach: number): LonLat[] {
  const f = makeFrame(at[0], at[1]);
  const arc = Array.from({ length: 9 }, (_, i): LonLat => { const a = (dir - open / 2 + (open * i) / 8) * RAD; return f.toLonLat([Math.sin(a) * reach, Math.cos(a) * reach]); });
  return [at, ...arc, at];
}
export function circle(at: LonLat, r: number, n = 40): LonLat[] {
  const f = makeFrame(at[0], at[1]);
  return Array.from({ length: n + 1 }, (_, i): LonLat => f.toLonLat([Math.sin((i / n) * 2 * Math.PI) * r, Math.cos((i / n) * 2 * Math.PI) * r]));
}
const WINDS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
export const wind = (dir: number): string => WINDS[Math.round((((dir % 360) + 360) % 360) / 45) % 8];
