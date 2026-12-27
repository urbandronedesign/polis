/**
 * Road noise from the strategic noise maps of 2022 (EU directive 2002/49/CE).
 * Two publishers share the country: DRIEAT gives the Métropole du Grand Paris as outlines,
 * Cerema gives everything else as a picture whose colours are the noise bands.
 */

import type { Frame, Pt } from '../../../volume/frame';
import { ccw, open } from '../../../volume/frame';
import { PAPER, HAIRLINE, type Klass } from '../../classes';
import type { Poly } from '../../geo';
import { NotCovered, theme, type ThemeMap, type ThemeRequest } from '../../theme';
import { at, buildingsOf, contour, get, gridOver, grownBox, lonLat, meets, outlines, paint, percent, share, steps, WARM, type Grid, type LonLatBox } from './shared';

export type Index = 'LD' | 'LN';
const FIRST = { LD: 55, LN: 50 } as const;
export const BANDS: Record<Index, Klass[]> = {
  LD: steps('lden', WARM, ['55 à 60 dB(A)', '60 à 65 dB(A)', '65 à 70 dB(A)', '70 à 75 dB(A)', '75 dB(A) et plus']),
  LN: steps('ln', WARM, ['50 à 55 dB(A)', '55 à 60 dB(A)', '60 à 65 dB(A)', '65 à 70 dB(A)', '70 dB(A) et plus']),
};

// --- Grand Paris: outlines -----------------------------------------------------

/** One service per département. Boxes: what each one covers, a little widened. */
const DRIEAT: { id: string; box: LonLatBox; layers: (i: Index) => string[] }[] = [
  { id: '63989501-bf01-4322-b948-5cd1b8b03e05', box: { w: 2.21, s: 48.81, e: 2.48, n: 48.91 }, layers: (i) => [`R_A_${i}_S_075`] },
  { id: '9fefedd4-54ef-4693-9e99-ef08280ef134', box: { w: 2.13, s: 48.72, e: 2.35, n: 48.96 }, layers: (i) => [`R_A_${i}_S_092`] },
  { id: 'a87ab20c-d686-4b3a-af87-49b97a8a1f6f', box: { w: 2.28, s: 48.80, e: 2.62, n: 49.02 }, layers: (i) => [`R_A_${i}_S_093`, `R_A04_A_${i}_S_093`] },
  { id: '142e9f08-6a20-4cd8-946f-14a9825d54d6', box: { w: 2.29, s: 48.68, e: 2.63, n: 48.88 }, layers: (i) => [`R_A_${i}_S_094`] },
  { id: '41c9a524-ed75-49f0-8fce-5ff4322d6e02', box: { w: 2.30, s: 48.63, e: 2.43, n: 48.76 }, layers: (i) => [`R_A_${i}_S_091`] },
  { id: 'b5ed8b99-04a5-4cad-82c4-f292cdbe3d70', box: { w: 2.18, s: 48.89, e: 2.31, n: 48.98 }, layers: (i) => [`R_A_${i}_S_095`] },
];

export interface Zone { from: number; poly: Poly }

