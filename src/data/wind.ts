/**
 * Wind roses by season. Paris: hourly measurements of the Montsouris station
 * (Météo-France, open data). Elsewhere: ERA5, a weather model, labelled as such.
 * Checked on 2020-2024: at Montsouris ERA5 agrees on directions (91 % overlap)
 * but reads speeds 18 % too high, so a measurement is preferred where we have one.
 */

import { cached } from './cache';
import { haversineM } from './geometry';

export const SECTORS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
/** Class starts (m/s); under the first one is calm. */
export const SPEEDS = [1, 3, 5, 8];
export const SEASONS = ['Hiver', 'Printemps', 'Été', 'Automne'] as const;

interface Season {
  hours: number;
  /** Under 1 m/s, or no steady direction. */
  calm: number;
  /** Sum of all speeds, calm included. */
  speed: number;
  /** [sector][class] hours. */
  bins: number[][];
  /** Sum of speeds per sector. */
  sectorSpeed: number[];
}

export interface WindData {
  measured: boolean;
  source: string;
  url: string;
  period: string;
  /** From the parcel to the station; absent for the model. */
  distanceKm?: number;
  /** Share of the period's hours with a usable value. */
  complete: number;
  seasons: Season[];
}

export interface Rose {
  hours: number;
  meanMs: number;
  /** % of the time. */
  calm: number;
  sectors: { name: string; share: number; classes: number[]; meanMs: number }[];
}

const emptySeason = (): Season => ({
  hours: 0, calm: 0, speed: 0, bins: SECTORS.map(() => SPEEDS.map(() => 0)), sectorSpeed: SECTORS.map(() => 0),
});
export const emptySeasons = (): Season[] => SEASONS.map(emptySeason);

/** Direction = where the wind comes FROM, in degrees; 0 (calm) and codes above 360 (variable) have none. */
export function addHour(seasons: Season[], month: number, speed: number, direction: number | null): void {
  const s = seasons[Math.floor((month % 12) / 3)];
  s.hours++;
  s.speed += speed;
  if (speed < SPEEDS[0] || direction === null || direction > 360) {
    s.calm++;
    return;
  }
  const k = Math.round(direction / 22.5) % 16;
  s.bins[k][SPEEDS.filter((v) => speed >= v).length - 1]++;
  s.sectorSpeed[k] += speed;
}

/** One season, or the whole year when `season` is null. */
export function roseOf(d: WindData, season: number | null): Rose {
  const parts = season === null ? d.seasons : [d.seasons[season]];
  const sum = (f: (s: Season) => number) => parts.reduce((a, s) => a + f(s), 0);
  const hours = sum((s) => s.hours);
  const pct = (n: number) => (hours ? (100 * n) / hours : 0);
  return {
    hours,
    meanMs: hours ? sum((s) => s.speed) / hours : 0,
    calm: pct(sum((s) => s.calm)),
    sectors: SECTORS.map((name, k) => {
      const classes = SPEEDS.map((_, c) => sum((s) => s.bins[k][c]));
      const n = classes.reduce((a, b) => a + b, 0);
      return { name, share: pct(n), classes: classes.map(pct), meanMs: n ? sum((s) => s.sectorSpeed[k]) / n : 0 };
    }),
  };
}

export const mainSectors = (r: Rose, n = 3) => [...r.sectors].sort((a, b) => b.share - a.share).slice(0, n);

// --- Paris-Montsouris --------------------------------------------------------

const STATION = { id: '75114001', name: 'Paris-Montsouris', lon: 2.337833, lat: 48.821667 };
const CATALOGUE = 'https://www.data.gouv.fr/api/2/datasets/donnees-climatologiques-de-base-horaires/resources/?q=HOR_departement_75&page_size=50';
const PAGE = 'https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires';

/** Reads the hourly CSV line by line; `take` keeps one station and skips values flagged doubtful. */
export function stationReader(station: string, seasons: Season[]): (line: string) => void {
  let col: Record<string, number> | null = null;
  return (line) => {
    const r = line.split(';').map((x) => x.trim());
    if (!col) {
      col = Object.fromEntries(r.map((name, i) => [name, i]));
      if (['NUM_POSTE', 'AAAAMMJJHH', 'FF', 'DD'].some((c) => col![c] === undefined)) throw new Error('colonnes de vent absentes');
      return;
    }
    if (r[col.NUM_POSTE] !== station) return;
    const [ff, dd] = [r[col.FF], r[col.DD]];
    if (!ff || r[col.QFF] === '2' || r[col.QDD] === '2') return;
    // Speed without direction is unusable, unless the wind is calm.
    if (!dd && Number(ff) >= SPEEDS[0]) return;
    addHour(seasons, Number(r[col.AAAAMMJJHH].slice(4, 6)), Number(ff), Number(dd) || null);
  };
}

