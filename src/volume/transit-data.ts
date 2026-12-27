/** Public transport around the site for the 3D view: the maps' own sources, over a disc, plus the number of vehicles by hour. */

import { HUE } from '../context/themes/transports/draw';
import type { Box, Poly } from '../context/geo';
import { joinLines } from '../context/geo';
import { NotCovered } from '../context/theme';
import { chunks, idfmGroups, inIdf, once, quoted, type Row } from '../context/themes/transports/http';
import { loadIdfm } from '../context/themes/transports/idfm';
import { byName, MODES, type Mode, type Network, type Stop } from '../context/themes/transports/network';
import { loadOsm } from '../context/themes/transports/osm';
import { id, loadService, passages, SET, week, type Service } from '../context/themes/transports/service';
import { loadWalk } from '../context/themes/transports/walk';
import type { Frame, Pt } from './frame';

/** Radius (m) of what is shown: a little more than ten minutes on foot. */
export const REACH = 700;
const MARGIN = 50;
export const BOX: Box = { x0: -REACH - MARGIN, y0: -REACH - MARGIN, x1: REACH + MARGIN, y1: REACH + MARGIN };

/** Hours of the source: 4 to 27, where 24 to 27 are midnight to 4 in the morning. */
export const HOURS = Array.from({ length: 24 }, (_, i) => i + 4);
const DAYTIME = HOURS.filter((h) => h >= 7 && h < 19);

/** Vehicles on an average weekday, both directions, by hour. */
export interface Hours { line: Record<string, Record<number, number>>; zone: Record<string, Record<number, number>> }
export interface Frequency { service: Service; hours: Hours }

function table(rows: Row[], field: string): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = {};
  for (const r of rows) {
    const h = Number(r.tranche_horaire);
    if (!Number.isInteger(h) || h < 0 || h > 30) throw new Error('Île-de-France Mobilités : heure illisible');
    const of = (out[id(r[field])] ??= {});
    // Hours before 4 would belong to the end of the night before.
    const at = h < 4 ? h + 24 : h;
    of[at] = (of[at] ?? 0) + week(r);
  }
  return out;
}
export const readHours = (byLine: Row[], byZone: Row[]): Hours => ({ line: table(byLine, 'id_ligne_commerciale'), zone: table(byZone, 'id_zone_arret') });

async function loadHours(net: Network): Promise<Hours> {
  const zones = [...new Set(net.stops.flatMap((s) => s.zones))];
  const select = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi'].map((d) => `sum(nb_courses_${d}) as ${d}`).join(',');
  const ask = async (field: string) => (await Promise.all(chunks(zones, 120).map((c) => idfmGroups(SET, `id_zone_arret in (${quoted(c)})`, select, `${field},tranche_horaire`)))).flat();
  const [line, zone] = await Promise.all([ask('id_ligne_commerciale'), ask('id_zone_arret')]);
  return readHours(line, zone);
}

export const loadNetwork = (frame: Frame): Promise<Network> =>
  once(`3d reseau ${frame.lon0},${frame.lat0}`, async () => ((await inIdf(frame, BOX)) ? loadIdfm(frame, BOX) : loadOsm(frame, BOX)));

export async function loadFrequency(frame: Frame, net: Network): Promise<Frequency> {
  if (net.from !== 'idfm') throw new NotCovered('Fréquence non disponible ici : Polis ne connaît de source ouverte que pour l’Île-de-France.');
  return once(`3d frequence ${frame.lon0},${frame.lat0}`, async () => {
    const [service, hours] = await Promise.all([loadService(net), loadHours(net)]);
    return { service, hours };
  });
}

/** Areas within 5, 10 and 15 minutes on foot. */
export const loadFeet = (frame: Frame): Promise<Poly[][]> => once(`3d pied ${frame.lon0},${frame.lat0}`, () => loadWalk(frame, frame.lon0, frame.lat0));

/** A line as people name it: its directions and branches together. */
export interface Route {
  key: string;
  mode: Mode;
  name: string;
  color: string;
  ids: string[];
  night: boolean;
  /** Has a stop inside the disc. */
  stops: boolean;
  pieces: Pt[][];
}

export const routeKey = (mode: Mode, name: string): string => `${mode} ${name}`;
export const stopsIn = (net: Network): Stop[] => net.stops.filter((s) => Math.hypot(...s.at) <= REACH);

