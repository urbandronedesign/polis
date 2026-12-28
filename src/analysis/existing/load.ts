/**
 * What is published about the buildings standing on the parcel: BD TOPO (IGN), and the BDNB (CSTB) for what the tax files
 * and the energy labels say. Both Licence Ouverte 2.0.
 *
 * The BDNB gives 10,000 requests a month to one internet address, which a school may share: two light questions for a
 * parcel, the first time only, then the answer is kept. (Asked in one, by the list of parcels of each building, its
 * server gives up in Nantes.) It also publishes the companies that own buildings: `FIELDS` names every field asked for,
 * and none is about an owner. Never ask it for everything.
 */

import type { Geometry } from '../../data/apicarto';
import { cached } from '../../data/cache';
import { placing } from '../../dxf/lambert';
import type { Poly } from '../../context/geo';
import { ccw, open, polygons, type Frame, type Pt } from '../../volume/frame';
import { overlapArea, pathsArea } from '../../volume/shape';

const WAIT = 20_000;
const DAY = 24 * 3_600_000;

// --- BD TOPO ------------------------------------------------------------------------

export interface TopoFields {
  cleabs: string;
  nature: string | null;
  usage_1: string | null;
  usage_2: string | null;
  construction_legere: boolean | null;
  etat_de_l_objet: string | null;
  date_d_apparition: string | null;
  nombre_de_logements: number | null;
  nombre_d_etages: number | null;
  materiaux_des_murs: string | null;
  materiaux_de_la_toiture: string | null;
  hauteur: number | null;
  precision_altimetrique: number | null;
  methode_d_acquisition_altimetrique: string | null;
}
const TOPO = ['cleabs', 'nature', 'usage_1', 'usage_2', 'construction_legere', 'etat_de_l_objet', 'date_d_apparition', 'nombre_de_logements', 'nombre_d_etages',
  'materiaux_des_murs', 'materiaux_de_la_toiture', 'hauteur', 'precision_altimetrique', 'methode_d_acquisition_altimetrique', 'geometrie'];

export interface Building {
  id: string;
  topo: TopoFields;
  polys: Poly[];
  /** m² on the ground, courtyards taken out. */
  area: number;
  /** m² of it on the parcel. */
  onParcel: number;
}

export const ringsOf = (polys: Poly[]): Pt[][] => polys.flatMap((p) => [p.ring, ...p.holes]);

/** Half of it on the parcel, or a fifth of the parcel under it: BD TOPO often draws several houses of a block as one. */
export const stands = (area: number, on: number, parcel: number): boolean => on > 0.5 * area || on > 0.2 * parcel;

