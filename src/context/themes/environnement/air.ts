/** Annual mean of nitrogen dioxide in Île-de-France, computed by Airparif on 12.5 m squares. */

import type { Klass } from '../../classes';
import type { Poly } from '../../geo';
import { NotCovered, theme, type ThemeRequest } from '../../theme';
import { at, buildingsOf, centre, contour, fr, get, gridOver, grownBox, outlines, percent, rank, rectangle, share, steps, unknown, VIOLET, type Grid } from './shared';

export const YEAR = 2025;
/** World Health Organization 10, European limit for 2030 20, current limit 40; the others help to read Paris. */
export const LIMITS = [10, 20, 25, 30, 40];
const CLASSES: Klass[] = steps('no2-', VIOLET, ['Moins de 10 µg/m³', '10 à 20', '20 à 25', '25 à 30', '30 à 40', '40 µg/m³ et plus']);
const OUT = unknown('no2-hors', 'Hors zone cartographiée');

/**
 * WGS 84 to Lambert II étendu (EPSG:27572), the map's own system. Its datum is another one: the
 * server's WGS 84 answers skip that shift and are off by about 60 m, more than a street's width.
 */
export function lambert2e(lon: number, lat: number): [number, number] {
  const rad = Math.PI / 180;
  const [f, l] = [lat * rad, lon * rad];
  const e2 = 0.00669437999014;
  const n = 6378137 / Math.sqrt(1 - e2 * Math.sin(f) ** 2);
  const [x, y, z] = [n * Math.cos(f) * Math.cos(l) + 168, n * Math.cos(f) * Math.sin(l) + 60, n * (1 - e2) * Math.sin(f) - 320];
  const [a, b] = [6378249.2, 6356515];
  const q2 = 1 - (b * b) / (a * a);
  const q = Math.sqrt(q2);
  const p = Math.hypot(x, y);
  let g = Math.atan2(z, p * (1 - q2));
  for (let i = 0; i < 6; i++) g = Math.atan2(z + (q2 * a * Math.sin(g)) / Math.sqrt(1 - q2 * Math.sin(g) ** 2), p);
  const iso = Math.log(Math.tan(Math.PI / 4 + g / 2) * ((1 - q * Math.sin(g)) / (1 + q * Math.sin(g))) ** (q / 2));
  const k = 0.7289686274;
  const r = 11745793.39 * Math.exp(-k * iso);
  const t = k * (Math.atan2(y, x) - 2.33722917 * rad);
  return [600000 + r * Math.sin(t), 8199695.768 - r * Math.cos(t)];
}

/** Reads an ArcGrid text. Cells without a value become NaN. Coordinates stay Lambert II étendu. */
export function readGrid(text: string): Grid {
  const lines = text.trim().split(/\r?\n/);
  const head = new Map(lines.slice(0, 6).map((l) => l.trim().split(/\s+/) as [string, string]));
  const [w, h, x, y, cell, none] = ['NCOLS', 'NROWS', 'XLLCORNER', 'YLLCORNER', 'CELLSIZE', 'NODATA_VALUE'].map((k) => Number(head.get(k)));
  if (!(w > 0 && h > 0 && cell > 0) || Number.isNaN(x + y + none)) throw new Error('Airparif : réponse inattendue');
  const z = Float32Array.from(lines.slice(6).join(' ').split(/\s+/), Number);
  if (z.length !== w * h) throw new Error('Airparif : réponse incomplète');
  for (let i = 0; i < z.length; i++) {
    if (z[i] === none) z[i] = NaN;
    else if (!(z[i] >= 0 && z[i] < 300)) throw new Error('Airparif : valeur impossible');
  }
  return { x0: x + cell / 2, y0: y + (h - 0.5) * cell, cell, w, h, z };
}

/** Value between the four nearest squares; NaN next to a missing one. */
export function between(g: Grid, x: number, y: number): number {
  const [c, r] = [(x - g.x0) / g.cell, (g.y0 - y) / g.cell];
  const [c0, r0] = [Math.floor(c), Math.floor(r)];
  if (c0 < 0 || r0 < 0 || c0 + 1 >= g.w || r0 + 1 >= g.h) return NaN;
  const [u, v, i] = [c - c0, r - r0, r0 * g.w + c0];
  return (g.z[i] * (1 - u) + g.z[i + 1] * u) * (1 - v) + (g.z[i + g.w] * (1 - u) + g.z[i + g.w + 1] * u) * v;
}

interface Air { grid: Grid; levels: (Poly | null)[]; hole: Poly | null; buildings: Poly[]; view: Poly; parcel: boolean }

/** Extent of the published grid. */
const EXTENT = { x0: 534900, y0: 2346825, x1: 690150, y1: 2471700 };
const NOWHERE = 'Airparif ne couvre que l’Île-de-France.';

/**
 * The server fails on some extents and not on the same one a square wider or narrower, whatever the place:
 * after that one answer, a neighbouring extent is tried. Any other goes to `readGrid`, which refuses it.
 */
