/**
 * The ground of a printed plan. The buildings come from the cadastre (IGN, Parcellaire Express), as the parcel does: their
 * outlines then meet. BD TOPO's, drawn from the air, can stand 1 or 2 m beside; they are used only when the cadastre does not answer.
 * House numbers: Base Adresse Nationale. Both open (Licence Ouverte 2.0), no key.
 */

import { fetchContext, type ContextData, type Layer } from '../context/data';
import type { Geometry } from '../data/apicarto';
import type { Box } from '../context/geo';
import { polygons, type Frame, type Pt } from '../volume/frame';

export interface House { at: Pt; text: string }
export interface Ground extends ContextData {
  from: 'cadastre' | 'topo';
  houses: Layer<House>;
}
type Raw = { id?: string; geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };

const PAGE = 1000;
const MOST = 5000;
/** Every feature meeting the box, or an error: a cut answer would draw false gaps. */
async function ask(type: string, order: string, frame: Frame, b: Box): Promise<Raw[]> {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  const out: Raw[] = [];
  for (let start = 0; ; start += PAGE) {
    const q = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: type, OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', COUNT: String(PAGE), STARTINDEX: String(start), SORTBY: order, BBOX: `${[s, w, n, e].join(',')},urn:ogc:def:crs:EPSG::4326` });
    const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(40_000) });
    if (!res.ok) throw new Error(`l’IGN répond HTTP ${res.status}`);
    const json = (await res.json().catch(() => null)) as { features?: Raw[]; numberMatched?: number } | null;
    if (!Array.isArray(json?.features) || typeof json.numberMatched !== 'number') throw new Error('réponse inattendue de l’IGN');
    if (json.numberMatched > MOST) throw new Error('trop d’objets');
    out.push(...json.features);
    if (out.length >= json.numberMatched) return out;
    if (!json.features.length) throw new Error('réponse incomplète de l’IGN');
  }
}

export const toHouses = (raw: Raw[], frame: Frame): House[] => {
  const seen = new Set<string>();
  return raw.flatMap(({ geometry: g, properties: p }) => {
    const [no, c] = [String(p.numero ?? ''), g?.type === 'Point' ? (g.coordinates as number[]) : null];
    // 5000 and more are working numbers of the files, not on any door.
    if (!c || !c.every(Number.isFinite) || !/^[1-9]\d{0,3}$/.test(no) || Number(no) >= 5000) return [];
    const text = `${no}${typeof p.rep === 'string' && /^[a-z]{1,6}$/i.test(p.rep) ? ` ${p.rep.toLowerCase()}` : ''}`;
    const key = `${text} ${c.map((v) => v.toFixed(6)).join()}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ at: frame.toLocal(c), text }];
  });
};

const kept = new Map<string, Promise<Raw[]>>();
async function layer<T>(type: string, order: string, frame: Frame, b: Box, read: (r: Raw[]) => T[]): Promise<Layer<T>> {
  const key = `${type} ${frame.lon0} ${frame.lat0} ${JSON.stringify(b)}`;
  if (!kept.has(key)) kept.set(key, ask(type, order, frame, b));
  try {
    return { ok: true, items: read(await kept.get(key)!), at: new Date() };
  } catch (e) {
    kept.delete(key);
    return { ok: false, error: (e as Error).message };
  }
}

/** Never rejects: each layer says for itself whether it came. Numbers only where there is room for them on paper. */
export async function fetchGround(frame: Frame, view: Box, scale: number): Promise<Ground> {
  const b = { x0: view.x0 - 20, y0: view.y0 - 20, x1: view.x1 + 20, y1: view.y1 + 20 };
  const [base, own, houses] = await Promise.all([
    fetchContext(frame, view, 20),
    layer('CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment', 'gid', frame, b, (r) => r.filter((f) => f.geometry).map((f) => ({ polys: polygons(f.geometry as Geometry, frame) }) as Ground['buildings'] extends Layer<infer B> ? B : never)),
    scale <= 1000 ? layer('BAN.DATA.GOUV:ban', 'id', frame, b, (r) => toHouses(r, frame)) : Promise.resolve<Layer<House>>({ ok: true, items: [], at: new Date() }),
  ]);
  // An empty cadastre where BD TOPO has buildings is a hole in the file, not empty land.
  const good = own.ok && (own.items.length > 0 || !(base.buildings.ok && base.buildings.items.length));
  return { ...base, ...(good ? { buildings: own, from: 'cadastre' as const } : { from: 'topo' as const }), houses };
}
/** What to write under the plan when parcel and buildings do not have the same source. */
export const OFFSET = 'Bâtiments vus d’avion (BD TOPO), parcelle du cadastre : 1 à 2 m d’écart possibles entre leurs traits.';