async function montsouris(): Promise<WindData> {
  const list = await fetch(CATALOGUE);
  if (!list.ok) throw new Error(`data.gouv.fr HTTP ${list.status}`);
  const files = ((await list.json()) as { data: { url: string }[] }).data;
  // The file of the last complete years: H_75_previous-2020-2024.csv.gz
  const hit = files.map((f) => /H_75_previous-(\d{4})-(\d{4})\.csv\.gz$/.exec(f.url)).find(Boolean);
  if (!hit) throw new Error('fichier horaire introuvable');
  const res = await fetch(hit.input);
  if (!res.ok || !res.body) throw new Error(`Météo-France HTTP ${res.status}`);
  const seasons = emptySeasons();
  const take = stationReader(STATION.id, seasons);
  const text = res.body.pipeThrough(new DecompressionStream('gzip') as ReadableWritablePair<Uint8Array, Uint8Array>).getReader();
  const decoder = new TextDecoder('latin1');
  let rest = '';
  for (;;) {
    const { value, done } = await text.read();
    const lines = (rest + (value ? decoder.decode(value, { stream: true }) : '')).split('\n');
    rest = done ? '' : lines.pop()!;
    for (const l of lines) if (l.startsWith(STATION.id) || l.startsWith('NUM_POSTE')) take(l);
    if (done) break;
  }
  const [from, to] = [Number(hit[1]), Number(hit[2])];
  return {
    measured: true, seasons, period: `${from}-${to}`, url: PAGE,
    source: `Météo-France, station ${STATION.name}, mesures horaires`,
    complete: seasons.reduce((a, s) => a + s.hours, 0) / ((Date.UTC(to + 1, 0) - Date.UTC(from, 0)) / 3_600_000),
  };
}

// --- ERA5 --------------------------------------------------------------------

async function era5(lon: number, lat: number, now: Date): Promise<WindData> {
  const to = now.getUTCFullYear() - 1;
  const from = to - 4;
  const q = new URLSearchParams({
    latitude: String(lat), longitude: String(lon), start_date: `${from}-01-01`, end_date: `${to}-12-31`,
    hourly: 'wind_speed_10m,wind_direction_10m', wind_speed_unit: 'ms', timezone: 'GMT', models: 'era5',
  });
  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${q}`);
  if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
  const { hourly: h } = (await res.json()) as {
    hourly: { time: string[]; wind_speed_10m: (number | null)[]; wind_direction_10m: (number | null)[] };
  };
  const seasons = emptySeasons();
  let used = 0;
  h.time.forEach((t, i) => {
    const v = h.wind_speed_10m[i];
    const d = h.wind_direction_10m[i];
    if (v === null || d === null) return;
    // Here 0° is a real north wind, not calm.
    addHour(seasons, Number(t.slice(5, 7)), v, d);
    used++;
  });
  if (!used) throw new Error('aucune donnée de vent');
  return {
    measured: false, seasons, period: `${from}-${to}`, url: 'https://open-meteo.com/en/docs/historical-weather-api',
    source: 'ERA5 via Open-Meteo, modèle météo (maille d’environ 25 km)', complete: used / h.time.length,
  };
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
/** Under this share of usable hours a station rose would be biased. */
const MIN_COMPLETE = 0.9;

export async function windAt(codeInsee: string, lon: number, lat: number, now = new Date()): Promise<WindData> {
  if (codeInsee.startsWith('75')) {
    try {
      const d = await cached('wind-montsouris', MONTH, async () => {
        const w = await montsouris();
        if (w.complete < MIN_COMPLETE) throw new Error('station incomplète');
        return w;
      });
      return { ...d, distanceKm: haversineM(lon, lat, STATION.lon, STATION.lat) / 1000 };
    } catch { /* the model below, labelled as a model */ }
  }
  // Rounded: far finer than the model's grid, and shared by every parcel around.
  const [x, y] = [lon, lat].map((v) => Math.round(v * 10) / 10);
  return cached(`wind-era5:${x},${y}`, MONTH, () => era5(x, y, now));
}
