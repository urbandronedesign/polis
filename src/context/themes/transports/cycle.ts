/** Cycling facilities from OpenStreetMap, the only open source that details them everywhere in France. */

import type { Frame, Pt } from '../../../volume/frame';
import type { Box } from '../../geo';
import { bounds, overpass, type OsmAnswer, type OsmTags } from './http';

export type Facility = 'piste' | 'partagee' | 'bande' | 'velorue' | 'bus' | 'contresens';
export interface Ride { kind: Facility; name: string | null; line: Pt[] }
export interface Cycling { rides: Ride[]; day: string }

const SIDES = ['cycleway', 'cycleway:left', 'cycleway:right', 'cycleway:both'];

/** What protects a cyclist most on this way, or null when nothing is planned for them. */
export function facility(t: OsmTags): Facility | null {
  if (/^(no|dismount|private)$/.test(t.bicycle ?? '')) return null;
  // `access=no` is the general rule of a bus lane; what is said of bicycles comes first.
  if (/^(no|private)$/.test(t.access ?? '') && !/^(yes|designated)$/.test(t.bicycle ?? '') && !SIDES.some((k) => /track|lane|busway/.test(t[k] ?? ''))) return null;
  if (t.highway === 'cycleway') return t.foot === 'designated' && t.segregated === 'no' ? 'partagee' : 'piste';
  if (/^(path|footway|pedestrian|track)$/.test(t.highway ?? '')) {
    return t.bicycle !== 'designated' ? null : t.segregated === 'yes' ? 'piste' : 'partagee';
  }
  // cycleway:left:oneway and the like describe a facility; they are not one.
  const sides = SIDES.map((k) => t[k] ?? '');
  const has = (r: RegExp) => sides.some((v) => r.test(v));
  if (has(/^(track|opposite_track)$/)) return 'piste';
  if (has(/^(lane|opposite_lane)$/)) return 'bande';
  if (t.cyclestreet === 'yes' || t.bicycle_road === 'yes') return 'velorue';
  if (has(/^(share_busway|opposite_share_busway)$/) || (/^(busway|service)$/.test(t.highway ?? '') && t.bicycle === 'designated')) return 'bus';
  if (has(/^opposite$/) || (t['oneway:bicycle'] === 'no' && /^(yes|-1|1|true)$/.test(t.oneway ?? ''))) return 'contresens';
  return null;
}

export const readCycling = (a: OsmAnswer, frame: Frame): Cycling => ({
  day: a.day,
  rides: a.elements.flatMap((e) => {
    const kind = facility(e.tags ?? {});
    const line = (e.geometry ?? []).flatMap((g) => (g ? [frame.toLocal([g.lon, g.lat])] : []));
    return kind && line.length > 1 ? [{ kind, name: e.tags?.name ?? null, line }] : [];
  }),
});

export async function loadCycling(frame: Frame, b: Box): Promise<Cycling> {
  const box = `(${bounds(frame, b).join(',')})`;
  const a = await overpass(`[out:json][timeout:90];
(way[highway=cycleway]${box};way[highway][~"^cycleway(:left|:right|:both)?$"~"."]${box};way[highway][bicycle=designated]${box};way[highway]["oneway:bicycle"=no]${box};way[highway][cyclestreet=yes]${box};way[highway][bicycle_road=yes]${box};);
out tags geom;`);
  return readCycling(a, frame);
}
