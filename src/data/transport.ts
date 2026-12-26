/**
 * Nearby public-transport stops via OSM Overpass (keyless). Bus stops, tram and
 * rail stations within a radius, sorted by distance. The "transport" section of
 * the desktop study. `haversineM` is pure + unit-tested.
 */

import { cached } from './cache';
import { haversineM } from './geometry';

// haversineM now lives in geometry.ts (shared with the parcel-nearest fallback);
// re-exported here for callers/tests that import it from this module.
export { haversineM };

// Primary Overpass instance + a fallback mirror (the main one rate-limits).
const OVERPASS_ENDPOINTS = [
  '/api/overpass/api/interpreter',
  '/api/overpass-fallback/api/interpreter',
];

export type StopKind = 'bus' | 'tram' | 'rail' | 'subway' | 'stop';

export interface TransitStop {
  name: string;
  kind: StopKind;
  distanceM: number;
  lon: number;
  lat: number;
}

interface OverpassElement {
  lat: number;
  lon: number;
  tags?: Record<string, string>;
}

export function classify(tags: Record<string, string>): StopKind {
  if (tags.station === 'subway') return 'subway'; // also tagged railway=station
  if (tags.railway === 'station' || tags.railway === 'halt' || tags.train === 'yes') return 'rail';
  if (tags.railway === 'tram_stop' || tags.tram === 'yes') return 'tram';
  if (tags.subway === 'yes') return 'subway';
  if (tags.highway === 'bus_stop' || tags.bus === 'yes') return 'bus';
  return 'stop';
}

/** Transit stops within `radiusM` of a point, nearest first. Throws when no server answers (≠ no stop). */
export async function transitStopsNear(
  lon: number,
  lat: number,
  radiusM = 500,
  limit = 12,
): Promise<TransitStop[]> {
  const q = `[out:json][timeout:25];
(
  node["highway"="bus_stop"](around:${radiusM},${lat},${lon});
  node["railway"="tram_stop"](around:${radiusM},${lat},${lon});
  node["railway"="station"](around:${radiusM},${lat},${lon});
  node["railway"="halt"](around:${radiusM},${lat},${lon});
  node["public_transport"="platform"](around:${radiusM},${lat},${lon});
);
out body;`;

  return cached(
    `transit2:${lon.toFixed(5)},${lat.toFixed(5)},${radiusM}`,
    7 * 24 * 60 * 60 * 1000,
    async () => {
      let json: { elements?: OverpassElement[]; remark?: string } | null = null;
      for (const endpoint of OVERPASS_ENDPOINTS) {
        try {
          const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: q });
          if (!res.ok) continue;
          const answer = (await res.json()) as { elements?: OverpassElement[]; remark?: string };
          // Overpass reports a timeout inside a 200 answer, with an incomplete list.
          if (!answer.elements || /error/i.test(answer.remark ?? '')) continue;
          json = answer;
          break;
        } catch {
          /* try the next mirror */
        }
      }
      if (!json) throw new Error('OpenStreetMap (Overpass) indisponible');
      const stops = json.elements!
        .filter((e) => e.tags)
        .map((e) => ({
          name: e.tags!.name ?? '(sans nom)',
          kind: classify(e.tags!),
          distanceM: Math.round(haversineM(lon, lat, e.lon, e.lat)),
          lon: e.lon,
          lat: e.lat,
        }))
        .sort((a, b) => a.distanceM - b.distanceM);
      // De-dup identical name+kind, nearest kept.
      const seen = new Set<string>();
      const out: TransitStop[] = [];
      for (const s of stops) {
        const key = `${s.name}|${s.kind}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(s);
        if (out.length >= limit) break;
      }
      return out;
    },
  );
}
