/** Elsewhere in France: stops, lines and tracks as OpenStreetMap volunteers drew them. */

import type { Frame, Pt } from '../../../volume/frame';
import type { Box } from '../../geo';
import { bounds, overpass, type OsmAnswer, type OsmElement, type OsmTags } from './http';
import { groupStops, type Line, type Mode, type Network, type Platform, type Track } from './network';

const ROUTE: Record<string, Mode> = { train: 'fer', subway: 'metro', tram: 'tram', light_rail: 'tram', bus: 'bus', trolleybus: 'bus', coach: 'bus' };
const RAIL = /^(rail|subway|tram|light_rail|funicular|monorail|narrow_gauge)$/;

/** Modes a stop says it serves, when no line lists it. */
export function modesOf(t: OsmTags): Mode[] {
  const out = new Set<Mode>();
  if (t.station === 'subway' || t.subway === 'yes') out.add('metro');
  if (t.railway === 'tram_stop' || t.tram === 'yes' || t.light_rail === 'yes' || t.station === 'light_rail') out.add('tram');
  // A `train=yes` on a metro platform is not enough: a metro station must never read as a railway station.
  if (/^(station|halt)$/.test(t.railway ?? '') && !out.size && (!t.station || t.station === 'train')) out.add('fer');
  if (t.highway === 'bus_stop' || t.bus === 'yes' || t.trolleybus === 'yes') out.add('bus');
  return [...out];
}

const colour = (v = ''): string | null => (/^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);

function lineOf(e: OsmElement): Line {
  const t = e.tags ?? {};
  const mode = ROUTE[t.route] ?? 'autre';
  const far = mode === 'fer' && /high_speed|long_distance|national|international|night/.test(t.service ?? '') && !/^TER/.test(t.network ?? '');
  // Volunteers draw one route per direction and per branch: the name joins them.
  const name = far ? 'grandes lignes' : t.ref || t.name || 'sans numéro';
  return { id: `${mode} ${far ? '' : t.network ?? t.operator ?? ''} ${name}`, name, mode, color: far ? null : colour(t.colour), ink: null, night: t.by_night === 'only' };
}

/** `answer` lists each route followed by the ids of its members in the box, then the members themselves. */
export function readOsm(answer: OsmAnswer, frame: Frame): Network {
  const lines: Record<string, Line> = {};
  const linesOf = new Map<string, Set<string>>();
  const things: OsmElement[] = [];
  let line: Line | null = null;
  for (const e of answer.elements) {
    if (e.type === 'relation') {
      line = lineOf(e);
      if (/open tour|sightseeing|touristi/i.test(`${e.tags?.network} ${e.tags?.operator} ${e.tags?.name}`)) line = null;
      else lines[line.id] = lines[line.id] ?? line;
    } else if (e.lat === undefined && !e.geometry) {
      const key = `${e.type}${e.id}`;
      if (line) linesOf.set(key, (linesOf.get(key) ?? new Set()).add(line.id));
    } else things.push(e);
  }
  const platforms: Platform[] = [];
  const nameless: Platform[] = [];
  const doors: Pt[] = [];
  const tracks: Track[] = [];
  for (const e of things) {
    const t = e.tags ?? {};
    const ids = [...(linesOf.get(`${e.type}${e.id}`) ?? [])];
    const pts = e.type === 'way' ? (e.geometry ?? []).flatMap((g) => (g ? [frame.toLocal([g.lon, g.lat])] : [])) : [frame.toLocal([e.lon!, e.lat!])];
    if (!pts.length) continue;
    if (t.railway === 'subway_entrance') { doors.push(pts[0]); if (!ids.length) continue; }
    if (e.type === 'way' && (t.highway || RAIL.test(t.railway ?? '') || t.route || t.aerialway) && t.highway !== 'platform' && t.public_transport !== 'platform') {
      // One stroke per way and mode, whatever the number of lines: they lie on top of each other.
      for (const mode of new Set(ids.map((i) => lines[i].mode))) {
        const own = ids.filter((i) => lines[i].mode === mode && !lines[i].night);
        if (own.length) tracks.push({ mode, name: [...new Set(own.map((i) => lines[i].name))].join(', '), line: pts });
      }
      continue;
    }
    const at: Pt = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    const add = (mode: Mode, id: string | null) => (t.name ? platforms : nameless).push({ zone: null, name: t.name ?? 'Sans nom', mode, at, line: id });
    ids.forEach((i) => add(lines[i].mode, i));
    if (!ids.length) modesOf(t).forEach((m) => add(m, null));
  }
  // An unnamed platform belongs to the named stop beside it.
  let lost = 0;
  for (const p of nameless) {
    let best: Platform | null = null;
    let d = 80;
    for (const q of platforms) {
      const e = Math.hypot(q.at[0] - p.at[0], q.at[1] - p.at[1]);
      if (q.mode === p.mode && q.name !== 'Sans nom' && e < d) { d = e; best = q; }
    }
    if (!best) lost++;
    platforms.push({ ...p, name: best?.name ?? 'Sans nom' });
  }
  const stops = groupStops(platforms);
  const metro = stops.filter((s) => s.mode === 'metro');
  const entries = new Map<(typeof metro)[number], Pt[]>();
  for (const p of doors) {
    let best: (typeof metro)[number] | null = null;
    let d = 250;
    for (const s of metro) { const e = Math.hypot(s.at[0] - p[0], s.at[1] - p[1]); if (e < d) { d = e; best = s; } }
    if (best) entries.set(best, [...(entries.get(best) ?? []), p]);
  }
  entries.forEach((p, s) => { s.doors = p; });
  const bare = stops.filter((s) => !s.lines.length).length;
  return {
    from: 'osm', stops, lines, tracks,
    notes: [
      `Arrêts et lignes : OpenStreetMap, état du ${answer.day}, saisis par des bénévoles. Des arrêts ou des lignes peuvent manquer : comparez avec le plan du réseau local.`,
      ...(bare ? [`${bare} arrêt${bare > 1 ? 's' : ''} sans ligne indiquée.`] : []),
      ...(lost ? ['Certains arrêts n’ont pas de nom dans la source.'] : []),
    ],
  };
}

export async function loadOsm(frame: Frame, b: Box): Promise<Network> {
  const box = `(${bounds(frame, b).join(',')})`;
  // Members are listed by id and drawn once: asking for each route's full outline weighs a hundred times more.
  return readOsm(await overpass(`[out:json][timeout:90];
rel[type=route][route~"^(bus|coach|trolleybus|tram|subway|light_rail|train|monorail|funicular|aerialway|ferry)$"][network!~"flixbus|blablacar",i]${box}->.r;
foreach.r->.o(.o out tags;(node(r.o)${box};way(r.o)${box};);out ids;);
(node(r.r)${box};way(r.r)${box};node[highway=bus_stop]${box};node[railway~"^(station|halt|tram_stop|subway_entrance)$"]${box};);
out geom;`), frame);
}
