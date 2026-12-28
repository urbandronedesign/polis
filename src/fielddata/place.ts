/** The place of each photo, the best source first, always with how it was found and how far it may be wrong. Pure. */

import { metres, round7, type LonLat } from './geo';
import type { Shot } from './exif';
import type { Item, Where } from './model';
import { toWall, toWorld } from './time';
import { onTrack, span, type Route } from './track';

/** What the file and its name say. */
export interface Clue { shot: Shot; named: { time: string; world: boolean } | null }

export interface Dated { time: string; by: 'appareil' | 'nom'; /** World time, ms. */ world: number }
export function dateOf({ shot, named }: Clue): Dated | null {
  if (shot.time) return { time: shot.time, by: 'appareil', world: toWorld(shot.time, shot.lead ?? undefined) };
  if (named?.world) { const world = Date.parse(`${named.time}Z`); return { time: toWall(world), by: 'nom', world }; }
  return named ? { time: named.time, by: 'nom', world: toWorld(named.time) } : null;
}

/** The place in the file. A fix much older than the photo is a place the person has left: its error says so. */
export function fromFile(c: Clue): { where: Where | null; old: number } {
  const { at, error, fix } = c.shot;
  if (!at) return { where: null, old: 0 };
  const d = dateOf(c);
  // A camera set to another time zone is wrong by whole hours, not by minutes: that is no old fix.
  const late = d && fix ? Math.abs(d.world - fix) / 60_000 : 0;
  const old = late > 2 && late < 50 ? Math.round(late) : 0;
  return { where: { at: round7(at), how: 'gps', error: old ? Math.max(error ?? 0, Math.min(1500, old * 80)) : error }, old };
}

/** `shift`: seconds to add to the clock of the camera to get the hour of the track. */
export function fromTrack(world: number, routes: Route[], shift: number): Where | null {
  const p = onTrack(routes, world + shift * 1000);
  return p && { at: p.at, how: 'trace', error: p.error };
}

/** Lead of the camera's clock guessed from the photos that have both an hour and a place: the shift that brings them nearest to the walk. */
export function guessShift(known: { at: LonLat; world: number }[], routes: Route[]): { shift: number; off: number } | null {
  if (known.length < 3) return null;
  const some = known.slice(0, 40);
  // Standing still, every shift would fit.
  if (Math.max(...some.map((k) => metres(some[0].at, k.at))) < 60) return null;
  const miss = (s: number) => { const d = some.map((k) => { const p = onTrack(routes, k.world + s * 1000); return p ? metres(p.at, k.at) : 500; }).sort((a, b) => a - b); return d[Math.floor(d.length * 0.6)]; };
  let best = { shift: 0, off: miss(0) };
  for (let s = -3 * 3600; s <= 3 * 3600; s += 20) { const off = miss(s); if (off < best.off - 1) best = { shift: s, off }; }
  for (let s = best.shift - 20; s <= best.shift + 20; s += 2) { const off = miss(s); if (off < best.off) best = { shift: s, off }; }
  return best.off <= 30 ? best : null;
}

/** A person on foot, in metres a second. */
const WALK = 1.4;
const NEAR = 10 * 60;
/** Further than this from a walk, a photo belongs to another day. The clock of a camera is corrected by 3 h at most. */
const OTHER = 4 * 3600_000;
/** Between two placed photos of the same walk; or beside one taken less than two minutes away. Always « estimé ». */
export function fromNeighbours(time: string, others: { time: string; where: Where }[]): Where | null {
  const t = Date.parse(`${time}Z`) / 1000;
  const all = others.map((o) => ({ ...o, dt: Date.parse(`${o.time}Z`) / 1000 - t })).filter((o) => Math.abs(o.dt) <= NEAR && (o.where.how === 'gps' || o.where.how === 'trace'));
  const before = all.filter((o) => o.dt <= 0).sort((a, b) => b.dt - a.dt)[0];
  const after = all.filter((o) => o.dt > 0).sort((a, b) => a.dt - b.dt)[0];
  if (before && after) {
    const gap = after.dt - before.dt;
    const k = -before.dt / gap;
    const [a, b] = [before.where.at, after.where.at];
    const apart = metres(a, b);
    // The person may have made a detour as long as the time allows.
    const detour = Math.sqrt(Math.max(0, (gap * WALK) ** 2 - apart ** 2)) / 2;
    const error = Math.round(Math.max(before.where.error ?? 15, after.where.error ?? 15) + Math.min(Math.min(k, 1 - k) * gap * WALK, Math.max(detour, apart / 4)));
    return { at: round7([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]), how: 'voisines', error };
  }
  const one = before ?? after;
  return one && Math.abs(one.dt) <= 120 ? { at: one.where.at, how: 'voisines', error: Math.round((one.where.error ?? 15) + Math.abs(one.dt) * WALK) } : null;
}

/** Whatever a hand has placed stays. */
export const placedByHand = (i: Item): boolean => !!i.where && !['gps', 'trace', 'voisines'].includes(i.where.how);

/** Places again every photo that has no position of its own, after a track, a clock shift or new photos. */
export function placeAll(items: Item[], routes: Route[], shift: number, worlds: Map<string, number>): Item[] {
  const own = (i: Item) => i.where?.how === 'gps' || placedByHand(i) || !i.time || i.kind === 'trace' || !!i.vague;
  const step = items.map((i): Item => {
    if (own(i)) return i;
    if (!routes.length) return i.where?.how === 'trace' ? i : { ...i, where: null };
    const world = worlds.get(i.id) ?? toWorld(i.time!);
    const where = fromTrack(world, routes, shift);
    // Placed by the track of another day, which is not kept: the one read now says nothing of it.
    if (!where && i.where?.how === 'trace' && routes.every((r) => { const s = span([r]); return !s || world < s[0] - OTHER || world > s[1] + OTHER; })) return i;
    return { ...i, where };
  });
  const known = step.flatMap((i) => (i.where && i.time && !i.vague ? [{ time: i.time, where: i.where, id: i.id }] : []));
  return step.map((i) => (i.where || own(i) ? i : { ...i, where: fromNeighbours(i.time!, known) }));
}
export const sayShift = (s: number): string => { const a = Math.abs(s); return s === 0 ? 'aucun décalage' : `${s > 0 ? 'avancer' : 'retarder'} l’appareil de ${a >= 3600 ? `${Math.floor(a / 3600)} h ` : ''}${a >= 60 ? `${Math.floor(a / 60) % 60} min ` : ''}${a % 60 ? `${a % 60} s` : ''}`.trim(); };
