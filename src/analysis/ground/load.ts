/** What is asked of IGN and BRGM for « Sol et plantes ». Every answer is kept a month (data/cache.ts); a failure never is. */

import { cached } from '../../data/cache';
import { gatewayKey } from '../../data/gateway';
import type { Poly } from '../../context/geo';
import { fetchContext } from '../../context/data';
import { lonLat, type LonLatBox } from '../../context/themes/environnement/shared';
import type { Frame, Pt } from '../../volume/frame';
import { REACH, SIDE } from './cover';
import type { Answer, Ask, Counted } from './worker';

const MONTH = 30 * 24 * 60 * 60 * 1000;
const VIEW = { x0: -REACH, y0: -REACH, x1: REACH, y1: REACH };
const RADIUS = 6378137;
const east = (lon: number) => (lon * Math.PI * RADIUS) / 180;
const north = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * RADIUS;

const wms = (layer: string, format: string, crs: string, box: number[]) => `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({
  SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: crs, WIDTH: String(SIDE), HEIGHT: String(SIDE), FORMAT: format, TRANSPARENT: 'true', BBOX: box.join(','),
})}`;
const flat = (b: LonLatBox) => [east(b.w), north(b.s), east(b.e), north(b.n)];

/** The three editions IGN serves, oldest first, and where the dates of their flights are written. */
export const EDITIONS = [
  { layer: 'IGNF_COSIA_2017-2020', from: 2017, to: 2020, flights: 'GRAPHE.2016-2020' },
  { layer: 'IGNF_COSIA_2021-2023', from: 2021, to: 2023, flights: 'GRAPHE.2021-2023' },
  { layer: 'IGNF_COSIA_2024-2026', from: 2024, to: 2026, flights: 'GRAPHE-MOSAIQUAGE' },
];
export interface Edition { /** « 2024 », or « entre 2024 et 2026 » when the flight is not known. */ when: string; /** Newest of all. */ now: boolean; cover: string }

