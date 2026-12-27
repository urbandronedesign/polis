/** Île-de-France: stops, lines and tracks from the transport authority's open data. */

import type { Frame, Pt } from '../../../volume/frame';
import type { Box } from '../../geo';
import { bounds, chunks, idfmAll, idfmGroups, quoted, type Row } from './http';
import { groupStops, type Line, type Mode, type Network, type Platform, type Track } from './network';

const MODE: Record<string, Mode> = {
  Metro: 'metro', Tramway: 'tram', RapidTransit: 'fer', LocalTrain: 'fer', regionalRail: 'fer', Bus: 'bus',
  RailShuttle: 'autre', Funicular: 'autre', CableWay: 'autre',
};
const TRACK: Record<string, Mode> = { METRO: 'metro', TRAMWAY: 'tram', RER: 'fer', TRAIN: 'fer', TER: 'fer' };
const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');
const hex = (v: unknown): string | null => (/^[0-9a-f]{6}$/i.test(str(v)) ? `#${str(v).toLowerCase()}` : null);
const bare = (id: unknown): string => str(id).replace(/^IDFM:(monomodalStopPlace:)?/, '');

export interface IdfmRaw { served: Row[]; platforms: Row[]; lines: Row[]; rails: Row[]; buses: Row[]; doors: Row[]; doorOf: Row[]; /** Metro and tram lines with a stop anywhere in the region. */ running: Row[] }

const lonlat = (v: unknown): [number, number] | null => {
  const p = v as { lon?: unknown; lat?: unknown } | null;
  return typeof p?.lon === 'number' && typeof p.lat === 'number' ? [p.lon, p.lat] : null;
};

function paths(shape: unknown, frame: Frame): Pt[][] {
  const g = ((shape as { geometry?: unknown } | null)?.geometry ?? shape) as { type?: string; coordinates?: unknown } | null;
  const lines = g?.type === 'LineString' ? [g.coordinates as number[][]] : g?.type === 'MultiLineString' ? (g.coordinates as number[][][]) : [];
  return lines.map((l) => l.map((c): Pt => frame.toLocal(c)));
}

/** Tracks and stops name the same line differently: 12 and T12, 3bis and 3B. */
export function trackName(mode: string, name: string, long: string): string {
  if (mode === 'TRAMWAY') return `T${long.replace(/^TRAM\s*/i, '') || name}`;
  return mode === 'METRO' ? name.replace(/bis$/i, 'B') : name || long;
}

