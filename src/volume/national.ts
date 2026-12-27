/**
 * Heights on France's own grid. IGN stores the LiDAR surface in Lambert-93, one cell every half metre; asked for in
 * degrees around a parcel, cells are doubled or lost, and other ones for every parcel. Read as stored, a building has the
 * same heights, and so the same roof, whichever parcel it is seen from.
 */

import { toLambert93 } from '../dxf/lambert';
import { ccw, makeFrame, type Pt } from './frame';
import { clipToBoard, reconstruct, type Footprint, type P3, type Roof } from './lod2';
import { HALF, type Ground } from './site3d';

/** Cells and posts per side; metres. Wide enough for the 400 m square however it is turned (6° at most in France). */
const [SIDE, POSTS, WIDE] = [960, 193, 480];
/** Cells are centred on multiples of half a metre. */
const OFF = 0.25;

/** Heights and soil around a parcel. `x`, `y`: Lambert-93 of the south-west corner, multiples of 5 m: in between, the service reads the soil differently. */
export interface National { lon0: number; lat0: number; x: number; y: number; z: Float32Array; soil: Float32Array }

export const NATIONAL_SOURCE = 'IGN LiDAR HD (MNS 0,5 m, mailles d’origine en Lambert-93) et BD TOPO';

/** The two images to ask for, heights then soil; null away from mainland France and Corsica, where this grid is not used. */
export function nationalImages(lon0: number, lat0: number): { x: number; y: number; images: { url: string; cells: number }[] } | null {
  if (lon0 < -5.5 || lon0 > 10 || lat0 < 41 || lat0 > 51.5) return null;
  const [x, y] = toLambert93([lon0, lat0]).map((v) => Math.round(v / 5) * 5 - WIDE / 2);
  const image = (layer: string, n: number, edge: number) => ({
    cells: n * n,
    url: `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({
      SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: `IGNF_LIDAR-HD_${layer}_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`, STYLES: '', CRS: 'EPSG:2154',
      WIDTH: String(n), HEIGHT: String(n), FORMAT: 'image/x-bil;bits=32', BBOX: [x - edge, y - edge, x - edge + n * edge * 2, y - edge + n * edge * 2].join(','),
    })}`,
  });
  return { x, y, images: [image('MNS', SIDE, OFF), image('MNT', POSTS, 1.25)] };
}

/** A building worked out on the national grid, and brought back to the parcel's frame. */
export function nationalRoof(whole: Footprint, n: National): Roof {
  const f = makeFrame(n.lon0, n.lat0);
  const rings = clipToBoard([ccw(whole.ring), ...whole.holes.map((h) => [...ccw(h)].reverse())], HALF);
  if (!rings.length) return reconstruct(whole, null, null);
  const b = { ...whole, ring: rings[0], holes: rings.slice(1) };
  // BD TOPO gives eight decimals: back to them, so that every parcel starts from the same digits.
  const deg = (v: number) => Math.round(v * 1e8) / 1e8;
  const flat = (r: Pt[]) => r.map((p) => { const [lon, lat] = f.toLonLat(p); return toLambert93([deg(lon), deg(lat)]); });
  const ring = flat(b.ring);
  const mid = (v: number[]) => Math.round((Math.min(...v) + Math.max(...v)) / 5) * 2.5;
  const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  const [mx, my] = [mid(xs), mid(ys)];
  const half = Math.ceil((Math.max(...xs.map((v) => Math.abs(v - mx)), ...ys.map((v) => Math.abs(v - my))) + 6) / 2.5) * 2.5;
  const cut = (from: Float32Array, side: number, step: number, count: number) => {
    const out = new Float32Array(count * count);
    const [c0, r0] = [Math.round((mx - half - n.x) / step), Math.round((n.y + WIDE - my - half) / step)];
    const lim = (v: number) => Math.max(0, Math.min(side - 1, v));
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) out[r * count + c] = from[lim(r0 + r) * side + lim(c0 + c)];
    return out;
  };
  const [cells, posts] = [4 * half, (2 * half) / 2.5 + 1];
  const mm = (v: number) => Math.round(v * 1000) / 1000;
  const own = (r: Pt[]): Pt[] => r.map(([x, y]) => [mm(x - mx + OFF), mm(y - my + OFF)]);
  const ground: Ground = { z: cut(n.soil, POSTS, 2.5, posts), n: posts, half, source: '' };
  const roof = reconstruct({ ...b, ring: own(ring), holes: b.holes.map((h) => own(flat(h))) }, { z: cut(n.z, SIDE, 0.5, cells), n: cells, half }, ground);
  // Back to true metres and true north: Lambert-93 is turned, and up to two thousandths too long or too short.
  const foot: Pt = [b.ring[0][0], b.ring[0][1]];
  const [o, e, u] = [[0, 0], [100, 0], [0, 100]].map(([x, y]) => toLambert93(f.toLonLat([foot[0] + x, foot[1] + y])));
  const [ex, ey, ux, uy] = [(e[0] - o[0]) / 100, (e[1] - o[1]) / 100, (u[0] - o[0]) / 100, (u[1] - o[1]) / 100];
  const det = ex * uy - ey * ux;
  const turn = (Math.atan2(ey, ex) * 180) / Math.PI;
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  const back = (r: P3[]) => r.map(([x, y, z]): P3 => {
    const [p, q] = [x - OFF + mx - o[0], y - OFF + my - o[1]];
    return [r4(foot[0] + (p * uy - q * ux) / det), r4(foot[1] + (q * ex - p * ey) / det), z];
  });
  return { ...roof, source: roof.method === 'bloc' ? roof.source : NATIONAL_SOURCE, faces: roof.faces.map((q) => ({ ...q, ring: back(q.ring), ...(q.holes ? { holes: q.holes.map(back) } : {}), azimuth: q.azimuth === null ? null : Math.round(q.azimuth + turn + 360) % 360 })) };
}
