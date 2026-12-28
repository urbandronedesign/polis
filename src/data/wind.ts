/**
 * Wind roses by season. Paris: hourly measurements of the Montsouris station
 * (Météo-France, open data). Elsewhere: ERA5, a weather model, labelled as such.
 * Checked on 2020-2024: at Montsouris ERA5 agrees on directions (91 % overlap)
 * but reads speeds 18 % too high, so a measurement is preferred where we have one.
 */

import { cached } from './cache';
import { haversineM } from './geometry';
import { eachLine, filesOf, pageOf } from './meteofrance';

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

/** Mean temperature by month and hour of the day, in legal time (what a clock in Paris shows). */
export interface HourlyTemp {
  period: string;
  /** [month][hour] in °C; null where too few hours were measured. */
  mean: (number | null)[][];
}

/** Hours to add to UTC: 2 from the last Sunday of March to the last Sunday of October (01:00 UTC), else 1. */
export function parisOffset(year: number, month: number, day: number, hour: number): 1 | 2 {
  if (month < 3 || month > 10) return 1;
  if (month > 3 && month < 10) return 2;
  const lastSunday = 31 - new Date(Date.UTC(year, month - 1, 31)).getUTCDay();
  const after = day > lastSunday || (day === lastSunday && hour >= 1);
  return after === (month === 3) ? 2 : 1;
}

/** Same lines as `stationReader`: one download gives the wind and the temperatures. */
export function tempReader(station: string): { take: (line: string) => void; mean: (from: number, to: number) => (number | null)[][] } {
  let col: Record<string, number> | null = null;
  const sum = Array.from({ length: 12 }, () => new Array<number>(24).fill(0));
  const n = Array.from({ length: 12 }, () => new Array<number>(24).fill(0));
  return {
    take(line) {
      const r = line.split(';').map((x) => x.trim());
      if (!col) {
        col = Object.fromEntries(r.map((name, i) => [name, i]));
        return;
      }
      const t = r[col.T];
      if (r[col.NUM_POSTE] !== station || !t || !Number.isFinite(Number(t)) || r[col.QT] === '2') return;
      const d = r[col.AAAAMMJJHH];
      const [y, m, day, h] = [d.slice(0, 4), d.slice(4, 6), d.slice(6, 8), d.slice(8, 10)].map(Number);
      const local = new Date(Date.UTC(y, m - 1, day, h + parisOffset(y, m, day, h)));
      sum[local.getUTCMonth()][local.getUTCHours()] += Number(t);
      n[local.getUTCMonth()][local.getUTCHours()]++;
    },
    mean: (from, to) => sum.map((row, m) => row.map((s, h) => {
      let days = 0;
      for (let y = from; y <= to; y++) days += new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      return n[m][h] >= MIN_COMPLETE * days ? Math.round((s / n[m][h]) * 10) / 10 : null;
    })),
  };
}

interface Hourly { wind: WindData; temp: HourlyTemp }

async function readMontsouris(): Promise<Hourly> {
  // The file of the last complete years: H_75_previous-2020-2024.csv.gz
  const hit = (await filesOf('HOR', '75')).map((u) => /H_75_previous-(\d{4})-(\d{4})\.csv\.gz$/.exec(u)).find(Boolean);
  if (!hit) throw new Error('fichier horaire introuvable');
  const seasons = emptySeasons();
  const take = stationReader(STATION.id, seasons);
  const temp = tempReader(STATION.id);
  await eachLine(hit.input, (l) => {
    if (!l.startsWith(STATION.id) && !l.startsWith('NUM_POSTE')) return;
    take(l);
    temp.take(l);
  }, STATION.id);
  const [from, to] = [Number(hit[1]), Number(hit[2])];
  const wind: WindData = {
    measured: true, seasons, period: `${from}-${to}`, url: pageOf('HOR'),
    source: `Météo-France, station ${STATION.name}, mesures horaires`,
    complete: seasons.reduce((a, s) => a + s.hours, 0) / ((Date.UTC(to + 1, 0) - Date.UTC(from, 0)) / 3_600_000),
  };
  if (wind.complete < MIN_COMPLETE) throw new Error('station incomplète');
  return { wind, temp: { period: `${from}-${to}`, mean: temp.mean(from, to) } };
}

let reading: Promise<Hourly> | null = null;
/** The 9 MB file is read once, whoever asks first; a failure is forgotten at once. */
function montsouris(): Promise<Hourly> {
  return (reading ??= cached('montsouris-horaire', MONTH, readMontsouris).finally(() => { reading = null; }));
}

/** Paris only: elsewhere the hourly file weighs 20 to 80 MB, so it is not read. Null = not in Paris. */
export async function hourlyTempAt(codeInsee: string): Promise<HourlyTemp | null> {
  return codeInsee.startsWith('75') ? (await montsouris()).temp : null;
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
      const d = (await montsouris()).wind;
      return { ...d, distanceKm: haversineM(lon, lat, STATION.lon, STATION.lat) / 1000 };
    } catch { /* the model below, labelled as a model */ }
  }
  // Rounded: far finer than the model's grid, and shared by every parcel around.
  const [x, y] = [lon, lat].map((v) => Math.round(v * 10) / 10);
  return cached(`wind-era5:${x},${y}`, MONTH, () => era5(x, y, now));
}
