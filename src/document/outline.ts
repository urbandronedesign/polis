/** The parcel's own outline for the cover, at a true scale. Pure. */

import type { ParcelDossier } from '../plu/fetch';
import { centroid } from '../data/geometry';
import { makeFrame, polygons, type Pt } from '../volume/frame';

export type Outline = Pt[][];
const STEPS = [100, 200, 250, 500, 1000, 2000, 5000, 10000];

export function outlineOf(d: ParcelDossier): Outline | null {
  try {
    const [lon, lat] = centroid(d.parcel.geometry);
    const rings = polygons(d.parcel.geometry, makeFrame(lon, lat)).flatMap((p) => [p.ring, ...p.holes]);
    return rings.length ? rings : null;
  } catch {
    return null;
  }
}
/** The largest usual scale at which it fits in `w` by `h` millimetres. */
export function fitScaleOf(rings: Outline, w: number, h: number): { svg: string; scale: number; w: number; h: number } | null {
  const xs = rings.flat().map((p) => p[0]);
  const ys = rings.flat().map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = STEPS.find((s) => ((x1 - x0) * 1000) / s <= w - 2 && ((y1 - y0) * 1000) / s <= h - 2);
  if (!scale || !(x1 > x0) || !(y1 > y0)) return null;
  const k = 1000 / scale;
  const [sw, sh] = [(x1 - x0) * k + 2, (y1 - y0) * k + 2];
  const n = (v: number) => String(+v.toFixed(2));
  const d = rings.map((r) => `M${r.map(([x, y]) => `${n((x - x0) * k + 1)} ${n((y1 - y) * k + 1)}`).join('L')}Z`).join('');
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${n(sw)}mm" height="${n(sh)}mm" viewBox="0 0 ${n(sw)} ${n(sh)}" aria-hidden="true"><path d="${d}" fill-rule="evenodd" fill="none" stroke="#000" stroke-width="0.6"/></svg>`, scale, w: sw, h: sh };
}
