/**
 * Trees and shrubs seen from the air: IGN's LiDAR HD, gardens and private courtyards included.
 * Two pictures of the same survey: what each point is (vegetation, building, ground) and its height above ground.
 */

import type { Klass } from '../../classes';
import type { Box, Poly } from '../../geo';
import { NotCovered, theme, type ThemeRequest } from '../../theme';
import { at, contour, fr, get, GREEN, gridOver, grownBox, lonLat, percent, rank, share, steps, unknown, type Grid } from './shared';

export const LIMITS = [3, 8, 15, 22];
const CLASSES: Klass[] = steps('vegetation', GREEN, ['Moins de 3 m (arbustes, haies)', '3 à 8 m', '8 à 15 m', '15 à 22 m', '22 m et plus']);
const OUT = unknown('vegetation-hors', 'Pas encore de relevé classé');
/** Colour of "végétation moyenne et haute" in IGN's legend: from 50 cm up. */
const VEGETATION = [70, 150, 60];
/** Heaviest survey asked for: 3 million cells, 12 MB. */
const MOST = 3e6;

/** 1 = vegetation, 0 = something else, -1 = nothing drawn. */
export function readClasses(rgba: Uint8ClampedArray): Int8Array {
  const out = new Int8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    out[i] = rgba[i * 4 + 3] < 128 ? -1 : +VEGETATION.every((v, j) => Math.abs(v - rgba[i * 4 + j]) <= 3);
  }
  return out;
}

/** Small gaps are walls and shadows; a whole square of 30 m without a point has not been surveyed or sorted yet. */
export function unseen(cls: Int8Array, height: Float32Array, w: number, h: number, cell: number): Uint8Array {
  const out = new Uint8Array(cls.length);
  const n = Math.max(2, Math.round(30 / cell));
  for (let r0 = 0; r0 < h; r0 += n) {
    for (let c0 = 0; c0 < w; c0 += n) {
      const cells: number[] = [];
      for (let r = r0; r < Math.min(h, r0 + n); r++) for (let c = c0; c < Math.min(w, c0 + n); c++) cells.push(r * w + c);
      const none = cells.every((i) => cls[i] < 0);
      for (const i of cells) out[i] = +(none || !(height[i] > -500));
    }
  }
  return out;
}

/** Share of the 3 × 3 cells around that are vegetation reaching `limit`: its half line is the outline, without the crumbs. */
export function crown(cls: Int8Array, height: Float32Array, w: number, h: number, limit: number): Float32Array {
  const own = Uint8Array.from(cls, (v, i) => +(v === 1 && height[i] >= limit));
  const out = new Float32Array(own.length);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      let n = 0;
      for (let y = Math.max(0, r - 1); y <= Math.min(h - 1, r + 1); y++) for (let x = Math.max(0, c - 1); x <= Math.min(w - 1, c + 1); x++) n += own[y * w + x];
      out[r * w + c] = n / 9;
    }
  }
  return out;
}

interface Canopy { grid: Grid; levels: (Poly | null)[]; hole: Poly | null; flown: string | null; cell: number }

const wms = (layer: string, format: string, crs: string, box: string, w: number, h: number) => `https://data.geopf.fr/wms-r/wms?${new URLSearchParams({
  SERVICE: 'WMS', VERSION: '1.3.0', REQUEST: 'GetMap', LAYERS: layer, STYLES: '', CRS: crs, WIDTH: String(w), HEIGHT: String(h), FORMAT: format, TRANSPARENT: 'true', BBOX: box,
})}`;

/** End of the flight at the centre, or null: worth saying, not worth failing for. */
export async function flight(lon: number, lat: number): Promise<string | null> {
  const e = 1e-5;
  const q = new URLSearchParams({
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'IGNF_LIDAR-HD_METADONNEE:metadata', OUTPUTFORMAT: 'application/json', COUNT: '1',
    PROPERTYNAME: 'date_fin_acquisition', BBOX: `${lat - e},${lon - e},${lat + e},${lon + e},urn:ogc:def:crs:EPSG::4326`,
  });
  try {
    const j = (await (await get('IGN', `https://data.geopf.fr/wfs/ows?${q}`, { signal: AbortSignal.timeout(8000) })).json()) as { features: { properties: { date_fin_acquisition?: string } }[] };
    const v = String(j.features[0]?.properties.date_fin_acquisition ?? '').slice(0, 10);
    return /^\d{4}-\d\d-\d\d$/.test(v) ? v.split('-').reverse().join('/') : null;
  } catch {
    return null;
  }
}

/** From mid-November to mid-April, day first. */
export function winter(day: string): boolean {
  const [d, m] = day.split('/').map(Number);
  const n = m * 100 + d;
  return n >= 1115 || n <= 415;
}

