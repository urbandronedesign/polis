/** The sun's path over a day and over the year, in legal time, and its rays for the calculations. Pure. */

import { parisTime, sunPosition, sunVector } from '../volume/sunpos';
import { dayOfYear } from './sky';

export { parisTime };

/** Step of a day's rays (min). */
export const STEP = 10;
/** Same rule as the workshop's sun map (sunhours.ts): lower, the shade comes from beyond the loaded buildings. */
export const LOWEST = 5;
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Trees in leaf from 1 April to 14 November, as the workshop draws them (tree-draw.ts, bareSeason). An assumption: SOLWEIG takes 7 April to 27 October. */
export const LEAF = { from: 91, to: 318 };
export const inLeaf = (day: number): boolean => day >= LEAF.from && day <= LEAF.to;

const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (minutes: number): string => `${pad(Math.floor(minutes / 60))}:${pad(Math.round(minutes) % 60)}`;
export const dayText = (day: string): string => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
export function addDays(day: string, n: number): string {
  const t = new Date(`${day}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}
/** Hours between legal time and UTC that day at noon: 1 in winter, 2 in summer. */
export const offsetOf = (day: string): number => 12 - parisTime(day, 720).getUTCHours();
/** The day the clocks change: its legal hours are not all 60 minutes from the last. */
export const clocksChange = (day: string): boolean => offsetOf(day) !== offsetOf(addDays(day, -1));

export interface DaySun {
  /** Minutes from legal midnight, UTC instant (ms), height (degrees), unit vector towards the sun. */
  steps: { min: number; t: number; alt: number; dir: [number, number, number] }[];
  /** Legal minutes, to the minute; null where the sun does not rise or set. */
  rise: number | null;
  set: number | null;
  /** Highest point (degrees) and its legal time. */
  noon: { min: number; alt: number };
}

export function daySun(day: string, lon: number, lat: number): DaySun {
  const alt = (min: number) => sunPosition(parisTime(day, min), lon, lat).altitudeDeg;
  const steps: DaySun['steps'] = [];
  for (let min = STEP / 2; min < 1440; min += STEP) {
    const at = parisTime(day, min);
    const s = sunPosition(at, lon, lat);
    if (s.altitudeDeg > 0) steps.push({ min, t: at.getTime(), alt: s.altitudeDeg, dir: sunVector(s) });
  }
  // The sun's edge appears 0.833° below the horizon: half its width and the bending of light.
  const cross = (up: boolean): number | null => {
    for (let m = up ? 0 : 1439; up ? m < 1439 : m > 0; m += up ? 1 : -1) {
      if (alt(m) > -0.833) return m === 0 || m === 1439 ? null : m;
    }
    return null;
  };
  let noon = { min: 720, alt: -90 };
  for (let m = 660; m < 900; m++) { const a = alt(m); if (a > noon.alt) noon = { min: m, alt: a }; }
  return { steps, rise: cross(true), set: cross(false), noon };
}

/** Solar time (h) at a UTC instant: 12 when the sun is due south. */
export function solarHour(t: number, lon: number, lat: number): number {
  const s = sunPosition(new Date(t), lon, lat);
  // From the hour angle: exact enough to place the warmest hour of the ground.
  const D = Math.PI / 180;
  const [a, z, f] = [s.altitudeDeg * D, s.azimuthDeg * D, lat * D];
  const h = Math.atan2(-Math.sin(z) * Math.cos(a), Math.sin(a) * Math.cos(f) - Math.cos(a) * Math.sin(f) * Math.cos(z));
  return 12 + h / D / 15;
}

/** Half an hour of a month's 15th standing for the same half hour of every day of that month. */
export interface YearStep { month: number; slot: number; hour: number; t: number; alt: number; dir: [number, number, number]; leaf: number; day: number }
export const SLOTS = 48;
export const MONTH_DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** UTC, like the measurements. `leaf`: share of that month with leaves on. */
export function yearSun(lon: number, lat: number, year = 2025): YearStep[] {
  const out: YearStep[] = [];
  for (let month = 0; month < 12; month++) {
    const [first, last] = [dayOfYear(new Date(Date.UTC(year, month, 1))), dayOfYear(new Date(Date.UTC(year, month + 1, 0)))];
    const leaf = Math.max(0, Math.min(last, LEAF.to) - Math.max(first, LEAF.from) + 1) / (last - first + 1);
    for (let slot = 0; slot < SLOTS; slot++) {
      const at = new Date(Date.UTC(year, month, 15, 0, slot * 30 + 15));
      const s = sunPosition(at, lon, lat);
      if (s.altitudeDeg > 0) out.push({ month, slot, hour: slot >> 1, t: at.getTime(), alt: s.altitudeDeg, dir: sunVector(s), leaf, day: dayOfYear(at) });
    }
  }
  return out;
}

export const PERIODS = [
  { id: 'annee', name: 'Année', months: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  { id: 'hiver', name: 'Hiver', months: [11, 0, 1] },
  { id: 'printemps', name: 'Printemps', months: [2, 3, 4] },
  { id: 'ete', name: 'Été', months: [5, 6, 7] },
  { id: 'automne', name: 'Automne', months: [8, 9, 10] },
] as const;
export type PeriodId = (typeof PERIODS)[number]['id'];
export const monthsOf = (p: PeriodId): readonly number[] => PERIODS.find((x) => x.id === p)!.months;
export const daysOf = (months: readonly number[]): number => months.reduce((s, m) => s + MONTH_DAYS[m], 0);
