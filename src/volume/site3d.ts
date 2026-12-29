/** Neighbouring buildings (BD TOPO) and ground (LiDAR HD, else RGE ALTI) around a parcel, straight from IGN. */

import type { Roof } from './lod2';
import type { Geometry } from '../data/apicarto';
import type { Frame, Pt } from './frame';
import { polygons } from './frame';
import { overlapArea, pathsArea } from './shape';

export interface Neighbour {
  /** Shape worked out from the LiDAR heights, once ready (lod2.ts). */
  roof?: Roof | null;
  /** Covering declared to the tax office, BD TOPO's code. */
  roofCode?: string | null;
  /** BD TOPO identifier. */
  id?: string;
  ring: Pt[];
  /** Courtyards. */
  holes: Pt[][];
  /** Null when BD TOPO has no height: drawn flat, never guessed. */
  height: number | null;
  groundZ: number;
  /** More than half of it stands on the parcel. */
  onParcel: boolean;
}

/** Finer or changed altitudes on a part of the ground, laid over it. Its lines fall on those of the ground beneath. */
export interface Patch {
  /** West and north sides, size of a cell, cells across and down. */
  x0: number;
  y1: number;
  step: number;
  nx: number;
  ny: number;
  /** At the (nx + 1) × (ny + 1) corners, from the north-west. */
  z: Float32Array;
  /** Where it counts: share of each cell, and the exact outline. Null: everywhere on its square. */
  on: { share: Float32Array; land: Pt[][] } | null;
}
export interface Ground {
  /** n × n altitudes (m NGF), row 0 = north, column 0 = west. */
  z: Float32Array;
  n: number;
  half: number;
  source: string;
  /** The last one that counts at a point gives its altitude. Read through `groundAt`, `groundNear` and `highestOf`, never `z` alone. */
  patches?: Patch[];
}

export interface Site3D {
  neighbours: Neighbour[];
  ground: Ground | null;
}

export const HALF = 200;
/** One altitude every 2.5 m: steps, banks and embankments show. */
const GRID = 161;

/** An answer that never comes must not block a view: after this, the request is dropped and can be asked again. */
const WAIT = 20_000;

function bboxParam(f: Frame, half: number): string {
  const [w, s] = f.toLonLat([-half, -half]);
  const [e, n] = f.toLonLat([half, half]);
  return [s, w, n, e].join(',');
}

export async function fetchNeighbours(f: Frame, parcel: Pt[]): Promise<Neighbour[]> {
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'BDTOPO_V3:batiment',
    OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: '3000',
    PROPERTYNAME: 'cleabs,hauteur,altitude_minimale_sol,materiaux_de_la_toiture,geometrie',
    BBOX: `${bboxParam(f, HALF)},urn:ogc:def:crs:EPSG::4326`,
  });
  const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(WAIT) });
  if (!res.ok) throw new Error(`BD TOPO HTTP ${res.status}`);
  const json = (await res.json()) as {
    features: { geometry: Geometry | null; properties: { cleabs?: string; hauteur: number | null; altitude_minimale_sol: number | null; materiaux_de_la_toiture?: string | null } }[];
  };
  return json.features.flatMap(({ geometry, properties }) =>
    (geometry ? polygons(geometry, f) : []).map(({ ring, holes }) => ({
      id: properties.cleabs,
      ring,
      holes,
      height: properties.hauteur,
      groundZ: properties.altitude_minimale_sol ?? NaN,
      roofCode: properties.materiaux_de_la_toiture,
      onParcel: overlapArea([ring], [parcel]) > 0.5 * pathsArea([ring]),
    })));
}

