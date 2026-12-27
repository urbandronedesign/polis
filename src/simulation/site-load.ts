/** What the workshop does not load itself: the relief far away, which hides a low sun. */

import type { Frame } from '../volume/frame';
import { fetchGround, groundAt, HALF, type Ground } from '../volume/site3d';

/** How far the relief is looked at (m). */
export const FAR = 8000;
const EARTH = 6_371_000 * 1.15; // light bends a little: hills look slightly higher

/** Height (degrees) of the horizon every 5° from north, clockwise, seen from the ground at the parcel. */
export function horizonOf(g: Ground, z: number, from = HALF): Float32Array {
  const out = new Float32Array(72);
  const step = (2 * g.half) / (g.n - 1);
  for (let k = 0; k < 72; k++) {
    const a = (k * 5 * Math.PI) / 180;
    for (let t = from; t < g.half; t += step / 2) {
      const rise = groundAt(g, [Math.sin(a) * t, Math.cos(a) * t]) - z - (t * t) / (2 * EARTH);
      out[k] = Math.max(out[k], (Math.atan2(rise, t) * 180) / Math.PI);
    }
  }
  return out;
}

/** Null when IGN did not answer. */
export async function farRelief(f: Frame, z: number): Promise<Float32Array | null> {
  const g = await fetchGround(f, FAR, 161).catch(() => null);
  return g && horizonOf(g, z);
}
