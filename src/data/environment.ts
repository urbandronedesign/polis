/**
 * Environment/climate — Open-Meteo (keyless). A one-year ERA5 archive window
 * gives annual mean temperature + total precipitation; the air-quality API gives
 * the current European AQI + particulates. Aggregation helpers are pure + tested.
 */

import { cached } from './cache';

export interface ClimateSummary {
  meanTempC: number | null;
  annualPrecipMm: number | null;
  from?: string;
  to?: string;
}

export interface AirQuality {
  europeanAqi: number | null;
  pm25: number | null;
  pm10: number | null;
}

export interface Environment {
  climate: ClimateSummary;
  air: AirQuality;
}

/** Mean of a numeric series, ignoring null/NaN. Pure — unit-tested. */
export function meanIgnoringNull(xs: (number | null)[]): number | null {
  const vals = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

/** Sum of a numeric series, ignoring null/NaN. Pure — unit-tested. */
export function sumIgnoringNull(xs: (number | null)[]): number | null {
  const vals = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
  if (!vals.length) return null;
  return vals.reduce((a, b) => a + b, 0);
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** One-year climate window ending ~5 days ago (ERA5 latency). */
function lastYearWindow(now: Date): { start: string; end: string } {
  const end = new Date(now.getTime() - 6 * 86_400_000);
  const start = new Date(end.getTime() - 365 * 86_400_000);
  return { start: isoDate(start), end: isoDate(end) };
}

async function fetchClimate(lon: number, lat: number, now: Date): Promise<ClimateSummary> {
  const { start, end } = lastYearWindow(now);
  const url =
    `/api/openmeteo-archive/v1/archive?latitude=${lat}&longitude=${lon}` +
    `&start_date=${start}&end_date=${end}` +
    `&daily=temperature_2m_mean,precipitation_sum&timezone=auto`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { meanTempC: null, annualPrecipMm: null };
    const json = (await res.json()) as {
      daily?: { temperature_2m_mean?: (number | null)[]; precipitation_sum?: (number | null)[] };
    };
    const t = meanIgnoringNull(json.daily?.temperature_2m_mean ?? []);
    const p = sumIgnoringNull(json.daily?.precipitation_sum ?? []);
    return {
      meanTempC: t === null ? null : Math.round(t * 10) / 10,
      annualPrecipMm: p === null ? null : Math.round(p),
      from: start,
      to: end,
    };
  } catch {
    return { meanTempC: null, annualPrecipMm: null };
  }
}

async function fetchAir(lon: number, lat: number): Promise<AirQuality> {
  // The centre of the model's own square (0.1°, about 10 km): the same figures as at the parcel, for all the parcels in it.
  const url =
    `/api/openmeteo-air/v1/air-quality?latitude=${lat.toFixed(1)}&longitude=${lon.toFixed(1)}` +
    `&current=european_aqi,pm2_5,pm10`;
  try {
    const res = await fetch(url);
    if (!res.ok) return { europeanAqi: null, pm25: null, pm10: null };
    const json = (await res.json()) as {
      current?: { european_aqi?: number; pm2_5?: number; pm10?: number };
    };
    const c = json.current ?? {};
    return { europeanAqi: c.european_aqi ?? null, pm25: c.pm2_5 ?? null, pm10: c.pm10 ?? null };
  } catch {
    return { europeanAqi: null, pm25: null, pm10: null };
  }
}

/** Climate + air-quality snapshot for a parcel. */
export async function environmentAt(lon: number, lat: number, now = new Date()): Promise<Environment> {
  const key = `${lon.toFixed(4)},${lat.toFixed(4)}`;
  const DAYS = 24 * 60 * 60 * 1000;
  // Each half is kept only when it answered: an outage must not stick for days.
  const kept = async <T extends object>(name: string, fn: () => Promise<T>, none: T): Promise<T> =>
    cached(`${name}:${key}`, 3 * DAYS, async () => {
      const v = await fn();
      if (Object.values(v).every((x) => x === null)) throw new Error('aucune donnée');
      return v;
    }).catch(() => none);
  const [climate, air] = await Promise.all([
    kept('climate2', () => fetchClimate(lon, lat, now), { meanTempC: null, annualPrecipMm: null } as ClimateSummary),
    kept('air2', () => fetchAir(lon, lat), { europeanAqi: null, pm25: null, pm10: null } as AirQuality),
  ]);
  return { climate, air };
}
