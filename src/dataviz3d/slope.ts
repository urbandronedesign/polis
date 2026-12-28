/** Mean slope of the ground around each point, on the altitudes the workshop already has (IGN). Pure. */

import type { Klass } from '../context/classes';
import { gridOver, type Grid } from '../context/themes/environnement/shared';
import type { Ground } from '../volume/site3d';
import type { Pt } from '../volume/frame';

/** One earth hue, light to dark, checked with the dataviz validator (ordinal, on white). */
const EARTH = ['#d3a878', '#b98a5c', '#97683a', '#74481f', '#4a2a0c'];
export const LIMITS = [2, 5, 10, 20];
export const SLOPES: Klass[] = [
  ...['Moins de 2 %', '2 à 5 %', '5 à 10 %', '10 à 20 %', '20 % et plus'].map((label, i) => ({ id: `c${i}`, label, fill: EARTH[i] })),
  { id: 'inconnu', label: 'Sous un bâtiment : sol déduit, non mesuré', fill: '#ede9de', unknown: true },
];
export const slopeClass = (v: number): string => (Number.isNaN(v) ? 'inconnu' : `c${LIMITS.filter((l) => v >= l).length}`);

/** Half side of the square a plane is fitted on, m. */
const REACH = 7.5;
/** Fewer altitudes than this out of 49 say nothing of the ground. */
const LEAST = 12;
export const CELL = 2.5;

/** Percent; NaN under a building, where IGN fills the ground in, and where too little of it is seen. */
export function slopes(g: Ground, under: (p: Pt) => boolean): Grid {
  const out = gridOver({ x0: -g.half, y0: -g.half, x1: g.half, y1: g.half }, CELL);
  const step = (2 * g.half) / (g.n - 1);
  const seen = new Uint8Array(g.n * g.n);
  for (let r = 0; r < g.n; r++) for (let c = 0; c < g.n; c++) seen[r * g.n + c] = +!under([c * step - g.half, g.half - r * step]);
  const k = Math.round(REACH / step);
  for (let i = 0; i < out.z.length; i++) {
    const [x, y] = [out.x0 + (i % out.w) * CELL, out.y0 - Math.floor(i / out.w) * CELL];
    out.z[i] = NaN;
    if (under([x, y])) continue;
    const [c0, r0] = [Math.round((x + g.half) / step), Math.round((g.half - y) / step)];
    let [n, sx, sy, sz, sxx, syy, sxy, sxz, syz] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let r = Math.max(0, r0 - k); r <= Math.min(g.n - 1, r0 + k); r++) {
      for (let c = Math.max(0, c0 - k); c <= Math.min(g.n - 1, c0 + k); c++) {
        if (!seen[r * g.n + c]) continue;
        const [u, v, z] = [(c - c0) * step, (r0 - r) * step, g.z[r * g.n + c]];
        n++; sx += u; sy += v; sz += z; sxx += u * u; syy += v * v; sxy += u * v; sxz += u * z; syz += v * z;
      }
    }
    if (n < LEAST) continue;
    const [a, b, d] = [sxx - (sx * sx) / n, sxy - (sx * sy) / n, syy - (sy * sy) / n];
    const [p, q] = [sxz - (sx * sz) / n, syz - (sy * sz) / n];
    const det = a * d - b * b;
    // Points in one line: the slope across it is not known.
    if (det < 0.05 * a * d || det <= 0) continue;
    out.z[i] = 100 * Math.hypot((p * d - q * b) / det, (q * a - p * b) / det);
  }
  return out;
}
