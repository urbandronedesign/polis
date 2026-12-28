/** From the counted hours of a station (or a weather model) to one wind to show. Pure. */

import { roseOf, SECTORS, type Rose, type WindData } from '../data/wind';
import { PARTS } from '../simulation/hour';
import type { WeatherReady } from '../simulation/weather.worker';
import type { Velocity } from './field';

export type Part = (typeof PARTS)[number]['id'];
/** One direction, or each in turn. */
export type Which = number | 'tour';

/** Under this share of usable hours, counts would mislead (same limit as data/wind.ts). */
export const ENOUGH = 0.9;

/** Null when too few hours were received for this part of the day. */
export function roseFor(winds: WeatherReady['winds'], part: Part, season: number | null): Rose | null {
  const w = winds[PARTS.findIndex((p) => p.id === part)];
  if (!w || w.complete < ENOUGH) return null;
  const r = roseOf({ seasons: w.seasons } as WindData, season);
  return r.hours && r.sectors.some((s) => s.share > 0) ? r : null;
}

/** A wind « from » a sector blows towards the other side. */
export function towards(sector: number, speed: number): Velocity {
  const a = (sector * 22.5 * Math.PI) / 180;
  return [-Math.sin(a) * speed + 0, -Math.cos(a) * speed + 0, 0];
}

/** Sectors by share, the most frequent first; those that never blow are left out. */
export const ranked = (r: Rose): number[] => SECTORS.map((_, k) => k).filter((k) => r.sectors[k].share > 0).sort((a, b) => r.sectors[b].share - r.sectors[a].share || a - b);

/** Seconds for all directions in turn. Each stays in proportion to its hours, calm included (`null`). */
export const ROUND = 60;
export function turnAt(r: Rose, seconds: number): number | null {
  let left = ((seconds % ROUND) / ROUND) * 100;
  for (let k = 0; k < SECTORS.length; k++) {
    left -= r.sectors[k].share;
    if (left < 0) return k;
  }
  return null;
}
