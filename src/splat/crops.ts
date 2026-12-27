/**
 * What is cut away from the scan. A crop is an outline on the plan with a bottom and a top. It belongs to the site:
 * moving the scan leaves it where it is. The file is never changed. Pure.
 */

import { signedArea, type Pt } from '../volume/frame';
import { ringsCross } from '../volume/shape';
import type { CropPack } from './engine';

export interface Crop {
  id: number;
  name: string;
  /** Keep only the inside, or take the inside away. */
  mode: 'keep' | 'remove';
  /** Workshop metres. */
  ring: Pt[];
  /** Altitudes (NGF); null = no limit. */
  low: number | null;
  high: number | null;
  on: boolean;
}

export const MAX_CROPS = 12;
export const MAX_POINTS = 60;
const FAR = 1e6;

/** Why an outline cannot be used, or null. */
export function wrong(ring: Pt[]): string | null {
  if (ring.length < 3) return 'Il faut au moins trois points.';
  if (ring.length > MAX_POINTS) return `${MAX_POINTS} points au plus par découpe.`;
  if (ringsCross(ring, ring)) return 'Le contour se croise.';
  if (Math.abs(signedArea(ring)) < 0.05) return 'Découpe trop petite.';
  return null;
}

/**
 * Metres from a point to the edge of what is shown: positive inside, negative where it is cut away.
 * The shader does exactly the same sum (spark.ts); this one serves the panel and the tests.
 */
export function shownBy(crops: Crop[], [x, y]: Pt, z: number): number {
  let kept = -Infinity;
  let any = false;
  let gone = Infinity;
  for (const c of crops) {
    if (!c.on) continue;
    let d2 = Infinity;
    let inside = false;
    c.ring.forEach((a, i) => {
      const b = c.ring[(i + 1) % c.ring.length];
      const [ex, ey, px, py] = [b[0] - a[0], b[1] - a[1], x - a[0], y - a[1]];
      const t = Math.max(0, Math.min(1, (px * ex + py * ey) / (ex * ex + ey * ey || 1)));
      d2 = Math.min(d2, (px - ex * t) ** 2 + (py - ey * t) ** 2);
      if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / (b[1] - a[1])) * ex) inside = !inside;
    });
    const d = Math.min(inside ? Math.sqrt(d2) : -Math.sqrt(d2), z - (c.low ?? -FAR), (c.high ?? FAR) - z);
    if (c.mode === 'keep') { any = true; kept = Math.max(kept, d); } else gone = Math.min(gone, -d);
  }
  return Math.min(any ? kept : Infinity, gone);
}

/** One row per crop: [points, keep, low, high] [x min, y min, x max, y max], then one edge per texel. Heights counted from `datum`. */
export function pack(crops: Crop[], datum: number): CropPack {
  const list = crops.filter((c) => c.on).slice(0, MAX_CROPS);
  const width = 2 + Math.max(1, ...list.map((c) => c.ring.length));
  const rows = Math.max(1, list.length);
  const data = new Float32Array(width * rows * 4);
  list.forEach((c, r) => {
    const o = r * width * 4;
    const [xs, ys] = [c.ring.map((p) => p[0]), c.ring.map((p) => p[1])];
    data.set([c.ring.length, c.mode === 'keep' ? 1 : 0, c.low === null ? -FAR : c.low - datum, c.high === null ? FAR : c.high - datum,
      Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], o);
    c.ring.forEach((a, i) => data.set([...a, ...c.ring[(i + 1) % c.ring.length]], o + (2 + i) * 4));
  });
  return { data, width, rows: list.length };
}
