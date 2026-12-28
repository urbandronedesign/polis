/**
 * The maps that go in the document: the sheets of « Cartes pour planches », with their own drawing, scale, legend and
 * sources. Asked for one after the other, kept while the window is open: a change of style asks nothing again.
 */

import { centroid } from '../data/geometry';
import { fetchContext, type ContextData } from '../context/data';
import { cellSize, FORMATS, groundBox, type Format, type Poly, type Scale } from '../context/geo';
import { MAPS, renderSheet, scalesFor, type MapKind } from '../context/sheet';
import { NotCovered, type ThemeMap } from '../context/theme';
import { GROUPS } from '../context/themes';
import { boardsOf } from '../map-layers/boards';
import type { ParcelDossier } from '../plu/fetch';
import { makeFrame, polygons } from '../volume/frame';
import type { DrawnMap, LostMap } from './model';
import type { ChosenMap, Settings } from './saved';

export interface MapEntry { id: string; title: string; scales: Scale[]; best: Scale; map: MapKind | ThemeMap; plu: boolean }
export interface MapGroup { name: string; maps: MapEntry[] }

export function mapList(d: ParcelDossier): MapGroup[] {
  const own = boardsOf(d);
  const entry = (map: MapKind | ThemeMap, plu = false): MapEntry => {
    const scales = scalesFor(map);
    const best = (typeof map !== 'string' && map.scale) || 2000;
    return { id: typeof map === 'string' ? `bati-${map}` : map.id, title: typeof map === 'string' ? MAPS[map].title : map.title, scales, best: scales.includes(best) ? best : scales[0], map, plu };
  };
  return [
    { name: 'Bâti', maps: (Object.keys(MAPS) as MapKind[]).map((k) => entry(k)) },
    ...(own.plu.length ? [{ name: 'PLU', maps: own.plu.map((m) => entry(m, true)) }] : []),
    ...GROUPS.map((g) => ({ name: g.name, maps: [...(g.name === 'Environnement' ? own.environment : []), ...g.maps].map((m) => entry(m)) })),
  ];
}
const NOT_HERE = 'cette carte n’est plus proposée par Polis';

export interface MapShelf {
  /** All the chosen maps, drawn or with the reason why not. `wait`: told before each one. */
  get(chosen: ChosenMap[], format: Settings['format'], signal: AbortSignal, wait?: (title: string, at: number, of: number) => void): Promise<(DrawnMap | LostMap)[]>;
  /** Asks again for those that failed. */
  retry(): void;
}

export function createShelf(d: ParcelDossier, label: string): MapShelf {
  const [lon, lat] = centroid(d.parcel.geometry);
  const frame = makeFrame(lon, lat);
  const parcel: Poly[] = polygons(d.parcel.geometry, frame);
  const all = mapList(d).flatMap((g) => g.maps);
  const done = new Map<string, DrawnMap | LostMap>();
  const ground = new Map<string, ContextData>();
  const failed = new Set<string>();

  async function base(format: Format, scale: Scale): Promise<ContextData> {
    const key = `${format} ${scale}`;
    const kept = ground.get(key);
    if (kept) return kept;
    const got = await fetchContext(frame, groundBox(format, scale), cellSize(scale));
    if (got.buildings.ok && got.streets.ok && got.water.ok) ground.set(key, got);
    return got;
  }
  async function draw(e: MapEntry, format: Format, scale: Scale): Promise<{ map: DrawnMap | LostMap; sure: boolean }> {
    const lost = (why: string, sure = false) => ({ map: { id: e.id, title: e.title, why }, sure });
    try {
      const data = await base(format, scale);
      const sheet = { format, scale, data, parcel, label };
      const at = new Date();
      const svg = typeof e.map === 'string' ? renderSheet({ ...sheet, kind: e.map })
        : renderSheet({ ...sheet, kind: 'theme', theme: { map: e.map, at, data: await e.map.load({ frame, lon, lat, view: groundBox(format, scale), parcel, codeInsee: d.parcel.codeInsee }) } });
      if (!svg) {
        const layer = data[MAPS[e.map as MapKind].needs];
        return lost(`non récupéré (${layer.ok ? 'données absentes' : layer.error})`);
      }
      const { w, h } = FORMATS[format];
      const source = typeof e.map === 'string' ? 'IGN, BD TOPO, Licence Ouverte 2.0' : e.map.source;
      return { map: { id: e.id, title: `${e.title}, 1:${scale}`, svg, w, h, source, plu: e.plu }, sure: data.buildings.ok && data.streets.ok && data.water.ok };
    } catch (x) {
      const err = x as Error;
      if (x instanceof NotCovered) return lost(`pas de carte ici. ${err.message} Cela ne dit rien de la situation sur place`, true);
      return lost(`non récupéré (${err.name === 'TimeoutError' ? 'le service ne répond pas' : err instanceof TypeError ? 'connexion impossible' : err.message})`);
    }
  }
  return {
    async get(chosen, format, signal, wait) {
      const out: (DrawnMap | LostMap)[] = [];
      for (const [i, c] of chosen.entries()) {
        const e = all.find((x) => x.id === c.id);
        if (!e) { out.push({ id: c.id, title: c.id, why: NOT_HERE }); continue; }
        const scale = e.scales.includes(c.scale as Scale) ? (c.scale as Scale) : e.best;
        const key = `${c.id} ${format} ${scale}`;
        const kept = done.get(key);
        if (kept) { out.push(kept); continue; }
        wait?.(e.title, i + 1, chosen.length);
        const { map, sure } = await draw(e, format, scale);
        signal.throwIfAborted();
        done.set(key, map);
        if (!sure) failed.add(key);
        out.push(map);
      }
      return out;
    },
    retry() { for (const k of failed) done.delete(k); failed.clear(); },
  };
}
