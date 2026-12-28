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

export interface Ground {
  /** n × n altitudes (m NGF), row 0 = north, column 0 = west. */
  z: Float32Array;
  n: number;
  half: number;
  source: string;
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

/** Ground altitude at a local point, interpolated between the four nearest samples. */
export function groundAt(g: Ground, [x, y]: Pt): number {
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