/** `edge`: buildings that only pass the line of the cadastre by a little; the two plans are not drawn to the same accuracy. */
export async function loadBuildings(frame: Frame, parcel: Poly[]): Promise<{ list: Building[]; edge: number }> {
  const land = ringsOf(parcel);
  const all = land.flat();
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [w, s] = frame.toLonLat([Math.min(...xs) - 2, Math.min(...ys) - 2]);
  const [e, n] = frame.toLonLat([Math.max(...xs) + 2, Math.max(...ys) + 2]);
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'BDTOPO_V3:batiment', OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: '1000',
    PROPERTYNAME: TOPO.join(','), BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326`,
  });
  const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(WAIT) });
  if (!res.ok) throw new Error(`BD TOPO HTTP ${res.status}`);
  const json = (await res.json()) as { features: { geometry: Geometry | null; properties: TopoFields }[] };
  const size = pathsArea(land);
  const list: Building[] = [];
  let edge = 0;
  for (const { geometry, properties } of json.features) {
    if (!geometry || !properties.cleabs) continue;
    const polys = polygons(geometry, frame);
    const area = pathsArea(ringsOf(polys));
    if (!polys.length || area < 0.5) continue;
    const on = overlapArea(ringsOf(polys), land);
    if (stands(area, on, size)) list.push({ id: properties.cleabs, topo: properties, polys, area, onParcel: on });
    else if (on > 1) edge++;
  }
  return { list: list.sort((a, b) => b.onParcel - a.onParcel), edge };
}

// --- BDNB ---------------------------------------------------------------------------

const API = 'https://api.bdnb.io/v1/bdnb/donnees';
/** Rows given in one answer without a key. */
const MOST = 10;

/** One `batiment_groupe`: it may gather several buildings of BD TOPO. */
export interface Group {
  batiment_groupe_id: string;
  annee_construction: number | null;
  annee_construction_dpe: number | null;
  mat_mur_txt: string | null;
  mat_toit_txt: string | null;
  materiaux_structure_mur_exterieur: string | null;
  nb_niveau: number | null;
  nb_log: number | null;
  s_geom_groupe: number | null;
  usage_principal_bdnb_open: string | null;
  classe_bilan_dpe: string | null;
  type_batiment_dpe: string | null;
  date_reception_dpe: string | null;
  fiabilite_cr_adr_niv_1: string | null;
  contient_fictive_geom_groupe: boolean | null;
  geom_groupe: Geometry | null;
}
const FIELDS: (keyof Group)[] = ['batiment_groupe_id', 'annee_construction', 'annee_construction_dpe', 'mat_mur_txt', 'mat_toit_txt', 'materiaux_structure_mur_exterieur', 'nb_niveau', 'nb_log', 's_geom_groupe',
  'usage_principal_bdnb_open', 'classe_bilan_dpe', 'type_batiment_dpe', 'date_reception_dpe', 'fiabilite_cr_adr_niv_1', 'contient_fictive_geom_groupe', 'geom_groupe'];

export interface Groups {
  list: Group[];
  /** Ten rows came: there may be more. */
  cut: boolean;
  /** Day it was asked for, as 2026-12-27: the service does not say which edition it serves. */
  asked: string;
}

async function ask<T>(table: string, query: Record<string, string>): Promise<T[]> {
  const res = await fetch(`${API}/${table}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(WAIT) });
  if (res.status === 429) throw new Error('la limite de questions de la BDNB est atteinte');
  if (!res.ok) throw new Error(`BDNB HTTP ${res.status}`);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows)) throw new Error('réponse de la BDNB illisible');
  return rows as T[];
}

/** `idu`: 14 characters, the arrondissement in it. */
export const loadGroups = (idu: string): Promise<Groups> => cached(`bdnb-parcelle:2:${idu}`, 90 * DAY, async () => {
  const links = await ask<{ batiment_groupe_id: string }>('rel_batiment_groupe_parcelle', { parcelle_id: `eq.${idu}`, select: 'batiment_groupe_id', order: 'batiment_groupe_id' });
  const ids = [...new Set(links.map((l) => l.batiment_groupe_id))].filter((id) => /^[\w-]+$/.test(id));
  const list = ids.length ? await ask<Group>('batiment_groupe_complet', { batiment_groupe_id: `in.(${ids.join(',')})`, select: FIELDS.join(','), order: 'batiment_groupe_id' }) : [];
  return { list, cut: links.length >= MOST, asked: new Date().toLocaleDateString('sv') };
});

/** The outline of a group, Lambert-93, in the metres of the workshop. The grid's own scale (under 1 in 1,000) is left aside. */
export function groupRings(g: Geometry, frame: Frame): Pt[][] {
  const p = placing(frame);
  const [ex, ny] = p.place([0, 0]);
  const t = (p.convergence * Math.PI) / 180;
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const local = ([x, y]: number[]): Pt => {
    const [a, b] = [x - p.origin[0] - ex, y - p.origin[1] - ny];
    return [a * c + b * s, -a * s + b * c];
  };
  const polys = g.type === 'Polygon' ? [g.coordinates as number[][][]] : g.type === 'MultiPolygon' ? (g.coordinates as number[][][][]) : [];
  return polys.flatMap((poly) => poly.map((r) => ccw(open(r.map(local)))).filter((r) => r.length >= 3).map((r, i) => (i ? [...r].reverse() : r)));
}

/** The group that covers most of each building; none when they hardly meet. The two bases share no identifier here. */
export function match(buildings: Building[], groups: Group[], frame: Frame): Map<string, Group> {
  const drawn = groups.flatMap((g) => (g.geom_groupe ? [{ g, rings: groupRings(g.geom_groupe, frame) }] : []));
  const out = new Map<string, Group>();
  for (const b of buildings) {
    const rings = ringsOf(b.polys);
    const best = drawn.map((d) => ({ ...d, on: overlapArea(rings, d.rings) })).sort((x, y) => y.on - x.on)[0];
    if (best && best.on > 0.3 * Math.min(b.area, pathsArea(best.rings))) out.set(b.id, best.g);
  }
  return out;
}