/** Reads the noise zones of a GML answer (latitude first). Throws when it is not one, or not whole. */
export function readZones(gml: string, frame: Frame, index: Index): Zone[] {
  const [matched, returned] = ['Matched', 'Returned'].map((k) => /^\d+$/.exec(new RegExp(`number${k}="(\\w+)"`).exec(gml)?.[1] ?? '')?.[0]);
  if (!/<\/wfs:FeatureCollection>\s*$/.test(gml) || !matched || matched !== returned) throw new Error('DRIEAT : réponse incomplète');
  const members = gml.split('<wfs:member>').slice(1);
  if (members.length !== Number(matched)) throw new Error('DRIEAT : réponse incomplète');
  return members.flatMap((m) => {
    // The zone's own name ends with its level (…-LD55). Its "legende" is that level too, except for the A4
    // motorway, where it is a code; tag names are in capitals for one département.
    // Level 0: slivers of a few square metres in Paris, below the first band.
    const [, kind, under, level] = /<ms:idzonbruit>[^<]*-(LD|LN)(&lt;)?(\d+)</i.exec(m) ?? [];
    const legend = Number(/<ms:legende>(\d+)</i.exec(m)?.[1]);
    const from = Number(level);
    if (kind !== index || !(from === 0 || (from >= 40 && from <= 80 && from % 5 === 0)) || (legend >= 40 && legend !== from)) throw new Error('DRIEAT : classe de bruit inattendue');
    if (under || from < FIRST[index]) return [];
    return m.split('<gml:Polygon').slice(1).flatMap((p) => {
      const rings = [...p.matchAll(/<gml:posList[^>]*>([^<]+)</g)].map(([, list]) => {
        const v = list.trim().split(/\s+/).map(Number);
        if (v.length % 2 || !v.every(Number.isFinite)) throw new Error('DRIEAT : géométrie illisible');
        const ring: Pt[] = [];
        for (let i = 0; i + 1 < v.length; i += 2) ring.push(frame.toLocal([v[i + 1], v[i]]));
        return ccw(open(ring));
      });
      if (!rings.length) throw new Error('DRIEAT : géométrie illisible');
      const [ring, ...holes] = rings;
      return ring.length < 3 ? [] : [{ from, poly: { ring, holes: holes.filter((h) => h.length >= 3) } }];
    });
  });
}

async function grandParis(r: ThemeRequest, index: Index): Promise<{ zones: Zone[]; a4: boolean }> {
  const b = lonLat(r.frame, r.view);
  const asked = DRIEAT.filter((d) => meets(d.box, b));
  const layers = asked.flatMap((d) => d.layers(index).map((layer) => ({ d, layer })));
  const zones = await Promise.all(layers.map(async ({ d, layer }) => {
    const q = new URLSearchParams({
      SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: `ms:N_BRUIT_ZBR_INFRA_${layer}`, SRSNAME: 'urn:ogc:def:crs:EPSG::4326',
      BBOX: `${b.s},${b.w},${b.n},${b.e},urn:ogc:def:crs:EPSG::4326`,
    });
    const url = `https://ogc.geo-ide.developpement-durable.gouv.fr/wxs?map=/opt/data/stack/mapfiles/1.4/org_3954051/fr-120066022-orphan-${d.id}.internet.map&${q}`;
    let gml = '';
    // The service now and then answers nothing at all, with a success code; asked again, it does.
    for (let i = 0; i < 3 && !gml; i++) gml = await (await get('DRIEAT', url)).text();
    return readZones(gml, r.frame, index);
  }));
  return { zones: zones.flat(), a4: layers.some(({ layer }, i) => layer.includes('A04') && zones[i].length > 0) };
}

// --- rest of France: picture tiles -----------------------------------------------

/** Finest level Cerema publishes: 9.55 m a pixel at the equator, 6 to 7 m in France. */
const LEVEL = 14;
const SIDE = 256;
const COLOURS: Record<Index, number[][]> = {
  LD: [[255, 255, 0], [255, 169, 0], [255, 0, 0], [213, 0, 255], [149, 0, 100]],
  LN: [[185, 255, 115], [255, 255, 0], [255, 169, 0], [255, 0, 0], [213, 0, 255]],
};

/**
 * Band of each pixel: 0 = nothing drawn, 1 = first band… The picture softens its edges by mixing
 * colours: such a pixel takes the mean of its plain neighbours, which puts the edge back in place.
 */
export function readBands(rgba: Uint8ClampedArray, w: number, index: Index): Float32Array {
  const out = new Float32Array(rgba.length / 4).fill(-1);
  let [plain, mixed] = [0, 0];
  for (let i = 0; i < out.length; i++) {
    const a = rgba[i * 4 + 3];
    if (!a) { out[i] = 0; continue; }
    // Plain areas are drawn at half opacity.
    const k = a > 120 ? COLOURS[index].findIndex((c) => c.every((v, j) => Math.abs(v - rgba[i * 4 + j]) <= 4)) : -1;
    if (k >= 0) { out[i] = k + 1; plain++; } else mixed++;
  }
  // Nothing else than edges: the publisher has changed its colours.
  if (mixed > 400 && plain < mixed / 4) throw new Error('Cerema : couleurs inattendues');
  const first = out.slice();
  for (let i = 0; i < out.length; i++) {
    if (first[i] >= 0) continue;
    let [sum, n] = [0, 0];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const c = (i % w) + dc;
        const v = c < 0 || c >= w ? -1 : first[i + dr * w + dc] ?? -1;
        if (v >= 0) { sum += v; n++; }
      }
    }
    out[i] = n ? sum / n : 1;
  }
  return out;
}

