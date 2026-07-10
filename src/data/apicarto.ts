/**
 * IGN API Carto — cadastre (parcel) + GPU (zoning, document, prescriptions, SUP).
 * All free/authoritative and keyless. Proxied through `/api/apicarto` in dev.
 *
 * These return CITED FACTS (Tier A): what we assert comes straight from the GPU,
 * carrying the document/partition so the PLU sheet can show its source.
 */

import { cached } from './cache';
import { centroid, haversineM } from './geometry';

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
const MONTH = 30 * 24 * 60 * 60 * 1000;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API Carto ${res.status} for ${url}`);
  return (await res.json()) as T;
}

function pointGeom(lon: number, lat: number): string {
  return encodeURIComponent(JSON.stringify({ type: 'Point', coordinates: [lon, lat] }));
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

/** Pick the parcel whose centroid is nearest a point (pure — unit-tested). */
export function pickNearest<T extends { geometry: Geometry }>(
  features: T[],
  lon: number,
  lat: number,
): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const f of features) {
    const [cx, cy] = centroid(f.geometry);
    const d = haversineM(lon, lat, cx, cy);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

function toParcel(f: Feature<CadastreParcelProps>): ParcelFeature {
  const p = f.properties;
  return {
    id: `${p.code_insee} ${p.section} ${p.numero}`,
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
  contenance: number; // m² (surface cadastrale)
  nom_com?: string;   // commune name (verified against live API Carto)
}

export interface ParcelFeature {
  id: string; // "<insee> <section> <numero>"
  section: string;
  numero: string;
  codeInsee: string;
  contenanceM2: number;
  geometry: Geometry;
  commune?: string;
}

/**
 * The cadastre parcel at a point. A map click on a rooftop lands inside a
 * parcel; but a *geocoded address* lands on the street centreline (domaine
 * public — no parcel), so if the exact point matches nothing we buffer ~25 m
 * and take the nearest parcel. (Verified against live API Carto.)
 */
export async function parcelAtPoint(lon: number, lat: number): Promise<ParcelFeature | null> {
  return cached(`parcel:${lon.toFixed(6)},${lat.toFixed(6)}`, MONTH, async () => {
    const exact = await getJson<FeatureCollection<CadastreParcelProps>>(
      `${APICARTO}/api/cadastre/parcelle?geom=${pointGeom(lon, lat)}`,
    );
    if (exact.features?.[0]) return toParcel(exact.features[0]);

    // Fallback: point on the road → buffer and pick the nearest parcel.
    const near = await getJson<FeatureCollection<CadastreParcelProps>>(
      `${APICARTO}/api/cadastre/parcelle?geom=${boxGeom(lon, lat, 25)}`,
    );
    const nearest = pickNearest(near.features ?? [], lon, lat);
    return nearest ? toParcel(nearest) : null;
  });
}

// --------------------------------------------------------------------------- //
// GPU (Géoportail de l'urbanisme)
// --------------------------------------------------------------------------- //

export interface GpuZoneProps {
  libelle?: string;
  libelong?: string;
  typezone?: string; // U / AUc / A / N ...
  destdomi?: string;
  partition?: string;
  gpu_doc_id?: string;
  gpu_status?: string;
  datappro?: string; // approval date (YYYYMMDD)
  urlfic?: string; // link to the règlement document
}

export interface GpuZone {
  zoneCode: string | null;
  zoneLabel?: string;
  partition?: string;
  documentId?: string;
  approvalDate?: string;
  reglementUrl?: string;
  raw: GpuZoneProps;
}

function fmtDate(d?: string): string | undefined {
  if (!d || d.length < 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

/** Zoning at a point (Tier-A cited fact). Null zone ⇒ likely RNU / no document. */
export async function zoneAtPoint(lon: number, lat: number): Promise<GpuZone | null> {
  const url = `${APICARTO}/api/gpu/zone-urba?geom=${pointGeom(lon, lat)}`;
  const fc = await cached(`zone:${lon.toFixed(6)},${lat.toFixed(6)}`, MONTH, () =>
    getJson<FeatureCollection<GpuZoneProps>>(url),
  );
  const f = fc.features?.[0];
  if (!f) return null;
  const p = f.properties;
  return {
    zoneCode: p.libelle ?? p.typezone ?? null,
    zoneLabel: p.libelong,
    partition: p.partition,
    documentId: p.gpu_doc_id,
    approvalDate: fmtDate(p.datappro),
    reglementUrl: p.urlfic,
    raw: p,
  };
}

/** Is this commune under the RNU (no local document)? */
export async function municipalityIsRnu(codeInsee: string): Promise<boolean | null> {
  const url = `${APICARTO}/api/gpu/municipality?insee=${encodeURIComponent(codeInsee)}`;
  try {
    const fc = await cached(`muni:${codeInsee}`, MONTH, () =>
      getJson<FeatureCollection<{ is_rnu?: boolean }>>(url),
    );
    const f = fc.features?.[0];
    if (!f) return null;
    return f.properties.is_rnu ?? null;
  } catch {
    return null;
  }
}

/** Surface prescriptions (e.g. EBC, emplacements réservés) intersecting a point. */
export async function prescriptionsAtPoint(lon: number, lat: number): Promise<string[]> {
  const url = `${APICARTO}/api/gpu/prescription-surf?geom=${pointGeom(lon, lat)}`;
  try {
    const fc = await cached(`presc:${lon.toFixed(6)},${lat.toFixed(6)}`, MONTH, () =>
      getJson<FeatureCollection<{ libelle?: string; typepsc?: string }>>(url),
    );
    return (fc.features ?? []).map(
      (f) => f.properties.libelle ?? f.properties.typepsc ?? 'prescription',
    );
  } catch {
    return [];
  }
}

/** Servitudes d'utilité publique (SUP) assiettes intersecting a point. */
export async function servitudesAtPoint(lon: number, lat: number): Promise<string[]> {
  const url = `${APICARTO}/api/gpu/assiette-sup-s?geom=${pointGeom(lon, lat)}`;
  try {
    const fc = await cached(`sup:${lon.toFixed(6)},${lat.toFixed(6)}`, MONTH, () =>
      getJson<FeatureCollection<{ libelle?: string; nomsuplitt?: string }>>(url),
    );
    return (fc.features ?? []).map(
      (f) => f.properties.nomsuplitt ?? f.properties.libelle ?? 'servitude',
    );
  } catch {
    return [];
  }
}
