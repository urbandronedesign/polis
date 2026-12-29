/**
 * Levels to read: at the corners of the parcel, and along its streets with the way they go down. The plan masse writes the
 * same altitudes (volume/drawings.ts), the contour map and the slope theme show the rest: only the 3D view had none. Pure.
 */

import { joinLines, type Poly } from '../../context/geo';
import { simplify } from '../../context/themes/environnement/shared';
import type { Pt } from '../../volume/frame';
import { inside } from '../../volume/shape';
import { groundAt, type Ground } from '../../volume/site3d';

export interface Spot { at: Pt; z: number; /** Corner of the parcel, or point of a street. */ on: 'parcelle' | 'rue' }
export interface Slope { name: string; from: Pt; to: Pt; /** Percent, along the street, over `long` metres. */ pct: number; long: number; /** The fall is smaller than the errors of the survey: no direction. */ flat: boolean }

/** Half length of street looked at on each side of the parcel. */
const ALONG = 50;
/** Streets farther than this from the parcel are another matter. */
const NEAR = 25;
/** A fall smaller than this between two ends may only be an error (m): twice the 10 cm of the survey, combined at both ends. */
export const SURE = 0.3;

export function corners(parcel: Poly[], most = 8): Pt[] {
  const out: Pt[] = [];
  for (const p of parcel) for (const q of simplify(p.ring, 1.5)) if (out.length < most && out.every((a) => Math.hypot(a[0] - q[0], a[1] - q[1]) >= 6)) out.push(q);
  return out;
}

/** Points every 2 m along a line. */
function steps(line: Pt[]): Pt[] {
  const out: Pt[] = [];
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; left <= len; left += 2) out.push(len ? [a[0] + ((b[0] - a[0]) * left) / len, a[1] + ((b[1] - a[1]) * left) / len] : a);
    left -= len;
  }
  return out;
}

export function streetSlopes(ground: Ground, parcel: Poly[], streets: { name: string; line: Pt[] }[]): { slopes: Slope[]; spots: Spot[] } {
  const rim = parcel.flatMap((p) => steps([...p.ring, p.ring[0]]));
  const by = new Map<string, Pt[][]>();
  for (const s of streets) by.set(s.name, [...(by.get(s.name) ?? []), s.line]);
  const slopes: Slope[] = [];
  const spots: Spot[] = [];
  for (const [name, lines] of by) {
    let best: { d: number; pts: Pt[]; i: number } | null = null;
    for (const l of joinLines(lines)) {
      const pts = steps(l);
      pts.forEach((p, i) => { for (const q of rim) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < (best?.d ?? NEAR)) best = { d, pts, i }; } });
    }
    const hit = best as { d: number; pts: Pt[]; i: number } | null;
    if (!hit) continue;
    const own = hit.pts.slice(Math.max(0, hit.i - ALONG / 2), hit.i + ALONG / 2 + 1).filter((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < ground.half);
    if (own.length < 10) continue;
    // A straight line through all the altitudes: one wrong point does not tip it.
    const z = own.map((p) => groundAt(ground, p));
    const mid = (own.length - 1) / 2;
    const mean = z.reduce((s, v) => s + v, 0) / z.length;
    const rise = z.reduce((s, v, i) => s + (i - mid) * (v - mean), 0) / z.reduce((s, _, i) => s + (i - mid) ** 2, 0) / 2;
    const long = (own.length - 1) * 2;
    const [a, b] = [own[0], own[own.length - 1]];
    slopes.push({ name, from: rise > 0 ? b : a, to: rise > 0 ? a : b, pct: Math.abs(rise) * 100, long, flat: Math.abs(rise) * long < SURE });
    for (const p of [a, own[Math.round(mid)], b]) spots.push({ at: p, z: groundAt(ground, p), on: 'rue' });
  }
  return { slopes, spots };
}

export interface Relief { spots: Spot[]; slopes: Slope[] }
/** The finished ground stops at the limit: a corner is read a little inside. */
function inward(at: Pt, parcel: Poly[]): Pt {
  for (let k = 0; k < 24; k++) {
    const p: Pt = [at[0] + 0.3 * Math.cos(((k + 0.5) * Math.PI) / 12), at[1] + 0.3 * Math.sin(((k + 0.5) * Math.PI) / 12)];
    if (parcel.some((q) => inside(p, q.ring) && !q.holes.some((h) => inside(p, h)))) return p;
  }
  return at;
}
/** `finished`: with the project, the corners of the parcel carry the altitude once the earth is moved. */
export function reliefOf(ground: Ground, parcel: Poly[], streets: { name: string; line: Pt[] }[], finished: Ground | null = null): Relief {
  const { slopes, spots } = streetSlopes(ground, parcel, streets);
  return { slopes, spots: [...corners(parcel).map((at): Spot => ({ at, z: finished ? groundAt(finished, inward(at, parcel)) : groundAt(ground, at), on: 'parcelle' })), ...spots] };
}
