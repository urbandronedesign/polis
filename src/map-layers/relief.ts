/** Contour lines around the parcel, from the same IGN ground grid and the same tracing as the workshop and its DXF file. */

import { fetchGround, groundAt, type Ground } from '../volume/site3d';
import type { Contour } from '../dxf/geometry';
import { PAPER } from '../context/classes';
import { blankDrawing, type Drawing, type MapLayer } from './model';
import { textPicture } from './pictures';

const EARTH = '#7a4a1c';
/** Half side of the square, and samples per side: one altitude every 5 m, enough for lines 1 m apart. */
const REACH = 400;
const GRID = 161;
/** Shorter pieces are a kerb, a step or a hole in the survey, not the shape of the ground. */
const LEAST = 25;
const CLOSE = 15.5;
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const lengthOf = (l: Contour['pts']) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

export function drawContours(all: Contour[], step: number, ground: Pick<Ground, 'z' | 'source'>): Drawing {
  const d = blankDrawing();
  const lines = all.filter((c) => lengthOf(c.pts) >= LEAST);
  // One line in five is thick and carries its altitude; on flat ground every line does.
  const levels = new Set(lines.map((c) => c.z));
  const main = (z: number) => levels.size <= 6 || Math.round(z / step) % 5 === 0;
  const draw = (own: Contour[], width: number, from?: number) => { if (own.length) d.strokes.push({ color: EARTH, width, opacity: 0.9, from, lines: own.map((c) => (c.closed ? [...c.pts, c.pts[0]] : c.pts)) }); };
  const thick = lines.filter((c) => main(c.z));
  if (thick.length) d.strokes.push({ color: PAPER, width: 4, opacity: 0.6, lines: thick.map((c) => (c.closed ? [...c.pts, c.pts[0]] : c.pts)) });
  // Seen from afar, lines every metre fill the map: they wait for a closer view.
  draw(lines.filter((c) => !main(c.z)), 0.9, CLOSE);
  draw(thick, 1.8);
  for (const c of thick) {
    // Every 150 m or so along the line, the nearest to the parcel first.
    const n = Math.max(1, Math.round(lengthOf(c.pts) / 150));
    for (let i = 0; i < n; i++) {
      const at = c.pts[Math.floor(((i + 0.5) * c.pts.length) / n)];
      d.marks.push({ at, svg: textPicture(`${fr(c.z)} m`, { size: 11, color: EARTH }), rank: Math.hypot(...at), from: 14 });
    }
  }
  let [lo, hi] = [Infinity, -Infinity];
  for (const v of ground.z) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  d.legend = `Une ligne tous les ${fr(step)} m · altitude NGF`;
  const pen = (w: number) => (x: number, y: number, width: number, h: number) => `<path d="M${x} ${y + h / 2}h${width}" fill="none" stroke="${EARTH}" stroke-width="${w}"/>`;
  if (thick.length) d.rows.push({ c: { id: 'maitresse', label: 'Courbe avec son altitude', fill: EARTH }, value: '', swatch: pen(0.6) });
  if (thick.length < lines.length) d.rows.push({ c: { id: 'courbe', label: `Courbe intermédiaire, tous les ${fr(step)} m (de près seulement)`, fill: EARTH }, value: '', swatch: pen(0.3) });
  d.total = `De ${fr(lo)} à ${fr(hi)} m dans le cadre : ${fr(hi - lo)} m de dénivelé`;
  d.notes = [`Sol nu, sans bâtiments ni arbres. Source des altitudes : IGN, ${ground.source}, une valeur tous les ${(2 * REACH) / (GRID - 1)} m.`,
    `Sous les bâtiments, le sol est déduit de ce qui l’entoure. Les courbes de moins de ${LEAST} m de long ne sont pas dessinées. Indicatif : ce n’est pas un relevé de géomètre.`];
  return d;
}

export const relief: MapLayer = {
  id: 'relief-courbes', group: 'Environnement', title: 'Relief : courbes de niveau', source: 'IGN, LiDAR HD (MNT) ou RGE ALTI, Licence Ouverte 2.0.', form: 'ligne', reach: REACH,
  missing: 'Relief : non récupéré',
  async load({ frame }) {
    const ground = await fetchGround(frame, REACH, GRID);
    if (!ground) throw new Error('altitudes non récupérées');
    const { contours, contourStep } = await import('../dxf/geometry');
    const step = contourStep(ground);
    return {
      drawing: drawContours(contours(ground, step), step, ground), at: new Date(), source: `IGN, ${ground.source}, Licence Ouverte 2.0.`,
      read: (p) => ({ text: `Sol à ≈ ${fr(groundAt(ground, p), 1)} m NGF` }),
    };
  },
};