export function readIdfm(raw: IdfmRaw, frame: Frame): Network {
  // A train stop is already a zone in the source; other stops are platforms, and `arrets` says which zone they form.
  const zoneOf = new Map(raw.platforms.map((r) => [str(r.arrid), str(r.zdaid)]));
  const lines: Record<string, Line> = {};
  const known = new Map(raw.lines.map((r) => [str(r.id_line), r]));
  const platforms: Platform[] = raw.served.map((r) => {
    const at = lonlat(r.pointgeo);
    const mode = str(r.mode) ? MODE[str(r.mode)] ?? 'autre' : null;
    const id = bare(r.id);
    if (!at || !mode || !id) throw new Error('Île-de-France Mobilités : arrêt de forme inconnue');
    const l = known.get(id);
    lines[id] = {
      id, mode, name: str(r.shortname) || str(r.route_long_name) || id, color: hex(l?.colourweb_hexa), ink: hex(l?.textcolourweb_hexa),
      night: str(l?.transportsubmode) === 'nightBus',
    };
    const stop = bare(r.stop_id);
    return { zone: str(r.stop_id).includes('monomodalStopPlace') ? stop : zoneOf.get(stop) || null, name: str(r.stop_name) || 'Sans nom', mode, at: frame.toLocal(at), line: id };
  });
  if (platforms.some((p) => p.mode !== 'fer') && !raw.platforms.length) throw new Error('Île-de-France Mobilités : liste des quais vide');
  const stops = groupStops(platforms);
  const doors = new Map(raw.doors.flatMap((r) => { const p = lonlat(r.accgeopoint); return p && r.accisentry !== 'false' ? [[str(r.accid), frame.toLocal(p)] as const] : []; }));
  for (const s of stops) {
    if (s.mode === 'bus') continue;
    const own = raw.doorOf.filter((r) => s.zones.includes(str(r.zdaid))).flatMap((r) => { const p = doors.get(str(r.accid)); return p ? [p] : []; });
    if (own.length) s.doors = own;
  }
  // Tracks are published months before a line opens.
  const running = new Set(raw.running.map((r) => str(r.shortname)));
  if (!running.size) throw new Error('Île-de-France Mobilités : liste des métros et tramways vide');
  const future = new Set<string>();
  const rails = raw.rails.map((r) => ({ r, mode: TRACK[str(r.mode)] ?? ('autre' as const), name: trackName(str(r.mode), str(r.indice_lig), str(r.res_com)) })).filter(({ mode, name }) => {
    const open = (mode !== 'metro' && mode !== 'tram') || running.has(name);
    if (!open) future.add(`${mode === 'metro' ? 'métro' : 'tram'} ${name}`);
    return open;
  });
  const tracks: Track[] = [
    ...rails.flatMap(({ r, mode, name }) => paths(r.geo_shape, frame).map((line) => ({ mode, name, line }))),
    // Only buses that stop here: a replacement service or a coach may just drive through.
    ...raw.buses.filter((r) => lines[bare(r.route_id)]?.mode === 'bus' && !lines[bare(r.route_id)].night)
      .flatMap((r) => paths(r.shape, frame).map((line) => ({ mode: 'bus' as const, name: str(r.route_short_name), line }))),
  ];
  return { from: 'idfm', stops, lines, tracks, notes: ['Arrêts et lignes d’Île-de-France Mobilités. Une station compte une fois, quels que soient ses quais et ses entrées.',
    ...(future.size ? [`Voies présentes, mais aucun arrêt en service dans la région : ${[...future].join(', ')}. Tracé non dessiné.`] : [])] };
}

export async function loadIdfm(frame: Frame, b: Box): Promise<Network> {
  const box = bounds(frame, b).join(',');
  const [served, platforms, rails, buses, doors, running] = await Promise.all([
    idfmAll('arrets-lignes', `in_bbox(pointgeo,${box})`, 'id,route_long_name,stop_id,stop_name,mode,shortname,pointgeo'),
    idfmAll('arrets', `in_bbox(arrgeopoint,${box})`, 'arrid,zdaid'),
    idfmAll('traces-du-reseau-ferre-idf', `in_bbox(geo_shape,${box})`, 'geo_shape,mode,res_com,indice_lig'),
    idfmAll('traces-des-lignes-de-transport-en-commun-idfm', `in_bbox(shape,${box}) and route_type='Bus'`, 'route_id,route_short_name,shape'),
    idfmAll('acces', `in_bbox(accgeopoint,${box})`, 'accid,accgeopoint,accisentry'),
    idfmGroups('arrets-lignes', "mode in ('Metro','Tramway')", 'mode,shortname', 'mode,shortname'),
  ]);
  const some = async (all: string[], get: (list: string) => Promise<Row[]>) => (await Promise.all(chunks([...new Set(all)], 150).map((c) => get(quoted(c))))).flat();
  const [lines, doorOf] = await Promise.all([
    some(served.map((r) => bare(r.id)), (l) => idfmAll('referentiel-des-lignes', `id_line in (${l})`, 'id_line,transportsubmode,colourweb_hexa,textcolourweb_hexa')),
    some(doors.map((r) => str(r.accid)), (l) => idfmAll('relations-acces', `accid in (${l})`, 'accid,zdaid')),
  ]);
  if (served.length && !lines.length) throw new Error('Île-de-France Mobilités : liste des lignes vide');
  return readIdfm({ served, platforms, lines, rails, buses, doors, doorOf, running }, frame);
}
