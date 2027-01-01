/**
 * IGN API Carto — cadastre (parcel) + GPU (zoning, document, prescriptions, SUP).
 * All free/authoritative and keyless. Proxied through `/api/apicarto` in dev.
 *
 * These return CITED FACTS (Tier A): what we assert comes straight from the GPU,
 * carrying the document/partition so the PLU sheet can show its source.
 */

import { mendAccents } from './accents';
import { cached } from './cache';
import { containsPoint, coveredShare, distanceToM } from './geometry';

// --- minimal GeoJSON typing (avoids an extra dependency) ---
export type Position = [number, number];
export interface Geometry {
  type: 'Point' | 'Polygon' | 'MultiPolygon';
  coordinates: unknown;
}
export interface Feature<P = Record<string, unknown>> {
  type: 'Feature';
  geometry: Geometry;
  properties: P;
}
export interface FeatureCollection<P = Record<string, unknown>> {
  type: 'FeatureCollection';
  features: Feature<P>[];
}

const APICARTO = '/api/apicarto';
const DAY = 24 * 60 * 60 * 1000;
const MONTH = 30 * DAY;

/**
 * Query a layer. Anything but a feature list throws, so that "the API failed"
 * can never be read as "nothing applies here".
 */
async function getFeatures<P>(url: string, init?: RequestInit): Promise<Feature<P>[]> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`API Carto ${res.status} (${url.split('?')[0].replace(APICARTO, '')})`);
  const fc = (await res.json()) as Partial<FeatureCollection<P>> & { numberMatched?: number };
  if (!Array.isArray(fc.features)) throw new Error('API Carto : réponse inattendue');
  if (typeof fc.numberMatched === 'number' && fc.numberMatched > fc.features.length) throw new Error('API Carto : réponse incomplète');
  return fc.features;
}