/** Whether a line enters the disc. */
const meets = (line: Pt[]): boolean => line.some((b, i) => {
  const a = line[Math.max(0, i - 1)];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const u = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + u * dx, a[1] + u * dy) <= REACH;
});

/** Lines that stop here, and rails that only pass through; structuring modes first. */
export function routesOf(net: Network): Route[] {
  const out = new Map<string, Route>();
  const add = (mode: Mode, name: string, color: string | null, night = false): Route => {
    const key = routeKey(mode, name);
    let r = out.get(key);
    if (!r) out.set(key, r = { key, mode, name, color: color ?? HUE[mode], ids: [], night, stops: false, pieces: [] });
    return r;
  };
  for (const i of new Set(stopsIn(net).flatMap((s) => s.lines))) {
    const l = net.lines[i];
    if (!l) continue;
    const r = add(l.mode, l.name, l.color, l.night);
    r.stops = true;
    r.ids.push(i);
  }
  for (const t of net.tracks) {
    for (const name of t.name.split(', ')) {
      const r = out.get(routeKey(t.mode, name)) ?? (t.mode === 'bus' ? null : add(t.mode, name, Object.values(net.lines).find((l) => l.mode === t.mode && l.name === name)?.color ?? null));
      r?.pieces.push(t.line);
    }
  }
  // Sources cut a line at every station or junction; a ribbon needs it whole.
  for (const r of out.values()) if (net.from === 'osm' || r.mode !== 'bus') r.pieces = joinLines(r.pieces, 2);
  return [...out.values()].filter((r) => r.stops || r.pieces.some(meets)).sort((a, b) => MODES.indexOf(a.mode) - MODES.indexOf(b.mode) || byName(a.name, b.name));
}

/**
 * Vehicles an hour in one direction, at the line's best served stop around: from 7:00 to 19:00 (`hour` null),
 * or in one hour. Null when the source does not say.
 */
export function rate(r: Pick<Route, 'ids'>, f: Frequency | null, hour: number | null): number | null {
  let most: number | null = null;
  for (const i of f ? r.ids : []) {
    const wait = f!.service.wait[i];
    const of = f!.hours.line[i];
    if (!of) continue;
    const day = DAYTIME.reduce((s, h) => s + (of[h] ?? 0), 0) / DAYTIME.length;
    // `wait` knows terminuses and train stops, which count both directions; the hour only sets the proportion.
    // Without `wait` (evening lines) only an absence is sure: `of` adds up every stop around, not one.
    const v = wait ? (60 / wait) * (hour === null ? 1 : (of[hour] ?? 0) / day) : (hour === null ? day : of[hour] ?? 0) === 0 ? 0 : null;
    if (v !== null && Number.isFinite(v)) most = Math.max(most ?? 0, v);
  }
  return most;
}

/** Vehicles at a stop, all lines and directions: whole weekday, or one hour. */
export function vehicles(s: Stop, f: Frequency | null, hour: number | null): number | null {
  if (!f) return null;
  if (hour === null) return passages(s, f.service.day);
  const got = s.zones.filter((z) => z in f.hours.zone);
  return got.length ? got.reduce((n, z) => n + (f.hours.zone[z][hour] ?? 0), 0) : null;
}

const fr = (v: number, digits = 0): string => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
export const count = (n: number): string => (n > 0 && n < 1 ? 'moins de 1' : fr(n));
/** "774 passages", with its grammar. */
export const passagesText = (n: number): string => (n === 0 ? 'aucun passage' : n < 1 ? 'moins d’un passage' : `${fr(n)} passage${Math.round(n) > 1 ? 's' : ''}`);
/** Rounded to half a minute under ten, like the printed map. */
export function every(v: number | null, hour: number | null = null): string {
  if (v === null) return 'fréquence inconnue';
  if (v === 0) return hour === null ? 'pas de 7 h à 19 h' : 'ne circule pas';
  if (v < 1) return 'moins d’un par heure';
  const m = 60 / v;
  return `toutes les ${m < 9.75 ? fr(Math.round(m * 2) / 2, 1) : fr(m)} min`;
}
export const hourText = (h: number): string => `${h % 24} h à ${(h + 1) % 24} h`;
