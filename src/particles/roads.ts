/**
 * Vehicles counted in the streets of Paris, one point per vehicle. Read from an extract that scripts/road-counts.mjs makes from
 * a file downloaded by a person (the City closes its /api/ to programs). Only sections with a counter move; the others are named
 * as not counted, never filled in.
 */

import type { Frame, Pt } from '../volume/frame';
import { resample } from '../volume/transit-ribbons';
import type { Path } from './field';
import { aside, within } from './vehicles';

/** 30 km/h for every vehicle: the counts do not say how fast they went. */
export const ROAD_SPEED = 30 / 3.6;
const ASIDE = 2;
const OVER = 1.5;

export const DAYS = ['Du lundi au vendredi', 'Samedi', 'Dimanche'];
/** Towards which side the section runs, clockwise from the north. */
export const WAYS = ['le nord', 'l’est', 'le sud', 'l’ouest'];

/** Name, crossing it goes to, corners in 1e-5 degree (steps), means per hour: 24 for each kind of day; null = never counted. */
export type Section = [name: string, to: string, line: number[], counts: (number | null)[] | null];
export interface RoadCounts { source: string; licence: string; made: string; /** « 2026-11 »… */ months: string[]; from: string; to: string; arcs: Section[] }

/** Vehicles an hour, and the colour of each class: light to dark, readable with the dark edge on both grounds. */
export const ROAD_LIMITS = [0, 100, 300, 700];
export const ROAD_RAMP = ['#ffe3b0', '#f5a742', '#c8602a', '#9c3a22'];
export const ROAD_NAMES = ['moins de 100 véhicules/h', '100 à 299', '300 à 699', '700 et plus'];
export const roadClass = (q: number): number => ROAD_LIMITS.filter((v) => q >= v).length - 1;

// Empty while nobody has made the extract: the app still builds, and says so.
const FILES = import.meta.glob<string>('./data/routes-paris.json', { query: '?url', import: 'default' });
let kept: Promise<RoadCounts | null> | null = null;
/** Null: the extract has not been prepared. */
export function loadRoads(): Promise<RoadCounts | null> {
  if (kept) return kept;
  const got = (async () => {
    const file = Object.values(FILES)[0];
    if (!file) return null;
    const res = await fetch(await file(), { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`fichier de Polis illisible (HTTP ${res.status})`);
    return res.json() as Promise<RoadCounts>;
  })();
  kept = got;
  got.catch(() => { kept = null; });
  return got;
}

/** « novembre 2026 », « de novembre 2025 à décembre 2026 ». A missing month between the two is said. */
export function monthsText(months: string[]): string {
  const name = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const rank = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
  const last = months[months.length - 1];
  if (months.length < 2) return name(last);
  return rank(last) - rank(months[0]) === months.length - 1 ? `de ${name(months[0])} à ${name(last)}` : months.map(name).join(', ');
}

function lineOf(p: number[], frame: Frame): Pt[] {
  let [x, y] = [0, 0];
  const out: Pt[] = [];
  for (let i = 0; i + 1 < p.length; i += 2) { x += p[i]; y += p[i + 1]; out.push(frame.toLocal([x / 1e5, y / 1e5])); }
  return out;
}
/** Index in WAYS of a line, from its two ends. */
export function sideOf(line: Pt[]): number {
  const [a, b] = [line[0], line[line.length - 1]];
  return Math.round(((Math.atan2(b[0] - a[0], b[1] - a[1]) * 2) / Math.PI + 4) % 4) % 4;
}

export interface RoadPaths { paths: Path[]; /** Count of each path, in the same order. */ counts: number[]; /** Sections around without a counter, or without enough hours counted then. */ silent: string[]; /** Sections counted, whatever the side chosen. */ counted: number }

/** `side`: index in WAYS, null = both ways of every street. `lift`: altitude of the ground. */
export function roadPaths(data: RoadCounts, frame: Frame, day: number, hour: number, side: number | null, half: number, lift: (p: Pt) => number): RoadPaths {
  const out: RoadPaths = { paths: [], counts: [], silent: [], counted: 0 };
  for (const [name, to, packed, means] of data.arcs) {
    const line = lineOf(packed, frame);
    if (line.length < 2) continue;
    // Far away: not cut into steps for nothing.
    if ([0, 1].some((k) => line.every((p) => p[k] > half) || line.every((p) => p[k] < -half))) continue;
    const parts = within(resample(aside(line, ASIDE), 8), half);
    if (!parts.length) continue;
    const q = means?.[day * 24 + hour] ?? null;
    if (q === null) { out.silent.push(name); continue; }
    out.counted++;
    if (q <= 0 || (side !== null && sideOf(line) !== side)) continue;
    for (const part of parts) {
      out.paths.push({ points: Float32Array.from(part.flatMap((p) => [p[0], p[1], lift(p) + OVER])), speed: ROAD_SPEED, amount: q, colour: ROAD_RAMP[roadClass(q)], name: `${name}, vers ${to}` });
      out.counts.push(q);
    }
  }
  out.silent = [...new Set(out.silent)].sort((a, b) => a.localeCompare(b, 'fr'));
  return out;
}
