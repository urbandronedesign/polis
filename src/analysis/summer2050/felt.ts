/** What a standing person would feel in the model's hour, in full sun and in shade, on open ground: the equations of « Soleil et climat ». Pure. */

import { felt, radiant } from '../../simulation/comfort';
import { daySun, LOWEST } from '../../simulation/days';
import { hourAt } from '../../simulation/engine';
import type { HotDay, Row, Station } from './data';

/** Lowest and highest for two winds: the file's, and a sheltered place's. */
export type Span = [number, number];
export interface FeltHour { hour: number; ta: number; sun: Span | null; shade: Span | null }

type Whole = { [K in keyof Row]: NonNullable<Row[K]> };
/** Every value there, and the three lights agree: global = direct on level ground + diffuse. Otherwise nothing is worked out. */
export function usable(r: Row): r is Whole {
  if ([r.ta, r.rh, r.wind, r.sun, r.ghi, r.dni, r.dhi].some((v) => v === null || !Number.isFinite(v))) return false;
  const w = r as Whole;
  return Math.abs(w.dni * Math.sin((Math.max(0, w.sun) * Math.PI) / 180) + w.dhi - w.ghi) <= 0.1 * w.ghi + 30;
}

/** By day only: nothing here estimates the heat given back at night. The sun is the station's, as the light of the file is. */
export function feltDay(s: Station, day: HotDay): FeltHour[] {
  const year = Number(day.day.slice(0, 4));
  const sun = daySun(day.day, s.lon, s.lat);
  return day.hours.flatMap((r, hour): FeltHour[] => {
    const [m, d, h] = r.at;
    const x = { t: Date.UTC(year, m - 1, d, h, s.shift), ta: r.ta, rh: r.rh ?? 0, wind: r.wind ?? 0, dni: r.dni ?? 0, dhi: r.dhi ?? 0 };
    const now = hourAt(x, sun, s.lon, s.lat);
    if (now.altitude <= LOWEST) return [];
    const span = (share: number): Span | null => {
      const f = usable(r) ? felt(now, radiant(now, share, 1, 0.5, 'enrobe')) : null;
      return f && [Math.min(...f), Math.max(...f)];
    };
    return [{ hour, ta: r.ta, sun: span(1), shade: span(0) }];
  });
}
