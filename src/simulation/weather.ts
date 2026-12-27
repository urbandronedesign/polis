/**
 * Five full years of hourly weather, kept hour by hour, and what the simulations take from them. A value that was not
 * measured stays missing (NaN). Pure: loading is in weather-load.ts.
 */

import { parisTime, sunPosition } from '../volume/sunpos';
import type { MeanSky } from './engine';
import { addDays, MONTH_DAYS } from './days';
import { aroundSun, dayOfYear, split, type Beam } from './sky';

/** What is kept, and the unit of the whole numbers stored. */
export const SERIES = { ta: 0.1, rh: 1, wind: 0.1, dir: 1, ghi: 1, rain: 0.1 } as const;
export type Series = keyof typeof SERIES;
export const KEYS = Object.keys(SERIES) as Series[];
const NONE = -32768;

export interface WeatherInfo {
  /** 'mesure' = a station's instruments; 'modele' = a weather model's estimate for a 25 km cell. */
  kind: 'mesure' | 'modele';
  source: string;
  url: string;
  /** Name of the station, its distance (km) and altitude (m). */
  station: { name: string; km: number; alt: number } | null;
  /** Station of the solar radiation when the first one has no instrument for it. */
  sunStation: { name: string; km: number } | null;
  from: number;
  to: number;
}
export interface Weather extends WeatherInfo { t0: number; n: number; data: Record<Series, Int16Array> }

const HOUR = 3_600_000;
export const store = (v: number | null | undefined, key: Series): number => (v === null || v === undefined || !Number.isFinite(v) ? NONE : Math.round(v / SERIES[key]));
export const blank = (n: number): Record<Series, Int16Array> => Object.fromEntries(KEYS.map((k) => [k, new Int16Array(n).fill(NONE)])) as Record<Series, Int16Array>;
export function valueAt(w: Weather, key: Series, i: number): number {
  const v = i >= 0 && i < w.n ? w.data[key][i] : NONE;
  return v === NONE ? NaN : v * SERIES[key];
}
/** Row of the hour ENDING at this instant or after it: totals (sun, rain) cover the hour before their time. */
export const rowOf = (w: Weather, t: number): number => Math.ceil((t - w.t0) / HOUR);

/** Share of hours with a value. */
export const completeness = (a: Int16Array): number => a.reduce((s, v) => s + +(v !== NONE), 0) / a.length;

/** Beam and diffuse light of a row, split from the measured total at the middle of its hour. */
export function beamOf(w: Weather, i: number, lon: number, lat: number): (Beam & { sine: number; day: number }) | null {
  const ghi = valueAt(w, 'ghi', i);
  if (Number.isNaN(ghi)) return null;
  const mid = new Date(w.t0 + (i - 0.5) * HOUR);
  const sine = Math.sin((sunPosition(mid, lon, lat).altitudeDeg * Math.PI) / 180);
  const day = dayOfYear(mid);
  return { ...split(ghi, sine, day), sine, day };
}

/** Mean light of each hour of each month: what the yearly maps are weighted with. Null when too little was measured. */
export function meanSky(w: Weather, lon: number, lat: number): MeanSky & { total: number } | null {
  const beam = new Float32Array(288);
  const even = new Float32Array(288);
  const n = new Float64Array(288);
  let total = 0;
  for (let i = 1; i < w.n; i++) {
    const b = beamOf(w, i, lon, lat);
    if (!b) continue;
    const at = new Date(w.t0 + (i - 0.5) * HOUR);
    const k = at.getUTCMonth() * 24 + at.getUTCHours();
    n[k]++;
    if (b.sine <= 0) { even[k] += b.dhi; continue; }
    const s = aroundSun(b, b.sine, b.day);
    beam[k] += s.beam;
    even[k] += s.even;
    total += b.dni * b.sine + b.dhi;
  }
  if (n.some((v) => v < 0.9 * 28 * (w.to - w.from + 1))) return null;
  for (let k = 0; k < 288; k++) { beam[k] /= n[k]; even[k] /= n[k]; }
  return { beam, even, total: total / (1000 * (w.to - w.from + 1)) };
}

/** The same under a cloudless sky, when no weather was received. */
export function clearMean(clear: (alt: number, day: number) => Beam, lon: number, lat: number): MeanSky {
  const beam = new Float32Array(288);
  const even = new Float32Array(288);
  for (let m = 0; m < 12; m++) for (let h = 0; h < 24; h++) for (const q of [0.25, 0.75]) {
    const at = new Date(Date.UTC(2025, m, 15) + (h + q) * HOUR);
    const alt = sunPosition(at, lon, lat).altitudeDeg;
    const day = dayOfYear(at);
    const s = aroundSun(clear(alt, day), Math.sin((alt * Math.PI) / 180), day);
    beam[m * 24 + h] += s.beam / 2;
    even[m * 24 + h] += s.even / 2;
  }
  return { beam, even };
}

