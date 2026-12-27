/** Roofs around the parcel: slope of each face and the way its water runs. Only what the LiDAR survey shows; the rest looks undetermined. */

import { INK, PALE, type Klass } from '../context/classes';
import { NotCovered } from '../context/theme';
import { inAny } from '../context/themes/risques/shapes';
import type { Pt } from '../volume/frame';
import type { Roof, RoofFace } from '../volume/lod2';
import { describeRoof, roofsFor } from '../volume/roof-data';
import { fetchSurvey } from '../volume/roofs';
import { fetchGround, fetchNeighbours, HALF } from '../volume/site3d';
import { blankDrawing, type Drawing, type MapLayer } from './model';
import { textPicture } from './pictures';

export const SLOPES: Klass[] = ([['Moins de 5° (plat)', '#84b9f3'], ['5 à 15°', '#519ced'], ['15 à 30°', '#2370cd'], ['30 à 45°', '#1757ac'], ['45° et plus', '#0e3d7e']] as const)
  .map(([label, fill], i) => ({ id: `pente-${i}`, label, fill }));
const UNKNOWN: Klass = { id: 'toit-inconnu', label: 'Toit non déterminé', fill: PALE, unknown: true };
export const slopeClass = (deg: number): number => [5, 15, 30, 45].filter((l) => deg >= l).length;

/** Zoom from which arrows are drawn, and the smallest face (m²) that gets one. */
const ARROWS = 18;
const LEAST = 20;

export interface RoofItem { ring: Pt[]; holes: Pt[][]; roof: Roof | null }
const flat = (r: RoofFace['ring']): Pt[] => r.map(([x, y]) => [x, y]);
const polyOf = (f: RoofFace) => ({ ring: flat(f.ring), holes: (f.holes ?? []).map(flat) });
const known = (b: RoofItem): boolean => !!b.roof && b.roof.method !== 'bloc';

/** A 3 m arrow down the slope, on the middle of the face; null when that point is outside it. */
export function arrowOf(f: RoofFace): { lines: Pt[][]; at: Pt } | null {
  if (f.azimuth === null || f.slope < 5 || f.area < LEAST) return null;
  const poly = polyOf(f);
  // Centre of area: the mean of the corners leans to where corners are many.
  let [a, cx, cy] = [0, 0, 0];
  poly.ring.forEach(([x, y], i) => { const [u, v] = poly.ring[(i + 1) % poly.ring.length]; const c = x * v - u * y; a += c; cx += (x + u) * c; cy += (y + v) * c; });
  const at: Pt = [cx / (3 * a), cy / (3 * a)];
  if (!inAny(at, [poly])) return null;
  const t = (f.azimuth * Math.PI) / 180;
  const go = (from: Pt, turn: number, m: number): Pt => [from[0] + Math.sin(t + turn) * m, from[1] + Math.cos(t + turn) * m];
  const tip = go(at, 0, 1.5);
  return { at, lines: [[go(at, Math.PI, 1.5), tip], [go(tip, Math.PI * 0.82, 0.9), tip, go(tip, -Math.PI * 0.82, 0.9)]] };
}

export function drawRoofs(all: RoofItem[]): Drawing {
  const d = blankDrawing();
  const faces = all.filter(known).flatMap((b) => b.roof!.faces);
  const area = SLOPES.map(() => 0);
  const by = SLOPES.map((): ReturnType<typeof polyOf>[] => []);
  for (const f of faces) { const i = slopeClass(f.slope); area[i] += f.area; by[i].push(polyOf(f)); }
  const lost = all.filter((b) => !known(b));
  if (lost.length) d.fills.push({ color: UNKNOWN.fill, dashed: true, polys: lost.map(({ ring, holes }) => ({ ring, holes })) });
  by.forEach((polys, i) => { if (polys.length) d.fills.push({ color: SLOPES[i].fill, polys }); });
  for (const f of faces) {
    const a = arrowOf(f);
    if (!a) continue;
    d.strokes.push({ color: '#ffffff', width: 3.4, opacity: 0.9, from: ARROWS, lines: a.lines }, { color: INK, width: 1.4, opacity: 1, from: ARROWS, lines: a.lines });
    d.marks.push({ at: a.at, svg: textPicture(`${Math.round(f.slope)}°`, { size: 11 }), anchor: 'left', shift: [7, 0], from: ARROWS, rank: -f.area });
  }
  d.edges = true;
  d.legend = 'Pente des pans · surface de toit';
  d.rows = [
    ...SLOPES.map((c, i) => ({ c, value: `${Math.round(area[i]).toLocaleString('fr-FR')} m²` })),
    { c: UNKNOWN, value: `${lost.length} bât.` },
  ];
  const read = all.length - lost.length;
  d.total = all.length ? `${read} toit${read > 1 ? 's lus' : ' lu'} sur ${all.length} bâtiments` : undefined;
  d.notes = ['Pans déduits du relevé, sans cheminées ni lucarnes. Flèche : sens de l’écoulement, de près, pour les pans de 20 m² et plus.', 'Un toit non déterminé n’est pas un toit plat.'];
  return d;
}

export const roofs: MapLayer = {
  id: 'toits', group: 'Bâti et population', title: 'Toits : pente et orientation', source: 'IGN, LiDAR HD et BD TOPO, Licence Ouverte 2.0.',
  slot: 'surface', form: 'surface', reach: HALF, missing: 'Toits : non récupérés',
  async load({ frame, parcel }) {
    const [list, ground] = await Promise.all([fetchNeighbours(frame, parcel[0]?.ring ?? []), fetchGround(frame)]);
    if (!ground) throw new Error('relief non récupéré');
    const survey = list.length ? await fetchSurvey(frame, list, ground) : null;
    if (list.length && !survey) throw new NotCovered('L’IGN n’a pas encore publié de relevé LiDAR HD complet ici.');
    const got = survey ? await roofsFor(list, survey, ground, new AbortController().signal) : [];
    const all: RoofItem[] = list.map((b, i) => ({ ring: b.ring, holes: b.holes, roof: got[i] ?? null }));
    return {
      drawing: drawRoofs(all), at: new Date(), date: survey?.flown ? `Relevé du ${new Date(survey.flown).toLocaleDateString('fr-FR')}` : undefined,
      read(p) {
        const b = all.find((x) => inAny(p, [{ ring: x.ring, holes: x.holes }]));
        return b ? { text: describeRoof(b.roof).map(([k, v]) => `${k} : ${v}`).join(' · ') } : null;
      },
    };
  },
};