/** Features of a GPU layer meeting a geometry. POST: a detailed parcel overflows a GET URL (414). */
export function gpuFeatures<P>(layer: string, geom: Geometry): Promise<Feature<P>[]> {
  return getFeatures<P>(`${APICARTO}/api/gpu/${layer}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ geom }),
  });
}

/** A small square polygon (~radius m) centred on a point, for the buffer query. */
function boxGeom(lon: number, lat: number, radiusM: number): string {
  const dLat = radiusM / 111_320;
  const dLon = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring = [
    [lon - dLon, lat - dLat],
    [lon + dLon, lat - dLat],
    [lon + dLon, lat + dLat],
    [lon - dLon, lat + dLat],
    [lon - dLon, lat - dLat],
  ];
  return encodeURIComponent(JSON.stringify({ type: 'Polygon', coordinates: [ring] }));
}

/** Pick the parcel whose outline is nearest a point (pure — unit-tested). */
export function pickNearest<T extends { geometry: Geometry }>(
  features: T[],
  lon: number,
  lat: number,
): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const f of features) {
    const d = distanceToM(f.geometry, lon, lat);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

/**
 * "<insee> <section> <numero>", plus what makes it unique: sections restart in
 * each arrondissement (Lyon has six "BH 0034") and in each absorbed commune.
 */
function parcelId(p: CadastreParcelProps): string {
  const arr = p.code_arr && p.code_arr !== '000' ? p.code_dep + p.code_arr : p.code_insee;
  const absorbed = p.com_abs && p.com_abs !== '000' ? `${p.com_abs} ` : '';
  return `${arr} ${absorbed}${p.section} ${p.numero}`;
}

function toParcel(f: Feature<CadastreParcelProps>): ParcelFeature {
  const p = f.properties;
  return {
    id: parcelId(p),
    idu: p.idu,
    section: p.section,
    numero: p.numero,
    codeInsee: p.code_insee,
    contenanceM2: p.contenance,
    geometry: f.geometry,
    commune: p.nom_com,
  };
}

// --------------------------------------------------------------------------- //
// Cadastre
// --------------------------------------------------------------------------- //

export interface CadastreParcelProps {
  numero: string;
  section: string;
  code_insee: string;
  code_dep: string;
  code_com: string;
  code_arr?: string; // arrondissement ("383" = Lyon 3e), "000" when none
  com_abs?: string; // absorbed commune, "000" when none
  idu?: string; // national parcel identifier
  contenance: number; // m² (surface cadastrale)
  nom_com?: string;   // commune name (verified against live API Carto)
}

export interface ParcelFeature {
  id: string; // "<insee or arrondissement> [<absorbed commune>] <section> <numero>"
  idu?: string;
  section: string;
  numero: string;
  codeInsee: string;
  contenanceM2: number;
  geometry: Geometry;
  commune?: string;
  /** Set when the point was on no parcel (street): metres to this, the nearest one. */
  distanceM?: number;
}

/**
 * The cadastre parcel at a point. A map click on a rooftop lands inside a
 * parcel; but a *geocoded address* lands on the street centreline (domaine
 * public — no parcel), so if the exact point matches nothing we buffer ~25 m
 * and take the nearest parcel. (Verified against live API Carto.)
 */
export async function parcelAtPoint(lon: number, lat: number): Promise<ParcelFeature | null> {
  return cached(`parcel2:${lon.toFixed(6)},${lat.toFixed(6)}`, MONTH, async () => {
    // Everything within 25 m, in one question: the parcel under the point if there is one, else the nearest.
    const near = await getFeatures<CadastreParcelProps>(
      `${APICARTO}/api/cadastre/parcelle?geom=${boxGeom(lon, lat, 25)}`,
    );
    const exact = near.find((f) => containsPoint(f.geometry, lon, lat));
    if (exact) return toParcel(exact);
    const nearest = pickNearest(near, lon, lat);
    if (!nearest) return null;
    return { ...toParcel(nearest), distanceM: distanceToM(nearest.geometry, lon, lat) };
  });
}

/** Paris, Lyon and Marseille: the number holds the arrondissement, the service wants the city and the arrondissement. */
const CITY: [RegExp, string][] = [[/^75(1\d\d)$/, '75056'], [/^69(38\d)$/, '69123'], [/^13(2\d\d)$/, '13055']];
/** The question for a parcel known by its number (`ParcelFeature.id`); null when it is not one. */
export function cadastreQuery(id: string): string | null {
  const m = /^(\d[\dAB]\d{3})(?: (\d{3}))? ([\dA-Z]{1,2}) (\d{4})$/.exec(id);
  if (!m) return null;
  const [, insee, absorbed, section, numero] = m;
  const city = CITY.find(([r]) => r.test(insee));
  return `${city ? `code_insee=${city[1]}&code_arr=${city[0].exec(insee)![1]}` : `code_insee=${insee}`}${absorbed ? `&com_abs=${absorbed}` : ''}&section=${section}&numero=${numero}`;
}
export async function parcelByNumber(id: string): Promise<ParcelFeature | null> {
  const q = cadastreQuery(id);
  if (!q) return null;
  return cached(`parcelno:${id}`, MONTH, async () => (await getFeatures<CadastreParcelProps>(`${APICARTO}/api/cadastre/parcelle?${q}`)).map(toParcel).find((p) => p.id === id) ?? null);
}

// --------------------------------------------------------------------------- //
// GPU (Géoportail de l'urbanisme)
//
// Always queried with the parcel polygon: a geocoded address sits on the street,
// where the zone can differ, and a parcel can straddle several zones.
// Cached a day only: documents are replaced under a new gpu_doc_id.
// --------------------------------------------------------------------------- //

/** Below both, an overlap is a drawing mismatch between cadastre and GPU, not a zone. */
const LIMIT_SHARE = 0.01;
const LIMIT_M2 = 10;

/** Part of the parcel under some geometries. */
export interface Coverage {
  /** 0..1 */
  share: number;
  /** True when it only touches the parcel's limit. */
  limitOnly: boolean;
}

function coverage(parcel: ParcelFeature, covers: Geometry[]): Coverage {
  const share = coveredShare(parcel.geometry, covers);
  return { share, limitOnly: share < LIMIT_SHARE && share * parcel.contenanceM2 < LIMIT_M2 };
}

function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const k = key(item);
    groups.set(k, [...(groups.get(k) ?? []), item]);
  }
  return [...groups.values()];
}

export interface GpuZoneProps {
  libelle?: string;
  libelong?: string | null;
  typezone?: string; // U / AUc / A / N ... (absent on carte communale sectors)
  partition?: string;
  gpu_doc_id?: string;
  datappro?: string | null; // approval date (YYYYMMDD); null on every live document sampled
  idurba?: string; // "<siren/insee>_<type>_<date of the last procedure>"
  nomfic?: string | null; // official file, maybe with a "#zone" fragment
  urlfic?: string | null; // free text: empty, a home page, a bare file name…
}

export interface GpuZone extends Coverage {
  zoneCode: string | null;
  zoneLabel?: string;
  partition?: string;
  documentId?: string;
  approvalDate?: string;
  /** Official file of the zone, on the GPU's own storage when it can be built. */
  reglementUrl?: string;
  /** True for the zone under the point asked for. */
  atPoint: boolean;
  raw: GpuZoneProps;
}

function fmtDate(d?: string | null): string | undefined {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(d ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined;
}

/** Direct link to a document's file (works while the GPU site itself is down). */
export function gpuFileUrl(p: GpuZoneProps): string | undefined {
  const [file, fragment] = (p.nomfic ?? '').split('#');
  if (file && p.partition && p.gpu_doc_id) {
    const path = [p.partition, p.gpu_doc_id, file].map(encodeURIComponent).join('/');
    const url = `https://data.geopf.fr/annexes/gpu/documents/${path}`;
    return fragment ? `${url}#${encodeURIComponent(fragment)}` : url;
  }
  return /^https?:\/\//i.test(p.urlfic ?? '') ? p.urlfic! : undefined;
}