const RADIUS = 6378137;
const northing = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * RADIUS;

async function load(r: ThemeRequest): Promise<Canopy> {
  const near: Box = grownBox(r.view, 5);
  const area = (near.x1 - near.x0) * (near.y1 - near.y0);
  const cell = [0.5, 1, 2, 4].find((c) => area / c ** 2 <= MOST);
  if (!cell) throw new Error('feuille trop grande pour ce relevé : choisissez une échelle plus grande');
  const grid = gridOver(near, cell);
  const { w, h } = grid;
  // Whole cells, so that the pictures and the grid match.
  const b = lonLat(r.frame, { x0: near.x0, y1: near.y1, x1: near.x0 + w * cell, y0: near.y1 - h * cell });
  const [top, bottom] = [northing(b.n), northing(b.s)];
  const [picture, heights, flown] = await Promise.all([
    get('IGN', wms('IGNF_LIDAR-HD_CLASS', 'image/png', 'EPSG:3857', [(b.w * Math.PI * RADIUS) / 180, bottom, (b.e * Math.PI * RADIUS) / 180, top].join(','), w, h)),
    get('IGN', wms('IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G', 'image/x-bil;bits=32', 'EPSG:4326', [b.s, b.w, b.n, b.e].join(','), w, h)),
    flight(r.lon, r.lat),
  ]);
  // WMS answers its errors as XML, with a success code.
  if (!/^image\/png/.test(picture.headers.get('content-type') ?? '')) throw new Error('IGN : réponse inattendue');
  const bytes = await heights.arrayBuffer();
  if (bytes.byteLength !== w * h * 4) throw new Error('IGN : réponse incomplète');
  const height = new Float32Array(bytes);
  const img = await createImageBitmap(await picture.blob());
  if (img.width !== w || img.height !== h) throw new Error('IGN : réponse incomplète');
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const cls = readClasses(g.getImageData(0, 0, w, h).data);
  const hidden = unseen(cls, height, w, h, cell);
  if (hidden.every((v) => v === 1)) throw new NotCovered('Le relevé LiDAR classé de l’IGN n’est pas encore publié ici.');
  const levels = [0.5, ...LIMITS].map((l) => contour({ ...grid, z: crown(cls, height, w, h, l) }, 0.5, 3, cell * 0.35));
  const hole = hidden.some((v) => v === 1) ? contour({ ...grid, z: Float32Array.from(hidden) }, 0.5) : null;
  // For reading: NaN = not surveyed, 0 = no vegetation, else its height.
  for (let i = 0; i < grid.z.length; i++) grid.z[i] = hidden[i] ? NaN : cls[i] === 1 && height[i] >= 0.5 ? height[i] : 0;
  return { grid, levels, hole, flown, cell };
}

export const canopy = theme<Canopy>({
  id: 'vegetation',
  title: 'Arbres et haies vus du ciel',
  legend: 'Hauteur de la végétation · part de la carte',
  source: 'IGN, LiDAR HD (classes et hauteurs), Licence Ouverte 2.0.',
  scale: 2000,
  missing: 'Végétation : non récupérée',
  load,
  draw(d, t) {
    const part = (test: (v: number) => boolean) => share(d.grid, t.view, test);
    const none = part(Number.isNaN);
    return {
      body: CLASSES.map((c, i) => t.areas(c, d.levels[i] ? [d.levels[i]!] : [])).join('') + (d.hole ? t.areas(OUT, [d.hole]) : ''),
      rows: [...CLASSES.map((c, i) => ({ c, value: percent(part((v) => v > 0 && rank(v, LIMITS) === i)) })), ...(none ? [{ c: OUT, value: percent(none) }] : [])],
      total: `Végétation de plus de 3 m : ${percent(part((v) => v >= 3))} de la carte`,
      notes: [
        `Mesuré par avion${d.flown ? `, vol terminé le ${d.flown}` : ', date du vol non récupérée'}. Arbres plantés, coupés ou grandis depuis : non vus.`,
        ...(d.flown && !winter(d.flown) ? [] : [`${d.flown ? 'Vol d’hiver' : 'Si le vol a eu lieu en hiver'} : les arbres sans feuilles paraissent plus maigres et plus bas qu’en été.`]),
        'Cours et jardins privés compris. Tri automatique : un store, une treille ou un poteau peut passer pour une plante. Ce n’est pas un inventaire : ni espèce, ni nombre d’arbres.',
        ...(d.cell > 1 ? [`Points de ${d.cell} m : à une plus grande échelle, le dessin est plus fin.`] : []),
      ],
    };
  },
  read(d, p) {
    const v = at(d.grid, p);
    return Number.isNaN(v) ? OUT.label : v ? `Végétation de ${fr(v)} m environ` : 'Pas de végétation de plus de 50 cm';
  },
});
