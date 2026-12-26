/**
 * Address geocoding via the French BAN (Base Adresse Nationale) on the IGN
 * Géoplateforme. Keyless. Proxied through `/api/geocode` in dev (see vite.config).
 */

import { cached } from './cache';

export interface GeocodeHit {
  label: string;
  lon: number;
  lat: number;
  score: number;
  citycode?: string; // code INSEE
  postcode?: string;
  city?: string;
  context?: string;
  /** housenumber / street / locality / municipality: only the first is a precise place. */
  type?: string;
}

const BASE = '/api/geocode/geocodage/search';

interface BanFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    label: string;
    score: number;
    citycode?: string;
    postcode?: string;
    city?: string;
    context?: string;
    type?: string;
  };
}

export async function geocode(query: string, limit = 6): Promise<GeocodeHit[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `${BASE}?q=${encodeURIComponent(q)}&limit=${limit}&autocomplete=1`;
  return cached(`geocode2:${q}:${limit}`, 7 * 24 * 60 * 60 * 1000, async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`geocode failed: ${res.status}`);
    const json = (await res.json()) as { features?: BanFeature[] };
    return (json.features ?? []).map((f) => ({
      label: f.properties.label,
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      score: f.properties.score,
      citycode: f.properties.citycode,
      postcode: f.properties.postcode,
      city: f.properties.city,
      context: f.properties.context,
      type: f.properties.type,
    }));
  });
}

/** Reverse geocode a clicked point to the nearest address (for labelling). */
export async function reverseGeocode(lon: number, lat: number): Promise<GeocodeHit | null> {
  const url = `/api/geocode/geocodage/reverse?lon=${lon}&lat=${lat}&limit=1`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = (await res.json()) as { features?: BanFeature[] };
  const f = json.features?.[0];
  if (!f) return null;
  return {
    label: f.properties.label,
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
    score: f.properties.score,
    citycode: f.properties.citycode,
    postcode: f.properties.postcode,
    city: f.properties.city,
  };
}
