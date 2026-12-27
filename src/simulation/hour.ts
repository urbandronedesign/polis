/** What the weather file says about one hour, in the form the calculations take; and the wind by part of the day. Pure. */

import { addHour, emptySeasons, parisOffset, type WindData } from '../data/wind';
import { parisTime } from './days';
import type { Job } from './engine';
import { beamOf, rowOf, standIn, valueAt, type Weather } from './weather';

const HOUR = 3_600_000;

/** `real`: the day whose weather is used; `day`: the day whose sun is used. Null when a value was not received. */
export function hourOf(w: Weather, real: string, day: string, minutes: number, lon: number, lat: number): NonNullable<Job['hour']> | null {
  const t = parisTime(day, minutes).getTime();
  const i = rowOf(w, standIn(real, day, t));
  const [ta, rh, wind] = [valueAt(w, 'ta', i), valueAt(w, 'rh', i), valueAt(w, 'wind', i)];
  const b = beamOf(w, i, lon, lat);
  if (!b || Number.isNaN(ta + rh + wind)) return null;
  return { t, ta, rh, wind, dni: b.dni, dhi: b.dhi };
}

export const PARTS = [
  { id: 'tout', name: 'Jour et nuit', from: 0, to: 24 },
  { id: 'matin', name: 'Matin, 6 h à 12 h', from: 6, to: 12 },
  { id: 'apres-midi', name: 'Après-midi, 12 h à 18 h', from: 12, to: 18 },
  { id: 'soir', name: 'Soir, 18 h à 23 h', from: 18, to: 23 },
  { id: 'nuit', name: 'Nuit, 23 h à 6 h', from: 23, to: 6 },
] as const;
export type Seasons = WindData['seasons'];

/** Hours of wind by season for each part of the day, in legal time. */
export function windsOf(w: Weather): { seasons: Seasons; complete: number }[] {
  const out = PARTS.map(() => ({ seasons: emptySeasons(), all: 0, used: 0 }));
  for (let i = 0; i < w.n; i++) {
    const at = new Date(w.t0 + i * HOUR);
    const [y, m, d, h] = [at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(), at.getUTCHours()];
    if (y > w.to) break;
    const local = new Date(at.getTime() + parisOffset(y, m, d, h) * HOUR);
    const [month, hour] = [local.getUTCMonth() + 1, local.getUTCHours()];
    const [speed, dir] = [valueAt(w, 'wind', i), valueAt(w, 'dir', i)];
    PARTS.forEach((p, k) => {
      if (p.from < p.to ? hour < p.from || hour >= p.to : hour < p.from && hour >= p.to) return;
      out[k].all++;
      if (Number.isNaN(speed) || (Number.isNaN(dir) && speed >= 1)) return;
      out[k].used++;
      // A station writes 0 for calm; a model means north.
      addHour(out[k].seasons, month, speed, Number.isNaN(dir) || (w.kind === 'mesure' && dir === 0) ? null : dir);
    });
  }
  return out.map((o) => ({ seasons: o.seasons, complete: o.all ? o.used / o.all : 0 }));
}
