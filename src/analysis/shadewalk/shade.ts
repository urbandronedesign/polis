/**
 * Sun or shade on each piece of the walk, hour by hour, with the same buildings, trees and sun as the façades and the ground
 * maps (src/analysis/facades/world.ts, src/simulation). What the loaded model cannot tell is « non calculé », never sun. Pure.
 */

import { inLeaf, LOWEST, parisTime } from '../../simulation/days';
import { dayOfYear } from '../../simulation/sky';
import { sunPosition, sunVector } from '../../volume/sunpos';
import { HALF } from '../../volume/site3d';
import type { Pt } from '../../volume/frame';
import { passing, World, type Around, type Drawn } from '../facades/world';

/** In the order they are stacked and listed. */
export const CODES = ['immeuble', 'arbre', 'branches', 'soleil', 'inconnu'] as const;
const [WALL, TREE, THIN, SUN, UNKNOWN] = [0, 1, 2, 3, 4];

/** Chest of a standing person (m), as in the comfort calculation. */
const CHEST = 1.1;
/** Beyond the loaded model, buildings up to this height are thought possible: an assumption of Polis, said on screen. */
export const BEYOND = 37;

export interface SunHour { hour: number; alt: number; dir: [number, number, number] }
/** Whole legal hours at which the sun is high enough for the loaded buildings to say something. */
export function sunHours(day: string, lon: number, lat: number): SunHour[] {
  return Array.from({ length: 24 }, (_, hour) => {
    const s = sunPosition(parisTime(day, hour * 60), lon, lat);
    return { hour, alt: s.altitudeDeg, dir: sunVector(s) };
  }).filter((h) => h.alt > LOWEST);
}
export const leafOn = (day: string): boolean => inLeaf(dayOfYear(new Date(`${day}T12:00:00Z`)));

export const loaded = (p: Pt): boolean => Math.max(Math.abs(p[0]), Math.abs(p[1])) < HALF;

function read(w: World, p: Pt, dir: [number, number, number], pass: Float32Array, project: boolean): number {
  if (!loaded(p)) return UNKNOWN;
  const [x, y] = p;
  const z = w.groundZ(p, project) + CHEST;
  const [dx, dy, dz] = dir;
  if (w.blocked(x, y, z, dx, dy, dz) || w.earth(x, y, z, dx, dy, dz, project, w.groundZ(p) + CHEST)) return WALL;
  if (project && w.own.any(x, y, z, dx, dy, dz) >= 0) return WALL;
  if ((!project || w.site.stands) && w.existing.any(x, y, z, dx, dy, dz) >= 0) return WALL;
  const light = pass[w.crowns.through(x, y, z, dx, dy, dz)] * pass[(project ? w.ownTrees : w.oldTrees).through(x, y, z, dx, dy, dz)];
  if (light <= 0.1) return TREE;
  // The ray leaves the model: lower than a possible building there, nobody knows.
  const out = Math.min(dx ? ((dx > 0 ? HALF : -HALF) - x) / dx : Infinity, dy ? ((dy > 0 ? HALF : -HALF) - y) / dy : Infinity);
  if (out * dz < BEYOND) return UNKNOWN;
  return light < 0.99 ? THIN : SUN;
}

export interface Ask { around: Around; drawn: Drawn; points: Pt[]; day: string }
/** One row an hour, one code a piece: with the project, and today. */
export interface Answer { hours: { hour: number; alt: number }[]; project: Uint8Array[]; today: Uint8Array[] }
export function run(a: Ask): Answer {
  const w = new World(a.around);
  w.setProject(a.drawn);
  const hours = sunHours(a.day, a.around.lon, a.around.lat);
  const pass = passing(+leafOn(a.day));
  const rows = (project: boolean) => hours.map((h) => Uint8Array.from(a.points, (p) => read(w, p, h.dir, pass, project)));
  return { hours: hours.map(({ hour, alt }) => ({ hour, alt })), project: rows(true), today: rows(false) };
}

/** Share of the walk in each state, 0..1, in the order of CODES. */
export const sharesOf = (row: Uint8Array): number[] => CODES.map((_, c) => (row.length ? row.reduce((s, v) => s + +(v === c), 0) / row.length : 0));
export interface HourShare { hour: number; parts: number[] }
/** Full shade: a building or a crown in leaf. Bare branches let about half of the sun through: listed apart. */
export const shadeOf = (h: HourShare): number => h.parts[WALL] + h.parts[TREE];
export const unknownOf = (h: HourShare): number => h.parts[UNKNOWN];

export interface Best {
  hours: number[];
  share: number;
  /** What is not calculated cannot change the answer. */
  sure: boolean;
}
/** Hours closer than this are not told apart. */
const SAME = 0.02;
/** Null when no hour, no shade, or when more than half of the walk is not calculated at some hour: no hour is named then. */
export function bestOf(list: HourShare[]): Best | null {
  if (!list.length || list.some((h) => unknownOf(h) > 0.5)) return null;
  const share = Math.max(...list.map(shadeOf));
  if (share < SAME) return null;
  const top = list.filter((h) => shadeOf(h) >= share - SAME);
  const rest = list.filter((h) => !top.includes(h));
  const low = Math.min(...top.map(shadeOf));
  return { hours: top.map((h) => h.hour), share, sure: rest.every((h) => shadeOf(h) + unknownOf(h) <= low) };
}