const LAYERS = [
  ['LiDAR HD', 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G'],
  ['RGE ALTI', 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES'],
];

/** Null when neither service has complete altitudes here. `reach`: half side (m); `grid`: samples per side. */
export async function fetchGround(f: Frame, reach = HALF, grid = GRID): Promise<Ground | null> {
  // Pixels are cells: widen the box by half a cell so that their centres fall on the grid.
  const half = reach + reach / (grid - 1);
  // One wait for both sources: they are the same server.
  const signal = AbortSignal.timeout(WAIT);
  for (const [source, layer] of LAYERS) {
    const q = new URLSearchParams({
      SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: 'EPSG:4326',
      WIDTH: String(grid), HEIGHT: String(grid), FORMAT: 'image/x-bil;bits=32', BBOX: bboxParam(f, half),
    });
    try {
      const res = await fetch(`https://data.geopf.fr/wms-r/wms?${q}`, { signal });
      const buf = await res.arrayBuffer();
      if (!res.ok || buf.byteLength !== grid * grid * 4) continue;
      const z = new Float32Array(buf);
      if (z.every((v) => v > -50 && v < 5000)) return { z, n: grid, half: reach, source };
    } catch { /* next source */ }
  }
  return null;
}

/** Cells of the ground around rings, one more on each side, and how fine they can be cut: 0.5 m up to 120 m wide, then 1.25 m, then as they are. */
export function cellsAround(g: Pick<Ground, 'half' | 'n'>, rings: Pt[][]) {
  const { half } = g;
  const last = g.n - 1;
  const wide = (2 * half) / last;
  const [xs, ys] = [0, 1].map((k) => rings.flat().map((p) => p[k]));
  const hole = {
    c0: Math.max(0, Math.floor((Math.min(...xs) + half) / wide) - 1), c1: Math.min(last, Math.ceil((Math.max(...xs) + half) / wide) + 1),
    r0: Math.max(0, Math.floor((half - Math.max(...ys)) / wide) - 1), r1: Math.min(last, Math.ceil((half - Math.min(...ys)) / wide) + 1),
  };
  const cells = Math.max(hole.c1 - hole.c0, hole.r1 - hole.r0);
  const split = cells * 5 <= 250 ? 5 : cells * 2 <= 250 ? 2 : 1;
  return { hole, split, step: wide / split, nx: (hole.c1 - hole.c0) * split, ny: (hole.r1 - hole.r0) * split, x0: hole.c0 * wide - half, y1: half - hole.r0 * wide };
}

/**
 * The same ground with the parcel read again as finely as IGN has it: LiDAR HD holds an altitude every 0.5 m, RGE ALTI every
 * metre. Over the last cells before its edge it goes back to the ground beneath, so that nothing opens there. The ground
 * itself when IGN does not answer, or when the parcel is too large for finer cells.
 */
export async function withFine(f: Frame, g: Ground, land: Pt[][]): Promise<Ground> {
  const { step, split, nx, ny, x0, y1 } = cellsAround(g, land);
  const layer = LAYERS.find(([source]) => source === g.source)?.[1];
  if (split === 1 || !layer) return g;
  const [w, s] = f.toLonLat([x0 - step / 2, y1 - (ny + 0.5) * step]);
  const [e, n] = f.toLonLat([x0 + (nx + 0.5) * step, y1 + step / 2]);
  const q = new URLSearchParams({
    SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: 'EPSG:4326',
    WIDTH: String(nx + 1), HEIGHT: String(ny + 1), FORMAT: 'image/x-bil;bits=32', BBOX: [s, w, n, e].join(','),
  });
  try {
    const res = await fetch(`https://data.geopf.fr/wms-r/wms?${q}`, { signal: AbortSignal.timeout(WAIT) });
    const buf = await res.arrayBuffer();
    if (!res.ok || buf.byteLength !== 4 * (nx + 1) * (ny + 1)) return g;
    const z = new Float32Array(buf);
    if (!z.every((v) => v > -50 && v < 5000)) return g;
    for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) {
      const edge = Math.min(c, nx - c, r, ny - r) / split;
      if (edge < 1) z[r * (nx + 1) + c] = edge * z[r * (nx + 1) + c] + (1 - edge) * coarseAt(g, x0 + c * step, y1 - r * step);
    }
    return { ...g, patches: [{ x0, y1, step, nx, ny, z, on: null }] };
  } catch {
    return g;
  }
}

const inRing = (x: number, y: number, r: Pt[]): boolean => {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [a, b] = [r[i], r[j]];
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
};
/** The cell of a patch that counts at a point, or -1. */
function cellOf(p: Patch, x: number, y: number): number {
  const [u, v] = [(x - p.x0) / p.step, (p.y1 - y) / p.step];
  if (!(u >= 0 && v >= 0 && u <= p.nx && v <= p.ny)) return -1;
  const i = Math.min(p.ny - 1, Math.floor(v)) * p.nx + Math.min(p.nx - 1, Math.floor(u));
  if (!p.on) return i;
  const s = p.on.share[i];
  if (s <= 0) return -1;
  if (s >= 1 - 1e-6) return i;
  let odd = false;
  for (const r of p.on.land) if (inRing(x, y, r)) odd = !odd;
  return odd ? i : -1;
}
/** Ground altitude at a local point, interpolated between the four nearest samples. */
export function groundAt(g: Ground, [x, y]: Pt): number {
  for (let k = (g.patches?.length ?? 0) - 1; k >= 0; k--) {
    const p = g.patches![k];
    const i = cellOf(p, x, y);
    if (i < 0) continue;
    const [c, r] = [i % p.nx, Math.floor(i / p.nx)];
    const [s, t, a, w] = [(x - p.x0) / p.step - c, (p.y1 - y) / p.step - r, r * (p.nx + 1) + c, p.nx + 1];
    return (p.z[a] * (1 - s) + p.z[a + 1] * s) * (1 - t) + (p.z[a + w] * (1 - s) + p.z[a + w + 1] * s) * t;
  }
  return coarseAt(g, x, y);
}
/** Altitude of a sample nearby: enough to know what hides behind the ground, and quicker. The point must be on the loaded square. */
export function groundNear(g: Ground, x: number, y: number): number {
  for (let k = (g.patches?.length ?? 0) - 1; k >= 0; k--) {
    const p = g.patches![k];
    const i = cellOf(p, x, y);
    if (i >= 0) return p.z[i + Math.floor(i / p.nx)];
  }
  const step = (2 * g.half) / (g.n - 1);
  return g.z[Math.round((g.half - y) / step) * g.n + Math.round((x + g.half) / step)];
}
export const highestOf = (g: Ground): number =>
  [g.z, ...(g.patches ?? []).map((p) => p.z)].reduce((m, l) => l.reduce((a, b) => Math.max(a, b), m), -Infinity);
/** Space between two altitudes on the parcel (m). */
export const spacingOf = (g: Ground): number => g.patches?.[0]?.step ?? (2 * g.half) / (g.n - 1);

function coarseAt(g: Ground, x: number, y: number): number {
  const step = (2 * g.half) / (g.n - 1);
  const c = Math.min(g.n - 1.001, Math.max(0, (x + g.half) / step));
  const r = Math.min(g.n - 1.001, Math.max(0, (g.half - y) / step));
  const i = Math.floor(c);
  const j = Math.floor(r);
  const at = (a: number, b: number) => g.z[b * g.n + a];
  const u = c - i;
  const v = r - j;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}
