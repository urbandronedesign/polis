/**
 * Sun position (NOAA / Meeus low-precision series, about 0.01°) for real shadows,
 * and French legal time. `data/sun.ts` stays the coarse yearly summary.
 */

const D = Math.PI / 180;

export interface SunPosition {
  /** Degrees clockwise from true north. */
  azimuthDeg: number;
  /** Degrees above the horizon, without refraction. */
  altitudeDeg: number;
}

export function sunPosition(utc: Date, lonDeg: number, latDeg: number): SunPosition {
  const jd = utc.getTime() / 86_400_000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * D;
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const omega = (125.04 - 1934.136 * T) * D;
  const lambda = (L0 + C - 0.00569 - 0.00478 * Math.sin(omega)) * D;
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * D;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const gmst = 280.46061837 + 360.98564736629 * (jd - 2451545);
  const H = (gmst + lonDeg) * D - ra;
  const lat = latDeg * D;
  const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H));
  return { azimuthDeg: ((az / D) % 360 + 360) % 360, altitudeDeg: alt / D };
}

/** Unit vector towards the sun: [east, north, up]. */
export function sunVector({ azimuthDeg, altitudeDeg }: SunPosition): [number, number, number] {
  const c = Math.cos(altitudeDeg * D);
  return [Math.sin(azimuthDeg * D) * c, Math.cos(azimuthDeg * D) * c, Math.sin(altitudeDeg * D)];
}

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris', hourCycle: 'h23',
  year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
});

/** Paris clock time ("2026-06-21", minutes after midnight) → UTC, summer time included. */
export function parisTime(day: string, minutes: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  let t = wall;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
    t += wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  }
  return new Date(t);
}