/**
 * Every zone meeting the parcel (Tier-A cited facts), the governing one first:
 * the zone under the point when it is on the parcel, else the largest share.
 * Falls back to carte communale sectors, which live in their own layer.
 * Empty ⇒ RNU, or a gap in the GPU.
 */
export async function zonesForParcel(
  parcel: ParcelFeature,
  lon: number,
  lat: number,
): Promise<GpuZone[]> {
  return cached(`zones:${parcel.idu ?? parcel.id}:${lon.toFixed(6)},${lat.toFixed(6)}`, DAY, async () => {
    let features = await gpuFeatures<GpuZoneProps>('zone-urba', parcel.geometry);
    if (!features.length) features = await gpuFeatures<GpuZoneProps>('secteur-cc', parcel.geometry);
    const onParcel = containsPoint(parcel.geometry, lon, lat);

    return groupBy(features, (f) => `${f.properties.gpu_doc_id}|${f.properties.libelle}`)
      .map((group): GpuZone => {
        const p = group[0].properties;
        const cover = coverage(parcel, group.map((f) => f.geometry));
        return {
          ...cover,
          zoneCode: p.libelle || null,
          zoneLabel: p.libelong || undefined,
          partition: p.partition,
          documentId: p.gpu_doc_id,
          approvalDate: fmtDate(p.datappro),
          reglementUrl: gpuFileUrl(p),
          atPoint: onParcel && !cover.limitOnly && group.some((f) => containsPoint(f.geometry, lon, lat)),
          raw: p,
        };
      })
      .sort((a, b) => Number(b.atPoint) - Number(a.atPoint) || b.share - a.share);
  });
}

export interface GpuDocument {
  id: string;
  type: string; // du_type: PLU / PLUi / CC / PSMV / POS
  title?: string;
}

/** The urban-planning documents covering the parcel. */
export async function documentsForParcel(parcel: ParcelFeature): Promise<GpuDocument[]> {
  return cached(`docs:${parcel.idu ?? parcel.id}`, DAY, async () => {
    const features = await gpuFeatures<{ gpu_doc_id: string; du_type: string; grid_title?: string }>(
      'document',
      parcel.geometry,
    );
    return features.map(({ properties: p }) => ({ id: p.gpu_doc_id, type: p.du_type, title: p.grid_title }));
  });
}

/** Is this commune under the RNU? Null when the GPU does not know it; throws when the API fails. */
export async function municipalityIsRnu(codeInsee: string): Promise<boolean | null> {
  const url = `${APICARTO}/api/gpu/municipality?insee=${encodeURIComponent(codeInsee)}`;
  return cached(`muni2:${codeInsee}`, DAY, async () => {
    const [f] = await getFeatures<{ is_rnu?: boolean }>(url);
    return f?.properties.is_rnu ?? null;
  });
}

