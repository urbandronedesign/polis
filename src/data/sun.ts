/**
 * Solar geometry for a parcel — computed locally (no API), the "sun/solar" part
 * of the desktop study. Gives an architect the overheating/shadowing signal:
 * noon sun altitude, day length and sunrise/sunset (solar time) across the year.
 *
 * Pure + deterministic (astronomy), so it is unit-tested (sun.test.ts). Accuracy
 * is ~1° on declination (Cooper's formula) — ample for a feasibility read.
 */

const DEG = Math.PI / 180;

/** Day-of-year (1–365/366) for a UTC date. */
export function dayOfYear(date: Date): number {
  const start = Date.UTC(date.getUTCFullYear(), 0, 0);
  const diff = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - start;
  return Math.floor(diff / 86_400_000);
}

/** Solar declination (degrees) — Cooper's formula. */
export function solarDeclinationDeg(n: number): number {
  return 23.45 * Math.sin(DEG * (360 * (284 + n)) / 365);
}

/** Sun altitude (degrees) above the horizon at solar noon for a latitude/date. */
export function noonAltitudeDeg(latDeg: number, n: number): number {
  const decl = solarDeclinationDeg(n);
  return 90 - Math.abs(latDeg - decl);
}

/** Half-day arc H (degrees). cos H = −tan φ · tan δ (clamped for polar day/night). */
function hourAngleDeg(latDeg: number, declDeg: number): number {
  const c = -Math.tan(latDeg * DEG) * Math.tan(declDeg * DEG);
  if (c <= -1) return 180; // polar day
  if (c >= 1) return 0; // polar night
  return Math.acos(c) / DEG;
}

export interface SunDay {
  month: number; // 1–12 (sampled on the 21st)
  noonAltitudeDeg: number;
  dayLengthHours: number;
  sunriseSolar: string; // "HH:MM" local solar time
  sunsetSolar: string;
}

function hhmm(hours: number): string {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  const mm = m === 60 ? 0 : m;
  const hh = m === 60 ? h + 1 : h;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** Solar summary for the 21st of a given month (1–12) at a latitude. */
export function sunDay(latDeg: number, month: number, year = 2025): SunDay {
  const n = dayOfYear(new Date(Date.UTC(year, month - 1, 21)));
  const decl = solarDeclinationDeg(n);
  const H = hourAngleDeg(latDeg, decl);
  const dayLen = (2 * H) / 15;
  const sunrise = 12 - H / 15;
  const sunset = 12 + H / 15;
  return {
    month,
    noonAltitudeDeg: Math.round(noonAltitudeDeg(latDeg, n) * 10) / 10,
    dayLengthHours: Math.round(dayLen * 100) / 100,
    sunriseSolar: hhmm(sunrise),
    sunsetSolar: hhmm(sunset),
  };
}

export interface SolarProfile {
  latitude: number;
  /** Noon altitude at the summer/winter solstice and the equinox. */
  summerSolsticeNoonAltitudeDeg: number;
  winterSolsticeNoonAltitudeDeg: number;
  equinoxNoonAltitudeDeg: number;
  summerDayLengthHours: number;
  winterDayLengthHours: number;
  months: SunDay[];
}

/** Full year-round solar profile for a parcel latitude. */
export function solarProfile(latDeg: number, year = 2025): SolarProfile {
  const months = Array.from({ length: 12 }, (_, i) => sunDay(latDeg, i + 1, year));
  const jun = sunDay(latDeg, 6, year);
  const dec = sunDay(latDeg, 12, year);
  const mar = sunDay(latDeg, 3, year);
  return {
    latitude: latDeg,
    summerSolsticeNoonAltitudeDeg: jun.noonAltitudeDeg,
    winterSolsticeNoonAltitudeDeg: dec.noonAltitudeDeg,
    equinoxNoonAltitudeDeg: mar.noonAltitudeDeg,
    summerDayLengthHours: jun.dayLengthHours,
    winterDayLengthHours: dec.dayLengthHours,
    months,
  };
}
