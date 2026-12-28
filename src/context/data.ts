/**
 * Buildings, streets and water around a point, from IGN's BD TOPO (open licence, no key).
 * Answers are kept in memory while Polis runs; a failed or partial one never is.
 */

import type { Geometry } from '../data/apicarto';
import { polygons, type Frame, type Pt } from '../volume/frame';
import type { Building } from './classes';
import type { Box, Poly } from './geo';

/** `id`: IGN's own (cleabs), the one the 3D view knows its blocks by. */
export interface MapBuilding extends Building { polys: Poly[]; id?: string }
export interface Street { line: Pt[]; width: number | null; nature: string | null; name: string | null }
/** `at`: when IGN answered. */
export type Layer<T> = { ok: true; items: T[]; at: Date } | { ok: false; error: string };
export interface ContextData {
  buildings: Layer<MapBuilding>;
  streets: Layer<Street>;
  water: Layer<Poly>;
}

const PAGE = 5000; // the service's own limit for one answer
export const MOST = 20000;

type Raw = { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };

/** Every feature meeting the box, or an error: a truncated answer would draw false voids. */
export async function wfs(type: string, fields: string, frame: Frame, b: Box): Promise<Raw[]> {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  const out = new Map<string, Raw>();
  for (let start = 0; ; start += PAGE) {
    const q = new URLSearchParams({
      SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `BDTOPO_V3:${type}`,
      OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: String(PAGE), STARTINDEX: String(start), SORTBY: 'cleabs',
      PROPERTYNAME: `cleabs,${fields},geometrie`,
      BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326`,
    });
    const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`l’IGN répond HTTP ${res.status}`);
    const json = (await res.json().catch(() => null)) as { features?: Raw[]; numberMatched?: number } | null;
    if (!Array.isArray(json?.features) || typeof json.numberMatched !== 'number') throw new Error('réponse inattendue de l’IGN');
    if (json.numberMatched > MOST) throw new Error('trop d’objets : choisissez une feuille plus petite ou une échelle plus grande (1:1000)');
    for (const f of json.features) out.set(String(f.properties.cleabs), f);
    if (out.size >= json.numberMatched) return [...out.values()];
    if (!json.features.length || start + PAGE >= json.numberMatched) throw new Error('réponse incomplète de l’IGN');
  }
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Planned buildings are left out: they are not there. */
export const toBuildings = (raw: Raw[], frame: Frame): MapBuilding[] =>
  raw.filter((f) => f.geometry && f.properties.etat_de_l_objet !== 'En projet').map(({ geometry, properties: p }) => ({
    id: str(p.cleabs) ?? undefined, polys: polygons(geometry as Geometry, frame),
    usage1: str(p.usage_1), usage2: str(p.usage_2), height: num(p.hauteur), floors: num(p.nombre_d_etages),
    since: str(p.date_d_apparition), light: p.construction_legere === true,
  }));

/** Tunnels, planned roads and fictive links are left out; bridges stay. */
export const toStreets = (raw: Raw[], frame: Frame): Street[] =>
  raw.filter((f) => f.properties.fictif !== true && f.properties.etat_de_l_objet !== 'En projet' && !(Number(f.properties.position_par_rapport_au_sol) < 0))
    .flatMap(({ geometry: g, properties: p }) => {
      const lines = g?.type === 'LineString' ? [g.coordinates as number[][]] : g?.type === 'MultiLineString' ? (g.coordinates as number[][][]) : [];
      return lines.map((l) => ({
        line: l.map((c) => frame.toLocal(c)), width: num(p.largeur_de_chaussee), nature: str(p.nature),
        name: str(p.nom_voie_ban_gauche) ?? str(p.nom_voie_ban_droite),
      }));
    });

const store = new Map<string, { box: Box; got: Promise<Raw[]>; at: Date }[]>();

async function layer<T>(type: string, fields: string, frame: Frame, b: Box, read: (r: Raw[], f: Frame) => T[]): Promise<Layer<T>> {
  const key = `${type}:${frame.lon0},${frame.lat0}`;
  const kept = store.get(key) ?? [];
  store.set(key, kept);
  let hit = kept.find(({ box: k }) => k.x0 <= b.x0 && k.y0 <= b.y0 && k.x1 >= b.x1 && k.y1 >= b.y1);
  if (!hit) {
    hit = { box: b, got: wfs(type, fields, frame, b), at: new Date() };
    kept.push(hit);
  }
  try {
    return { ok: true, items: read(await hit.got, frame), at: hit.at };
  } catch (e) {
    if (kept.includes(hit)) kept.splice(kept.indexOf(hit), 1);
    const err = e as Error;
    return { ok: false, error: err.name === 'TimeoutError' ? 'l’IGN ne répond pas' : err instanceof TypeError ? 'connexion impossible' : err.message };
  }
}

export async function fetchStreetsAndWater(frame: Frame, b: Box): Promise<Pick<ContextData, 'streets' | 'water'>> {
  const [streets, water] = await Promise.all([
    layer('troncon_de_route', 'nature,largeur_de_chaussee,fictif,position_par_rapport_au_sol,etat_de_l_objet,nom_voie_ban_gauche,nom_voie_ban_droite', frame, b, toStreets),
    layer('surface_hydrographique', 'nature,position_par_rapport_au_sol', frame, b, (raw, f) =>
      raw.filter((r) => r.geometry && !(Number(r.properties.position_par_rapport_au_sol) < 0)).flatMap((r) => polygons(r.geometry as Geometry, f))),
  ]);
  return { streets, water };
}

export async function fetchContext(frame: Frame, view: Box, margin: number): Promise<ContextData> {
  const b = { x0: view.x0 - margin, y0: view.y0 - margin, x1: view.x1 + margin, y1: view.y1 + margin };
  const [buildings, rest] = await Promise.all([
    layer('batiment', 'usage_1,usage_2,hauteur,nombre_d_etages,date_d_apparition,construction_legere,etat_de_l_objet', frame, b, toBuildings),
    fetchStreetsAndWater(frame, b),
  ]);
  return { buildings, ...rest };
}