export interface HourWeather { min: number; t: number; ta: number; rh: number; wind: number; dir: number; ghi: number; rain: number }
/** The same UTC clock on the day that stands in: by legal time, the sun would be an hour off when the clocks changed in between. */
export const standIn = (real: string, day: string, t: number): number => t + Date.parse(`${real}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`);
/** The 24 legal hours of `day` with the weather of `real` (23 or 25 when the clocks change: the odd one is left out or skipped). Values may be NaN. */
export function hoursOf(w: Weather, real: string, day = real): HourWeather[] {
  const out: HourWeather[] = [];
  for (let h = 0; h < 24; h++) {
    const t = standIn(real, day, parisTime(day, h * 60).getTime());
    const i = rowOf(w, t);
    const at = (k: Series) => valueAt(w, k, i);
    out.push({ min: h * 60, t, ta: at('ta'), rh: at('rh'), wind: at('wind'), dir: at('dir'), ghi: at('ghi'), rain: at('rain') });
  }
  return out;
}
export const covers = (w: Weather, day: string): boolean => Number(day.slice(0, 4)) >= w.from && Number(day.slice(0, 4)) <= w.to;

interface DayMean { day: string; month: number; ta: number; tx: number; rh: number; wind: number; ghi: number }
export function dayMeans(w: Weather): DayMean[] {
  const out: DayMean[] = [];
  for (let day = `${w.from}-01-01`; Number(day.slice(0, 4)) <= w.to; day = addDays(day, 1)) {
    const h = hoursOf(w, day);
    if (h.some((x) => [x.ta, x.rh, x.wind, x.ghi].some(Number.isNaN))) continue;
    const mean = (k: 'ta' | 'rh' | 'wind' | 'ghi') => h.reduce((s, x) => s + x[k], 0) / h.length;
    out.push({ day, month: Number(day.slice(5, 7)) - 1, ta: mean('ta'), tx: Math.max(...h.map((x) => x.ta)), rh: mean('rh'), wind: mean('wind'), ghi: mean('ghi') });
  }
  return out;
}

export interface RealDays {
  /** One real day a month, the closest to that month's average weather. */
  typical: (string | null)[];
  hottest: { day: string; ta: number } | null;
  coldest: { day: string; ta: number } | null;
}
export function realDays(w: Weather): RealDays {
  const all = dayMeans(w);
  const typical = MONTH_DAYS.map((_, m) => {
    const list = all.filter((d) => d.month === m);
    if (list.length < 0.8 * 28 * (w.to - w.from + 1)) return null;
    const score = (['ta', 'rh', 'wind', 'ghi'] as const).map((k) => {
      const mean = list.reduce((s, d) => s + d[k], 0) / list.length;
      const sd = Math.sqrt(list.reduce((s, d) => s + (d[k] - mean) ** 2, 0) / list.length) || 1;
      return (d: DayMean) => Math.abs(d[k] - mean) / sd;
    });
    const far = (d: DayMean) => score.reduce((s, f) => s + f(d), 0);
    return list.reduce((a, b) => (far(b) < far(a) ? b : a)).day;
  });
  const by = (better: (a: DayMean, b: DayMean) => boolean) => {
    const d = all.length ? all.reduce((a, b) => (better(b, a) ? b : a)) : null;
    return d && { day: d.day, ta: d.ta };
  };
  return { typical, hottest: by((a, b) => a.ta > b.ta), coldest: by((a, b) => a.ta < b.ta) };
}

/** The real day whose weather stands for `day`: itself when it was recorded, else the typical one of its month. */
export function dayFor(w: Weather, real: RealDays, day: string): { day: string; own: boolean } | null {
  if (covers(w, day)) return { day, own: true };
  const t = real.typical[Number(day.slice(5, 7)) - 1];
  return t ? { day: t, own: false } : null;
}

// --- kept on this computer -------------------------------------------------------

export function pack(w: Weather): Uint8Array {
  const { data, ...info } = w;
  const head = new TextEncoder().encode(JSON.stringify(info));
  const out = new Uint8Array(4 + head.length + KEYS.length * 2 * w.n);
  new DataView(out.buffer).setUint32(0, head.length);
  out.set(head, 4);
  KEYS.forEach((k, i) => out.set(new Uint8Array(data[k].buffer, data[k].byteOffset, 2 * w.n), 4 + head.length + i * 2 * w.n));
  return out;
}
export function unpack(b: Uint8Array): Weather | null {
  try {
    const size = new DataView(b.buffer, b.byteOffset).getUint32(0);
    const info = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + size))) as Omit<Weather, 'data'>;
    if (b.length !== 4 + size + KEYS.length * 2 * info.n) return null;
    const data = Object.fromEntries(KEYS.map((k, i) => [k, new Int16Array(b.slice(4 + size + i * 2 * info.n, 4 + size + (i + 1) * 2 * info.n).buffer)])) as Record<Series, Int16Array>;
    return { ...info, data };
  } catch {
    return null;
  }
}