/** Year of the photographs at a point, or null: worth saying, not worth failing for. The departments overlap: only the parcel's own counts. */
async function yearOf(e: (typeof EDITIONS)[number], frame: Frame, dep: string): Promise<number | null> {
  const [lon, lat] = frame.toLonLat([0, 0]);
  return cached(`vol:${e.flights}:${lon.toFixed(4)},${lat.toFixed(4)}`, MONTH, async () => {
    const d = 1e-5;
    const q = new URLSearchParams({
      SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `ORTHOIMAGERY.ORTHOPHOTOS.${e.flights}:graphe_bdortho`, OUTPUTFORMAT: 'application/json', COUNT: '40',
      BBOX: `${lat - d},${lon - d},${lat + d},${lon + d},urn:ogc:def:crs:EPSG::4326`,
    });
    const res = await fetch(`https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const all = ((await res.json()) as { features: { properties: { dep?: string; pva?: number } }[] }).features.map((f) => f.properties);
    const year = Math.max(...all.filter((p) => p.dep === dep && p.pva! >= e.from && p.pva! <= e.to).map((p) => p.pva!));
    if (!Number.isFinite(year)) throw new Error('date absente');
    return year;
  }).catch(() => null);
}

export interface Loaded { editions: Edition[]; /** Editions that did not come. */ lost: string[]; laser: string | null; at: Date; counted: Counted; block: boolean; streets: boolean }

export function createReader() {
  let worker: Worker | null = null;
  let id = 0;
  const waiting = new Map<number, { done: (a: Answer) => void; fail: (e: Error) => void }>();
  const ask = (q: Ask extends infer A ? (A extends unknown ? Omit<A, 'id'> : never) : never): Promise<Answer> => new Promise((done, fail) => {
    if (!worker) {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Answer>) => {
        const w = waiting.get(data.id);
        waiting.delete(data.id);
        if ('error' in data) w?.fail(new Error(data.error)); else w?.done(data);
      };
      worker.onerror = () => { for (const w of waiting.values()) w.fail(new Error('calcul interrompu par le navigateur')); waiting.clear(); };
    }
    waiting.set(++id, { done, fail });
    worker.postMessage({ ...q, id, key: gatewayKey() } as Ask);
  });
  const text = async (q: Parameters<typeof ask>[0]): Promise<string> => { const a = await ask(q); if ('text' in a) return a.text; throw new Error('réponse inattendue'); };

  return {
    async load(frame: Frame, parcel: Poly[], codeInsee: string): Promise<Loaded> {
      const b = lonLat(frame, VIEW);
      const at = `${frame.lon0.toFixed(6)},${frame.lat0.toFixed(6)}`;
      const dep = codeInsee.startsWith('97') ? codeInsee.slice(0, 3) : codeInsee.slice(0, 2);
      const [maps, years, laser, around] = await Promise.all([
        Promise.allSettled(EDITIONS.map((e) => cached(`sol:${e.layer}:${at}`, MONTH, () => text({ type: 'cover', url: wms(e.layer, 'image/png', 'EPSG:3857', flat(b)) })))),
        Promise.all(EDITIONS.map((e) => yearOf(e, frame, dep))),
        cached(`sol:lidar:${at}`, MONTH, () => text({
          type: 'laser', classes: wms('IGNF_LIDAR-HD_CLASS', 'image/png', 'EPSG:3857', flat(b)),
          heights: wms('IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G', 'image/x-bil;bits=32', 'EPSG:4326', [b.s, b.w, b.n, b.e]),
        })).catch(() => null),
        fetchContext(frame, VIEW, 0),
      ]);
      const said = (k: number) => (years[k] ? String(years[k]) : `entre ${EDITIONS[k].from} et ${EDITIONS[k].to}`);
      const editions = maps.flatMap((m, k): Edition[] => (m.status === 'fulfilled' ? [{ when: said(k), now: k === EDITIONS.length - 1, cover: m.value }] : []));
      if (!editions.length) throw (maps[EDITIONS.length - 1] as PromiseRejectedResult).reason;
      const streets = around.streets.ok ? around.streets.items : null;
      const got = await ask({
        type: 'count', covers: editions.map((e) => e.cover), laser, parcel, streets: streets && streets.map(({ line, width, nature }) => ({ line, width, nature })),
        buildings: around.buildings.ok ? around.buildings.items.flatMap((x) => x.polys) : null,
      });
      if (!('counted' in got)) throw new Error('réponse inattendue');
      return {
        editions, lost: EDITIONS.flatMap((_, k) => (maps[k].status === 'rejected' ? [said(k)] : [])), laser, at: new Date(), counted: got.counted,
        streets: !!streets, block: !!got.counted.dates[0].shares.ilot,
      };
    },
    stop(): void { worker?.terminate(); worker = null; for (const w of waiting.values()) w.fail(new Error('arrêté')); waiting.clear(); },
  };
}

// --- the underground ------------------------------------------------------------

export interface Bore { ref: string; at: Pt; away: number; kind: string; depth: number | null; year: string | null; /** Depth of the water that day (m under the ground). */ water: number | null; waterYear: string | null; log: boolean }
export interface Under { rock: string | null; bores: Bore[]; /** All of them in the square, before the nearest are kept. */ count: number }

export const UNDER_SOURCE = 'BRGM : Banque du sous-sol (BSS) et carte lithologique simplifiée au 1/1 000 000. Consultation libre ; licence non précisée par le service.';
const NATURE: Record<string, string> = { FORAGE: 'Forage', PUITS: 'Puits', SONDAGE: 'Sondage', QUALITOMETRE: 'Point de mesure', PIEZOMETRE: 'Piézomètre' };

/** GML read by name: a few flat fields, no browser parser needed. */
export function readBores(gml: string, frame: Frame): Bore[] {
  const of = (m: string, name: string) => { const v = m.match(new RegExp(`<ms:${name}>([^<]*)</ms:${name}>`))?.[1]?.trim(); return v ? v : null; };
  const num = (v: string | null) => { const n = v === null ? NaN : Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };
  const year = (v: string | null) => (v && /^\d{4}/.test(v) ? v.slice(0, 4) : null);
  return gml.split('<wfs:member>').slice(1).flatMap((m): Bore[] => {
    const [lon, lat, ref] = [num2(of(m, 'longitude')), num2(of(m, 'latitude')), of(m, 'reference')];
    if (lon === null || lat === null || !ref || of(m, 'confidentialite') === 'Confidentiel') return [];
    const at = frame.toLocal([lon, lat]);
    const depth = num(of(m, 'prof_atteinte'));
    const kind = of(m, 'nature') ?? '';
    return [{
      ref, at, away: Math.hypot(...at), kind: NATURE[kind] ?? (kind ? kind[0] + kind.slice(1).toLowerCase() : 'Ouvrage'), depth: depth || null, year: year(of(m, 'date_realisation')),
      water: num(of(m, 'prof_eau_sol')), waterYear: year(of(m, 'date_eau_sol')), log: of(m, 'coupe_geologique') === 'Presente',
    }];
  }).sort((a, b) => a.away - b.away);
}
const num2 = (v: string | null): number | null => { const n = Number(v ?? NaN); return Number.isFinite(n) ? n : null; };
/** The portal, where a reference is searched by hand: the direct pages (ficheinfoterre.brgm.fr) did not answer when tried. */
export const PORTAL = 'https://infoterre.brgm.fr/';

/** Within 300 m of the parcel. */
export async function loadUnder(frame: Frame): Promise<Under> {
  const ask = async (type: string, half: number, count: number): Promise<string> => {
    const b = lonLat(frame, { x0: -half, y0: -half, x1: half, y1: half });
    const q = new URLSearchParams({
      SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `ms:${type}`, COUNT: String(count), SRSNAME: 'EPSG:4326', BBOX: `${b.s},${b.w},${b.n},${b.e},urn:ogc:def:crs:EPSG::4326`,
    });
    const res = await fetch(`https://geoservices.brgm.fr/geologie?${q}`, { signal: AbortSignal.timeout(30_000) });
    const got = await res.text();
    if (!res.ok || !got.includes('FeatureCollection')) throw new Error('le BRGM ne répond pas comme prévu');
    return got;
  };
  return cached(`soussol:${frame.lon0.toFixed(6)},${frame.lat0.toFixed(6)}`, MONTH, async () => {
    const [bores, rock] = await Promise.all([ask('BSS_TOTAL_SANS_LABEL', 300, 500), ask('LITHO_1M_SIMPLIFIEE', 1, 1)]);
    const all = readBores(bores, frame).filter((x) => x.away <= 300);
    return { rock: rock.match(/<ms:DESCR>([^<]+)</)?.[1] ?? null, bores: all.slice(0, 6), count: all.length };
  });
}