const size = SIDE * 2 ** LEVEL;
const toPixel = ([lon, lat]: [number, number]): Pt => [((lon + 180) / 360) * size, ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * size];
const toLonLat = ([x, y]: Pt): [number, number] => [(x / size) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI];

/** Areas reaching each band, from the first; null where none does. */
async function national(r: ThemeRequest, index: Index): Promise<(Poly | null)[]> {
  const around = lonLat(r.frame, grownBox(r.view, 30));
  const [a, b] = [toPixel([around.w, around.n]), toPixel([around.e, around.s])];
  const [c0, r0, c1, r1] = [a[0], a[1], b[0], b[1]].map((v) => Math.floor(v / SIDE));
  const w = (c1 - c0 + 1) * SIDE;
  const h = (r1 - r0 + 1) * SIDE;
  const canvas = new OffscreenCanvas(w, h);
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const tiles: Promise<void>[] = [];
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      tiles.push((async () => {
        const res = await get('Cerema', `https://cartagene.cerema.fr/server/rest/services/Hosted/n_bruit_zbr_infra_r_a_${index.toLowerCase()}_s_fra/MapServer/tile/${LEVEL}/${row}/${col}`);
        if (!/^image\/png/.test(res.headers.get('content-type') ?? '')) throw new Error('Cerema : réponse inattendue');
        const img = await createImageBitmap(await res.blob());
        if (img.width !== SIDE || img.height !== SIDE) throw new Error('Cerema : réponse inattendue');
        g.drawImage(img, (col - c0) * SIDE, (row - r0) * SIDE);
      })());
    }
  }
  await Promise.all(tiles);
  // In pixels first (north up, hence the minus), then on the ground.
  const grid: Grid = { x0: c0 * SIDE + 0.5, y0: -(r0 * SIDE + 0.5), cell: 1, w, h, z: readBands(g.getImageData(0, 0, w, h).data, w, index) };
  const local = (p: Pt): Pt => r.frame.toLocal(toLonLat([p[0], -p[1]]));
  return [1, 2, 3, 4, 5].map((k) => {
    const p = contour(grid, k - 0.5, 2, 0.45);
    return p && { ring: p.ring.map(local), holes: p.holes.map((q) => q.map(local)) };
  });
}

// --- the maps ------------------------------------------------------------------

export interface Noise {
  /** Areas of each band, or of that band and above: drawn from the first to the last, the loudest stays on top. */
  bands: Poly[][];
  grid: Grid;
  buildings: Poly[];
  /** Loudest band touching the parcel: 0 = none; null without a parcel. */
  parcel: number | null;
  /** All the noise shown comes from the finer Grand Paris maps. */
  grandParis: boolean;
  a4: boolean;
}

/** Loudest band met by the parcel: along its outline every 2 m, and inside. */
export function loudest(parcel: Poly[], grid: Grid): number {
  const own = gridOver({ x0: grid.x0 - grid.cell / 2, y0: grid.y0 - (grid.h - 0.5) * grid.cell, x1: grid.x0 + (grid.w - 0.5) * grid.cell, y1: grid.y0 + grid.cell / 2 }, grid.cell);
  paint(own, parcel, 1);
  let max = 0;
  own.z.forEach((v, i) => { if (v) max = Math.max(max, grid.z[i] || 0); });
  for (const { ring } of parcel) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) || 1;
      for (let k = 0; k < n; k++) max = Math.max(max, at(grid, [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) || 0);
    });
  }
  return max;
}

