/** Cadastral parcels and named streets around the site, from IGN. Kept 30 days, as centimetres: a third of the size. */

import { cached } from '../../data/cache';
import { fetchContext, type MapBuilding, type Street } from '../../context/data';
import type { Geometry } from '../../data/apicarto';
import { open, polygons, type Frame, type Pt } from '../../volume/frame';
import type { Shape } from './walls';

const DAY = 86_400_000;
const PAGE = 5000;

export interface Plot { id: string; ring: Pt[]; holes: Pt[][] }
/** A ring as steps between points, in centimetres. */
type Packed = number[];

export const pack = (r: Pt[]): Packed => {
  let [x, y] = [0, 0];
  return r.flatMap((p) => {
    const [a, b] = [Math.round(p[0] * 100), Math.round(p[1] * 100)];
    const step = [a - x, b - y];
    [x, y] = [a, b];
    return step;
  });
};
export const unpack = (r: Packed): Pt[] => {
  let [x, y] = [0, 0];
  return Array.from({ length: r.length / 2 }, (_, i): Pt => {
    x += r[2 * i];
    y += r[2 * i + 1];
    return [x / 100, y / 100];
  });
};

type Raw = { geometry: Geometry | null; properties: Record<string, unknown> };
/** Every feature meeting the square, or an error: a cut list would open blocks that are closed. */
export async function wfs(type: string, fields: string, sort: string, frame: Frame, half: number): Promise<Raw[]> {
  const [w, s] = frame.toLonLat([-half, -half]);
  const [e, n] = frame.toLonLat([half, half]);
  const out: Raw[] = [];
  for (let start = 0; ; start += PAGE) {
    const q = new URLSearchParams({
      SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: type, OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326',
      COUNT: String(PAGE), STARTINDEX: String(start), SORTBY: sort, PROPERTYNAME: fields, BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326`,
    });
    const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`l’IGN répond HTTP ${res.status}`);
    const j = (await res.json().catch(() => null)) as { features?: Raw[]; numberMatched?: number } | null;
    if (!Array.isArray(j?.features) || typeof j.numberMatched !== 'number') throw new Error('réponse inattendue de l’IGN');
    out.push(...j.features);
    if (out.length >= j.numberMatched) return out;
    if (!j.features.length || out.length >= 20_000) throw new Error('réponse incomplète de l’IGN');
  }
}

/** `half`: half side of the square (m). Parcels cut by the square come whole. */
export async function loadPlots(frame: Frame, half: number): Promise<Plot[]> {
  const kept = await cached(`forme.parcelles1:${frame.lon0.toFixed(6)},${frame.lat0.toFixed(6)},${half}`, 30 * DAY, async () => {
    const raw = await wfs('CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle', 'idu,geom', 'idu', frame, half);
    if (!raw.length) throw new Error('aucune parcelle reçue du cadastre');
    return raw.flatMap((f) => (f.geometry ? polygons(f.geometry, frame) : []).map((p): [string, ...Packed[]] => [String(f.properties.idu ?? ''), pack(p.ring), ...p.holes.map(pack)]));
  });
  return kept.map(([id, ring, ...holes]) => ({ id: id as string, ring: open(unpack(ring as Packed)), holes: (holes as Packed[]).map((h) => open(unpack(h))) }));
}

/** Half side (m) of the ground around the parcel, the same for blocks and streets: one answer serves both. */
export const AROUND = 350;
export interface Drawn { /** Walls and roof. */ solid: Shape[]; /** Canopies, sheds, verandas: « construction légère ». */ light: Shape[] }
/** Buildings as the cadastre draws them: outlines only, no height. */
export async function loadDrawn(frame: Frame): Promise<Drawn> {
  const kept = await cached(`forme.cadastre2:${frame.lon0.toFixed(6)},${frame.lat0.toFixed(6)}`, 30 * DAY, async () => {
    const raw = await wfs('CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment', 'type,geom', 'gid', frame, AROUND);
    if (!raw.length) throw new Error('aucun bâtiment reçu du cadastre');
    return raw.flatMap((f) => (f.geometry ? polygons(f.geometry, frame) : []).map((p): [number, ...Packed[]] => [/légère/i.test(String(f.properties.type ?? '')) ? 1 : 0, pack(p.ring), ...p.holes.map(pack)]));
  });
  const of = (light: number) => kept.filter((k) => k[0] === light).map(([, ring, ...holes]) => ({ ring: open(unpack(ring as Packed)), holes: (holes as Packed[]).map((h) => open(unpack(h))) }));
  return { solid: of(0), light: of(1) };
}

/** The same square as the themes of the model (src/dataviz3d): one answer serves both. */
const SQUARE = 600;
export async function loadTown(frame: Frame): Promise<{ buildings: MapBuilding[]; streets: Street[]; at: Date }> {
  const b = { x0: -SQUARE, y0: -SQUARE, x1: SQUARE, y1: SQUARE };
  const c = await fetchContext(frame, b, 0);
  if (!c.buildings.ok) throw new Error(`bâtiments : ${c.buildings.error}`);
  if (!c.streets.ok) throw new Error(`rues : ${c.streets.error}`);
  return { buildings: c.buildings.items, streets: c.streets.items, at: c.buildings.at };
}

export const why = (e: unknown): string => {
  const x = e as Error;
  return x.name === 'TimeoutError' ? 'le service ne répond pas' : x instanceof TypeError ? 'connexion impossible' : x.message;
};