/** What applies to the parcel, and the layers that could not be read. */
export interface LayerFacts {
  items: string[];
  failed: string[];
  /** The same texts with their official type code (CNIG `typepsc`), when the layer has one. */
  typed?: { type: string; text: string }[];
}

/** Read the surface / line / point layers of one theme, each failing on its own. */
async function readLayers<P>(
  key: string,
  parcel: ParcelFeature,
  layers: { layer: string; name: string; surface?: boolean }[],
  label: (p: P) => string,
  typeOf: (p: P) => string = () => '',
): Promise<LayerFacts> {
  const perLayer = await Promise.all(
    layers.map(async ({ layer, name, surface }) => {
      try {
        const items = await cached(`${key}:${layer}:${parcel.idu ?? parcel.id}`, DAY, async () => {
          const features = await gpuFeatures<P>(layer, parcel.geometry);
          return groupBy(features, (f) => `${typeOf(f.properties)}|${label(f.properties)}`).map((group) => {
            const type = typeOf(group[0].properties);
            const text = label(group[0].properties);
            if (!surface) return { type, text };
            const { share, limitOnly } = coverage(parcel, group.map((f) => f.geometry));
            if (limitOnly) return { type, text: `${text} — en limite de parcelle` };
            return { type, text: share > 0.99 ? text : `${text} — ${formatShare(share)} de la parcelle` };
          });
        });
        return { items, failed: [] };
      } catch {
        return { items: [], failed: [name] };
      }
    }),
  );
  const typed = perLayer.flatMap((l) => l.items);
  return {
    items: [...new Set(typed.map((x) => x.text))],
    typed: typed.filter((x) => x.type),
    failed: perLayer.flatMap((l) => l.failed),
  };
}

export function formatShare(share: number): string {
  return share < 0.01 ? '< 1 %' : `${Math.round(share * 100)} %`;
}

export interface PrescriptionProps { libelle?: string; txt?: string | null; typepsc?: string }
export function prescriptionLabel({ libelle: sent, txt: value, typepsc }: PrescriptionProps): string {
  const [libelle, txt] = [sent && mendAccents(sent), value && mendAccents(value)];
  const name = libelle?.replace(/\s+/g, ' ').trim() || `prescription type ${typepsc ?? '?'}`;
  // `txt` often holds the value itself: "Hauteur" + "Secteur C4", "R+1+C".
  return txt && !name.endsWith(txt) ? `${name} (${txt})` : name;
}
export interface ServitudeProps { suptype?: string; nomsuplitt?: string | null; typeass?: string | null }
export const servitudeLabel = ({ suptype, nomsuplitt, typeass }: ServitudeProps): string =>
  mendAccents([suptype?.toUpperCase(), nomsuplitt?.replace(/_/g, ' '), typeass].filter(Boolean).join(' · ')) || 'servitude';

/** Prescriptions (EBC, emplacements réservés, hauteurs…) of every geometry type. */
export function prescriptionsForParcel(parcel: ParcelFeature): Promise<LayerFacts> {
  return readLayers<PrescriptionProps>(
    'presc3',
    parcel,
    [
      { layer: 'prescription-surf', name: 'surfaciques', surface: true },
      { layer: 'prescription-lin', name: 'linéaires' },
      { layer: 'prescription-pct', name: 'ponctuelles' },
    ],
    prescriptionLabel,
    ({ typepsc }) => typepsc ?? '',
  );
}

/** Servitudes d'utilité publique (SUP) whose assiette meets the parcel. */
export function servitudesForParcel(parcel: ParcelFeature): Promise<LayerFacts> {
  return readLayers<ServitudeProps>(
    'sup3',
    parcel,
    [
      { layer: 'assiette-sup-s', name: 'surfaciques', surface: true },
      { layer: 'assiette-sup-l', name: 'linéaires' },
      { layer: 'assiette-sup-p', name: 'ponctuelles' },
    ],
    servitudeLabel,
  );
}