async function ask(x0: number, y0: number, x1: number, y1: number): Promise<string> {
  let text = '';
  for (const [w, s, e, n] of [[0, 0, 0, 0], [0, 0, 1, 0], [0, 1, 0, 0], [-1, 0, 0, 0], [0, -1, 0, 0], [0, 0, -1, -1], [1, 1, 1, 1], [-1, -1, -1, -1]]) {
    const q = new URLSearchParams({
      service: 'WCS', version: '2.0.1', request: 'GetCoverage', coverageId: 'Moyenne_annuelle__no2', format: 'text/plain',
      // The file repeats each value over 2 × 2 half squares.
      scaleFactor: '0.5',
    });
    q.append('subset', `time("${YEAR}-01-01T00:00:00.000Z")`);
    q.append('subset', `X(${x0 - 25 * w},${x1 + 25 * e})`);
    q.append('subset', `Y(${y0 - 25 * s},${y1 + 25 * n})`);
    text = await (await get('Airparif', `https://namek.airparif.fr/geoserver/Moyenne_annuelle/ows?${q}`)).text();
    if (!/Failed to read the coverage/.test(text)) break;
  }
  return text;
}

async function load(r: ThemeRequest): Promise<Air> {
  const v = grownBox(r.view, 75);
  const corners = [[v.x0, v.y0], [v.x1, v.y0], [v.x1, v.y1], [v.x0, v.y1]].map((p) => lambert2e(...r.frame.toLonLat(p as [number, number])));
  const [xs, ys] = [corners.map((p) => p[0]), corners.map((p) => p[1])];
  // On multiples of 25 m, so that no half square is cut.
  const down = (n: number) => Math.floor(n / 25) * 25;
  const [x0, y0, x1, y1] = [down(Math.min(...xs)), down(Math.min(...ys)), down(Math.max(...xs)) + 25, down(Math.max(...ys)) + 25];
  if (x1 <= EXTENT.x0 || x0 >= EXTENT.x1 || y1 <= EXTENT.y0 || y0 >= EXTENT.y1) throw new NotCovered(NOWHERE);
  const [text, buildings] = await Promise.all([ask(x0, y0, x1, y1), buildingsOf(r)]);
  const file = readGrid(text);
  const covers = file.x0 <= x0 + 50 && file.x0 + file.w * file.cell >= x1 - 25 && file.y0 >= y1 - 50 && file.y0 - file.h * file.cell <= y0 + 25;
  const inside = x0 >= EXTENT.x0 && x1 <= EXTENT.x1 && y0 >= EXTENT.y0 && y1 <= EXTENT.y1;
  if (inside && !covers) throw new Error('Airparif : réponse incomplète');
  const grid = gridOver(grownBox(r.view, 20), 10);
  for (let i = 0; i < grid.z.length; i++) grid.z[i] = between(file, ...lambert2e(...r.frame.toLonLat(centre(grid, i))));
  if (grid.z.every(Number.isNaN)) throw new NotCovered(NOWHERE);
  const levels = LIMITS.map((l) => contour({ ...grid, z: grid.z.map((n) => (Number.isNaN(n) ? -99 : n)) }, l, 30, 0.5));
  return { grid, levels, hole: contour({ ...grid, z: grid.z.map((n) => +Number.isNaN(n)) }, 0.5), buildings, view: rectangle(r.view), parcel: r.parcel.length > 0 };
}

export const no2 = theme<Air>({
  id: 'no2',
  title: `Air : dioxyde d’azote ${YEAR}`,
  legend: 'NO₂, moyenne de l’année · part de la carte',
  source: `Airparif, moyenne annuelle ${YEAR} de NO₂, ODbL.`,
  scale: 5000,
  missing: 'Qualité de l’air : non récupérée',
  load,
  draw(d, t) {
    const part = (test: (v: number) => boolean) => share(d.grid, t.view, test);
    const missing = part(Number.isNaN);
    const here = at(d.grid, [0, 0]);
    return {
      body: t.areas(CLASSES[0], [d.view]) + LIMITS.map((_, i) => t.areas(CLASSES[i + 1], d.levels[i] ? [d.levels[i]!] : [])).join('')
        + (d.hole ? t.areas(OUT, [d.hole]) : '') + outlines(t, d.buildings),
      rows: [...CLASSES.map((c, i) => ({ c, value: percent(part((v) => rank(v, LIMITS) === i && !Number.isNaN(v))) })), ...(missing ? [{ c: OUT, value: percent(missing) }] : [])],
      total: Number.isNaN(here) ? undefined : `${d.parcel ? 'Sur la parcelle' : 'Au centre de la carte'} : environ ${fr(here)} µg/m³`,
      notes: [
        `Valeurs calculées par Airparif sur des carrés de 12,5 m, pas mesurées ici ; entre les centres des carrés, Polis interpole. Année ${YEAR} seule : la météo fait varier le résultat d’une année à l’autre.`,
        'Repères : 10 µg/m³, recommandation de l’OMS ; 20, limite européenne en 2030 ; 40, limite actuelle.',
        'Ne montre pas les autres polluants (particules, ozone), ni l’air intérieur.',
      ],
    };
  },
  read(d, p) {
    const v = at(d.grid, p);
    return Number.isNaN(v) ? OUT.label : `NO₂ : environ ${fr(v)} µg/m³ en moyenne sur ${YEAR} (calculé, pas mesuré)`;
  },
});
