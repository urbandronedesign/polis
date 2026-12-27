/**
 * Lambert-93 (EPSG:2154), the grid of French CAD and GIS files. Used only to place
 * the drawing: GRS80 and WGS84 are taken as one, which is far below the cadastre's own error.
 */

import type { Frame, Pt } from '../volume/frame';

const N = 0.725607765053267;
const C = 11754255.426096;
const E = 0.0818191910428158;
const X0 = 700000;
const Y0 = 12655612.049876;
const RAD = Math.PI / 180;

export function toLambert93([lon, lat]: [number, number]): Pt {
  const s = Math.sin(lat * RAD);
  const iso = Math.atanh(s) - E * Math.atanh(E * s);
  const r = C * Math.exp(-N * iso);
  const g = N * (lon - 3) * RAD;
  return [X0 + r * Math.sin(g), Y0 - r * Math.cos(g)];
}

export interface Placing {
  /** Lambert-93 of the drawing's (0, 0), whole metres so that it can be typed without error. */
  origin: Pt;
  /** Meridian convergence in degrees. True north points this far to the left of the drawing's Y axis; negative (west of 3° E) = to the right. */
  convergence: number;
  /** Lambert-93 length of a real metre here. The drawing keeps real metres. */
  scale: number;
  /** Largest distance (m), `half` metres around, between the moved drawing and exact Lambert-93. */
  error: number;
  /** Workshop axes (true north) to drawing axes (grid north). */
  place(p: Pt): Pt;
}

/** Real lengths, turned to grid north: a plain move by `origin` puts the drawing on Lambert-93. */
export function placing(frame: Frame, half = 200): Placing {
  const [e, n] = toLambert93([frame.lon0, frame.lat0]);
  const origin: Pt = [Math.round(e), Math.round(n)];
  const convergence = N * (frame.lon0 - 3);
  const c = Math.cos(convergence * RAD);
  const s = Math.sin(convergence * RAD);
  const place = ([x, y]: Pt): Pt => [e - origin[0] + x * c - y * s, n - origin[1] + x * s + y * c];
  const exact = (p: Pt) => toLambert93(frame.toLonLat(p));
  const [a, b] = [exact([0, -half]), exact([0, half])];
  const error = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const p: Pt = [i * half, j * half];
    const [x, y] = place(p);
    const [ex, ey] = exact(p);
    return Math.hypot(x + origin[0] - ex, y + origin[1] - ey);
  }));
  return { origin, convergence, scale: Math.hypot(b[0] - a[0], b[1] - a[1]) / (2 * half), error, place };
}
