/**
 * Milestone B — assemble the parcel's site data (the rest of the desktop study).
 * Fetches sun (local compute), risks, transport, topography and environment in
 * parallel; each provider fails soft to null so a partial dossier still renders.
 */

import type { ParcelFeature } from '../data/apicarto';
import { centroid } from '../data/geometry';
import { solarProfile, type SolarProfile } from '../data/sun';
import { clayHazardAt, risksForCommune, type RisksResult } from '../data/risks';
import { transitStopsNear, type TransitStop } from '../data/transport';
import { topographyAt, type Topography } from '../data/topography';
import type { HourlyTemp, WindData } from '../data/wind';
import type { Climate, NoStation } from '../data/climate';
import { environmentAt, type Environment } from '../data/environment';

export interface SiteData {
  sun: SolarProfile;
  risks: RisksResult | null;
  /** Null = not retrieved; an empty list = looked, none found. Same for the others. */
  transport: TransitStop[] | null;
  topography: Topography | null;
  environment: Environment | null;
  /** Arrives after the rest: undefined = still loading, null = unavailable. */
  wind?: WindData | null;
  /** Measured at a station; same convention as `wind`. `hourly`: null = not read outside Paris; 'missing' = no answer. */
  climate?: Climate | NoStation | null;
  hourly?: HourlyTemp | 'missing' | null;
}

/** Gather every site section for a parcel. Sun is always present (computed). */
export async function fetchSiteData(parcel: ParcelFeature): Promise<SiteData> {
  const [lon, lat] = centroid(parcel.geometry);
  const sun = solarProfile(lat);

  const [risks, transport, topography, environment] = await Promise.all([
    risksForCommune(parcel.codeInsee)
      .then(async (r) => {
        const clay = await clayHazardAt(lon, lat).catch(() => undefined);
        return clay === undefined ? { ...r, clayUnavailable: true } : clay ? { ...r, clayHazard: clay } : r;
      })
      .catch(() => null),
    transitStopsNear(lon, lat).catch(() => null),
    topographyAt(lon, lat).catch(() => null),
    environmentAt(lon, lat).catch(() => null),
  ]);

  return { sun, risks, transport, topography, environment };
}
