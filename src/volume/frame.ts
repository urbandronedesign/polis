/**
 * Local metric frame of the workshop: x = true east, y = true north, metres from
 * the parcel. Working from lon/lat on the ellipsoid avoids Lambert-93's scale
 * error and its tilted north, and keeps coordinates small for the graphics card.
 */

import type { Geometry, Position } from '../data/apicarto';

export type Pt = [number, number];

export interface Frame {
  lon0: number;
  lat0: number;
  toLocal(p: Position | number[]): Pt;
  toLonLat(p: Pt): [number, number];
}

const A = 6378137;
const E2 = 0.00669438002290;

export function makeFrame(lon0: number, lat0: number): Frame {
  const f = (lat0 * Math.PI) / 180;
  const w = 1 - E2 * Math.sin(f) ** 2;
  const ky = ((Math.PI / 180) * A * (1 - E2)) / w ** 1.5;
  const kx = ((Math.PI / 180) * A * Math.cos(f)) / Math.sqrt(w);
  return {
    lon0,
    lat0,
    toLocal: (p) => [(p[0] - lon0) * kx, (p[1] - lat0) * ky],
    toLonLat: ([x, y]) => [lon0 + x / kx, lat0 + y / ky],
  };
}

/** Polygons in local metres: outer ring counter-clockwise, courtyards clockwise. */
export function polygons(g: Geometry, frame: Frame): { ring: Pt[]; holes: Pt[][] }[] {
  const polys = g.type === 'Polygon' ? [g.coordinates as Position[][]] : g.type === 'MultiPolygon' ? (g.coordinates as Position[][][]) : [];
  return polys
    .map((p) => p.map((r) => ccw(open(r.map((c) => frame.toLocal(c))))))
    .filter((p) => p[0].length >= 3)
    .map(([ring, ...holes]) => ({ ring, holes: holes.filter((h) => h.length >= 3).map((h) => [...h].reverse()) }));
}

export const outerRings = (g: Geometry, frame: Frame): Pt[][] => polygons(g, frame).map((p) => p.ring);

export function open(r: Pt[]): Pt[] {
  const out = r.filter((p, i) => i === 0 || Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1]) > 0.005);
  const a = out[0];
  const b = out[out.length - 1];
  return out.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) <= 0.005 ? out.slice(0, -1) : out;
}

export function signedArea(r: Pt[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

export const ccw = (r: Pt[]): Pt[] => (signedArea(r) < 0 ? [...r].reverse() : r);
