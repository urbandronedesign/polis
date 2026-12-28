/** Where the air is free above the roofs, on a grid. Used to keep the station's wind out of the streets, where it is not known. Pure. */

import type { Pt } from '../volume/frame';
import { uniformField, type Bounds, type Credit, type VectorField, type Velocity } from './field';

const CELL = 4;
/** Air drawn above the roofs (m), and the gap left under it. */
const DEEP = 32;
const CLEAR = 3;

export interface Solid { rings: Pt[][]; top: number }
/** Highest thing on each cell, in altitudes; −Infinity where nothing stands. Row 0 = south. */
export interface Skyline { half: number; n: number; top: Float32Array }

/** Height of what stands on each cell whose middle is inside an outline. */
export function skylineOf(solids: Solid[], half: number, base?: Skyline): Skyline {
  const n = Math.round((2 * half) / CELL);
  const top = base ? base.top.slice() : new Float32Array(n * n).fill(-Infinity);
  for (const { rings, top: z } of solids) {
    if (!Number.isFinite(z) || !rings[0]?.length) continue;
    const ys = rings[0].map((p) => p[1]);
    const from = Math.max(0, Math.floor((Math.min(...ys) + half) / CELL));
    const to = Math.min(n - 1, Math.ceil((Math.max(...ys) + half) / CELL));
    for (let j = from; j <= to; j++) {
      const y = -half + (j + 0.5) * CELL;
      // Where this row crosses the outlines; between the first and second crossing one is inside, and so on.
      const cross: number[] = [];
      for (const r of rings) r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        if ((a[1] <= y) !== (b[1] <= y)) cross.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
      });
      cross.sort((a, b) => a - b);
      for (let k = 0; k + 1 < cross.length; k += 2) {
        for (let i = Math.max(0, Math.ceil((cross[k] + half) / CELL - 0.5)); i < n && -half + (i + 0.5) * CELL <= cross[k + 1]; i++) {
          top[j * n + i] = Math.max(top[j * n + i], z);
        }
      }
    }
  }
  return { half, n, top };
}

/** Altitude that nine tenths of the built ground stays under; null when nothing is built. */
export function roofLine(s: Skyline): number | null {
  const built = Float32Array.from(s.top.filter((v) => v > -Infinity)).sort();
  return built.length ? built[Math.floor((built.length - 1) * 0.9)] : null;
}

/** The band of air just above the roofs, where a station's wind may be shown. `ground`: altitude when nothing is built. */
export function airAbove(s: Skyline, ground: number): Bounds {
  const low = (roofLine(s) ?? ground) + CLEAR;
  return { min: [-s.half, -s.half, low], max: [s.half, s.half, low + DEEP] };
}

/** One wind everywhere in that band, except in the towers that rise into it. */
export function windOver(s: Skyline, bounds: Bounds, v: Velocity, credit: Credit): VectorField {
  const flat = uniformField(v, bounds, credit);
  return {
    ...flat,
    sample(x, y, z, out) {
      const i = Math.min(s.n - 1, Math.max(0, Math.floor((x + s.half) / CELL)));
      const j = Math.min(s.n - 1, Math.max(0, Math.floor((y + s.half) / CELL)));
      return z > s.top[j * s.n + i] && flat.sample(x, y, z, out);
    },
  };
}
