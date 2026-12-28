/**
 * The sun over a place on the two solstices, in words. Same position formula as the workshop (volume/sunpos).
 * A day runs from the moment the edge of the sun appears to the moment it goes, bent light included: -0.833°, the usual definition.
 */

import { parisTime, sunPosition } from '../volume/sunpos';

export interface SunDay { altitudeDeg: number; azimuthDeg: number; noon: number; lengthMin: number }
const EDGE = -0.833;

export function sunOn(day: string, lon: number, lat: number): SunDay {
  const at = (min: number) => sunPosition(parisTime(day, min), lon, lat);
  let noon = 0;
  let best = { azimuthDeg: 0, altitudeDeg: -90 };
  let up = 0;
  for (let m = 0; m < 1440; m++) {
    const p = at(m);
    if (p.altitudeDeg > EDGE) up++;
    if (p.altitudeDeg > best.altitudeDeg) { best = p; noon = m; }
  }
  return { ...best, noon, lengthMin: up };
}
export const clock = (min: number): string => `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;

const kept = new Map<string, Record<string, string>>();
/** By the names the facts already have, so that a sentence linked to one keeps its link. */
export function sunSentences(lon: number, lat: number, year = new Date().getFullYear()): Record<string, string> {
  const key = `${lon.toFixed(3)} ${lat.toFixed(3)} ${year}`;
  const had = kept.get(key);
  if (had) return had;
  const [w, s] = [sunOn(`${year}-12-21`, lon, lat), sunOn(`${year}-06-21`, lon, lat)];
  const say = (name: string, d: SunDay) => `Le ${name}, le soleil est au plus haut plein sud, vers ${clock(d.noon)} à la montre, à ${Math.round(d.altitudeDeg)}° de hauteur.`;
  const long = (name: string, d: SunDay) => `Le ${name}, le jour dure ${clock(d.lengthMin)}, du lever au coucher, si rien ne cache l’horizon.`;
  const got = {
    'soleil-hiver': say('21 décembre', w), 'soleil-ete': say('21 juin', s),
    ombre: `Le 21 décembre, quand le soleil est au plus haut, 10 m de haut font environ ${Math.round(10 / Math.tan((w.altitudeDeg * Math.PI) / 180))} m d’ombre vers le nord, sur un sol plat.`,
    'jour-hiver': long('21 décembre', w), 'jour-ete': long('21 juin', s),
  };
  kept.set(key, got);
  return got;
}
