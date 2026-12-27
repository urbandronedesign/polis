/**
 * Topography: altitude and mean slope of the ground, from the same IGN grid as the workshop (LiDAR HD, else RGE ALTI;
 * one altitude every 2.5 m). A slope depends on the distance it is taken over: a kerb or a bank gives 8 % over 10 m on
 * a site that falls by 3 %. So a plane is fitted to every altitude within `REACH`, and the text says over how much ground.
 */

import { cached } from './cache';

/** Metres around the centre of the parcel. */
export const REACH = 30;

export interface SlopeResult {
  slopePct: number;
  /** Aspect (degrees clockwise from North; direction the slope faces downhill). */
  aspectDeg: number;
}

/** Heights on a square, row 0 = north, column 0 = west, as `Ground` of the workshop. */
export interface HeightGrid { z: ArrayLike<number>; n: number; half: number }

/**
 * Least-squares plane within `reach` metres of the centre. `steady`: the plane explains over half of the relief;
 * otherwise (a hollow, a bank, steps) one direction would be false.
 */
export function fitSlope({ z, n, half }: HeightGrid, reach = REACH): SlopeResult & { steady: boolean } {
  const step = (2 * half) / (n - 1);
  const at: [number, number, number][] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const [x, y] = [c * step - half, half - r * step];
      if (Math.hypot(x, y) <= reach) at.push([x, y, z[r * n + c]]);
    }
  }
  const mean = (i: number) => at.reduce((s, p) => s + p[i], 0) / at.length;
  const [mx, my, mz] = [mean(0), mean(1), mean(2)];
  let [xx, yy, xy, xz, yz, zz] = [0, 0, 0, 0, 0, 0];
  for (const p of at) {
    const [x, y, h] = [p[0] - mx, p[1] - my, p[2] - mz];
    xx += x * x; yy += y * y; xy += x * y; xz += x * h; yz += y * h; zz += h * h;
  }
  const det = xx * yy - xy * xy;
  const [a, b] = det ? [(xz * yy - yz * xy) / det, (yz * xx - xz * xy) / det] : [0, 0];
  return {
    slopePct: Math.round(Math.hypot(a, b) * 1000) / 10,
    aspectDeg: Math.round((Math.atan2(-a, -b) * 180) / Math.PI + 360) % 360,
    steady: zz > 0 && (a * xz + b * yz) / zz > 0.5,
  };
}

export interface Topography {
  elevationM: number;
  slope: SlopeResult;
  /** False: the ground does not fall one way; no direction should be shown. */
  steady?: boolean;
  /** "LiDAR HD" or "RGE ALTI". */
  source?: string;
}

/** Altitude and mean slope at a point; null when IGN does not answer or has no altitude there. */
export async function topographyAt(lon: number, lat: number): Promise<Topography | null> {
  // Failures are caught outside the cache: a passing outage must not stick for a month.
  return cached(`topo3:${lon.toFixed(6)},${lat.toFixed(6)}`, 30 * 24 * 60 * 60 * 1000, async (): Promise<Topography | null> => {
    const [{ fetchGround, groundAt }, { makeFrame }] = await Promise.all([import('../volume/site3d'), import('../volume/frame')]);
    const ground = await fetchGround(makeFrame(lon, lat));
    if (!ground) throw new Error('IGN : altitudes non récupérées');
    const { steady, ...slope } = fitSlope(ground);
    return { elevationM: Math.round(groundAt(ground, [0, 0]) * 10) / 10, slope, steady, source: ground.source };
  }).catch(() => null);
}
