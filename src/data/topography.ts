/**
 * Topography — elevation + slope/aspect from IGN RGE ALTI. We sample a small
 * cross (centre + N/S/E/W) and take finite differences; `computeSlope` is pure
 * and unit-tested, the fetch is best-effort (keyless IGN altimetry service).
 */

import { cached } from './cache';

const ALTI =
  '/api/alti/altimetrie/1.0/calcul/alti/rest/elevation.json?resource=ign_rge_alti_wld';

export interface SlopeResult {
  slopePct: number;
  /** Aspect (degrees clockwise from North; direction the slope faces downhill). */
  aspectDeg: number;
}

/** Slope % + aspect from a 4-neighbour elevation cross, spacing in metres. */
export function computeSlope(
  elevN: number,
  elevS: number,
  elevE: number,
  elevW: number,
  spacingM: number,
): SlopeResult {
  const dzdx = (elevE - elevW) / (2 * spacingM); // rise per metre eastward
  const dzdy = (elevN - elevS) / (2 * spacingM); // rise per metre northward
  const slope = Math.sqrt(dzdx * dzdx + dzdy * dzdy);
  // Aspect: downhill direction, clockwise from North.
  let aspect = (Math.atan2(-dzdy, -dzdx) * 180) / Math.PI; // math angle of downhill
  aspect = 90 - aspect; // to compass bearing
  aspect = ((aspect % 360) + 360) % 360;
  return { slopePct: Math.round(slope * 1000) / 10, aspectDeg: Math.round(aspect) };
}

export interface Topography {
  elevationM: number;
  slope: SlopeResult;
}

async function fetchElevations(lons: number[], lats: number[]): Promise<number[]> {
  const url = `${ALTI}&lon=${lons.join('|')}&lat=${lats.join('|')}`;
  const json = await getJson<{ elevations: { z: number }[] }>(url);
  return json.elevations.map((e) => e.z);
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`IGN altimetry ${res.status}`);
  return (await res.json()) as T;
}

/** Elevation + slope/aspect at a point (10 m sampling cross). */
export async function topographyAt(lon: number, lat: number, spacingM = 10): Promise<Topography | null> {
  const dLat = spacingM / 111_320;
  const dLon = spacingM / (111_320 * Math.cos((lat * Math.PI) / 180));
  // Failures are caught outside the cache: a passing outage must not stick for a month.
  return cached(`topo2:${lon.toFixed(6)},${lat.toFixed(6)}`, 30 * 24 * 60 * 60 * 1000, async () => {
    // order: centre, N, S, E, W
    const lons = [lon, lon, lon, lon + dLon, lon - dLon];
    const lats = [lat, lat + dLat, lat - dLat, lat, lat];
    const [z, zN, zS, zE, zW] = await fetchElevations(lons, lats);
    if ([z, zN, zS, zE, zW].some((v) => v === undefined || v < -1000)) return null;
    return {
      elevationM: Math.round(z * 10) / 10,
      slope: computeSlope(zN, zS, zE, zW, spacingM),
    };
  }).catch(() => null);
}