async function load(r: ThemeRequest, index: Index): Promise<Noise> {
  if (/^97[578]|^98/.test(r.codeInsee ?? '')) throw new NotCovered('Cette source ne couvre pas ce territoire.');
  const [paris, rest, buildings] = await Promise.all([grandParis(r, index), national(r, index), buildingsOf(r)]);
  const bands = BANDS[index].map((_, i) => [
    ...(rest[i] ? [rest[i]!] : []),
    ...paris.zones.filter((z) => Math.min(4, (z.from - FIRST[index]) / 5) === i).map((z) => z.poly),
  ]);
  const grid = gridOver(r.view, Math.max(1, (r.view.x1 - r.view.x0) / 900));
  bands.forEach((polys, i) => paint(grid, polys, i + 1));
  return { bands, grid, buildings, parcel: r.parcel.length ? loudest(r.parcel, grid) : null, grandParis: paris.zones.length > 0 && !rest.some(Boolean), a4: paris.a4 };
}

function noiseMap(index: Index): ThemeMap {
  const day = index === 'LD';
  const low = `Non calculé, ou moins de ${FIRST[index]} dB(A)`;
  const quiet: Klass = { id: 'vide', label: low, fill: PAPER };
  return theme<Noise>({
    id: day ? 'bruit-lden' : 'bruit-ln',
    title: day ? 'Bruit routier, jour et nuit' : 'Bruit routier, la nuit',
    legend: day ? 'Niveau moyen sur 24 h (Lden) · part de la carte' : 'Niveau moyen de 22 h à 6 h (Ln) · part de la carte',
    source: 'cartes de bruit stratégiques 2022 : DRIEAT Île-de-France (Grand Paris), Cerema (reste de la France), Licence Ouverte 2.0.',
    scale: 5000,
    missing: 'Bruit routier : non récupéré',
    load: (r) => load(r, index),
    draw(d, t) {
      const classes = BANDS[index];
      const empty = d.bands.every((b) => !b.length);
      const w = +(0.2 * t.k).toFixed(2);
      return {
        body: classes.map((c, i) => t.areas(c, d.bands[i])).join('') + outlines(t, d.buildings),
        rows: [
          { c: quiet, value: percent(share(d.grid, t.view, (v) => v === 0)), swatch: (x, y, sw, h) => `<rect x="${x}" y="${y}" width="${sw}" height="${h}" fill="${PAPER}" stroke="${HAIRLINE}" stroke-width="${w}"/>` },
          ...classes.map((c, i) => ({ c, value: percent(share(d.grid, t.view, (v) => v === i + 1)) })),
        ],
        total: d.parcel === null ? undefined : `Au plus fort sur la parcelle : ${d.parcel ? classes[d.parcel - 1].label : `non calculé, ou moins de ${FIRST[index]} dB(A)`}`,
        notes: [
          ...(d.a4 ? ['Autoroute A4 à péage : publiée avec des classes plus larges, qui peuvent être sous-estimées ici de 5 dB.'] : []),
          'Bruit calculé, pas mesuré, à 4 m du sol. Il ne compte que les grandes routes et rues (plus de 3 millions de véhicules par an).',
          ...(empty ? ['Aucune zone de bruit publiée ici.'] : []),
          'Un blanc ne veut donc pas dire « calme » : petites rues, trains, avions et voisinage n’y sont pas.',
          day ? 'Lden : le soir compte 5 dB de plus, la nuit 10. Valeur limite pour une route : 68 dB(A).' : 'Valeur limite pour une route, la nuit : 62 dB(A).',
          ...(d.grandParis ? [] : ['Carte nationale, précise à 7 m environ : ne la lisez pas façade par façade. Autoroutes à péage non comprises.']),
        ],
      };
    },
    read(d, p) {
      const v = at(d.grid, p);
      return Number.isNaN(v) ? '' : v ? `${BANDS[index][v - 1].label} (bruit routier calculé)` : low;
    },
  });
}

export const lden = noiseMap('LD');
export const ln = noiseMap('LN');
