/** Contour lines around the parcel, from the same IGN ground grid and the same tracing as the workshop and its DXF file. */

import { fetchContext } from '../context/data';
import type { Box, Poly } from '../context/geo';
import { inPoly } from '../context/themes/risques/shapes';
import type { Pt } from '../volume/frame';
import { fetchGround, groundAt, type Ground } from '../volume/site3d';
import type { Contour } from '../dxf/geometry';
import { PAPER } from '../context/classes';
import { blankDrawing, type Drawing, type MapLayer } from './model';
import { textPicture } from './pictures';

const EARTH = '#7a4a1c';
/** Half side of the square, and samples per side: one altitude every 5 m, enough for lines 1 m apart. */
const REACH = 400;
const STEP = 5;
/** Shorter pieces are a kerb, a step or a hole in the survey, not the shape of the ground. */
const LEAST = 25;
/**
 * Closed rings. Checked at 93 rue Sedaine on 27 December 2026: they are in IGN's own grid, not made by the tracing, but the
 * steepest is one sample at 33 m under a building, 37 to 41 m all around, where IGN's other ground model says 40.1 m.
 */
const LEAST_RING = 60;
const DOUBTFUL_RING = 150;
const CLOSE = 15.5;
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const lengthOf = (l: Contour['pts']) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);

/** Cuts a line where the answer of `test` changes, to the nearest metre. */
export function split(line: Pt[], test: (p: Pt) => boolean): { yes: boolean; pts: Pt[] }[] {
  const out: { yes: boolean; pts: Pt[] }[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const at = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let j = 0; j < n; j++) {
      const yes = test(at((j + 0.5) / n));
      const last = out[out.length - 1];
      if (last?.yes === yes) { if (j === n - 1) last.pts.push(b); continue; }
      last?.pts.push(at(j / n));
      out.push({ yes, pts: j === n - 1 ? [at(j / n), b] : [at(j / n)] });
    }
  }
  return out;
}
/** Whether a point is under one of these shapes, asked thousands of times. */
export function underAny(polys: Poly[], cell = 40): (p: Pt) => boolean {
  const by = new Map<string, Poly[]>();
  for (const p of polys) {
    const [xs, ys] = [0, 1].map((k) => p.ring.map((q) => Math.floor(q[k] / cell)));
    for (let i = Math.min(...xs); i <= Math.max(...xs); i++) for (let j = Math.min(...ys); j <= Math.max(...ys); j++) by.set(`${i},${j}`, [...(by.get(`${i},${j}`) ?? []), p]);
  }
  return (q) => !!by.get(`${Math.floor(q[0] / cell)},${Math.floor(q[1] / cell)}`)?.some((p) => inPoly(q, p));
}
const closing = (c: Contour): Pt[] => (c.closed ? [...c.pts, c.pts[0]] : c.pts);

/** `houses`: null when they did not come. `every`: metres between two samples. */
export function drawContours(all: Contour[], step: number, ground: Pick<Ground, 'z' | 'source'>, houses: Poly[] | null = null, every = STEP): Drawing {
  const d = blankDrawing();
  const under = houses?.length ? underAny(houses) : null;
  const lines = all.filter((c) => {
    const long = lengthOf(closing(c));
    if (!c.closed) return long >= LEAST;
    return long >= LEAST_RING && !(under && long < DOUBTFUL_RING && c.pts.filter(under).length * 2 >= c.pts.length);
  });
  // One line in five is thick and carries its altitude. On flat ground every line does, all thin: thick, they would show a slope that is not there.
  const levels = new Set(lines.map((c) => c.z));
  const flat = levels.size <= 6;
  const main = (z: number) => flat || Math.round(z / step) % 5 === 0;
  const draw = (own: Contour[], width: number, from?: number) => {
    const cut = own.flatMap((c) => (under ? split(closing(c), under) : [{ yes: false, pts: closing(c) }]));
    const [open, below] = [cut.filter((x) => !x.yes), cut.filter((x) => x.yes)].map((x) => x.map((y) => y.pts));
    if (open.length) d.strokes.push({ color: EARTH, width, opacity: 0.9, from, lines: open });
    if (below.length) d.strokes.push({ color: EARTH, width: Math.min(width, 0.9), dash: [2, 2.5], opacity: 0.45, from, lines: below });
  };
  const thick = lines.filter((c) => main(c.z));
  if (thick.length) d.strokes.push({ color: PAPER, width: flat ? 2.6 : 4, opacity: 0.6, lines: thick.map(closing) });
  // Seen from afar, lines every metre fill the map: they wait for a closer view.
  draw(lines.filter((c) => !main(c.z)), 0.9, CLOSE);
  draw(thick, flat ? 1.1 : 1.8);
  for (const c of thick) {
    // Every 150 m or so along the line, 400 m on flat ground, the nearest to the parcel first.
    const n = Math.max(1, Math.round(lengthOf(c.pts) / (flat ? 400 : 150)));
    for (let i = 0; i < n; i++) {
      const at = c.pts[Math.floor(((i + 0.5) * c.pts.length) / n)];
      d.marks.push({ at, svg: textPicture(`${fr(c.z)} m`, { size: 11, color: EARTH }), rank: Math.hypot(...at), from: 14 });
    }
  }
  let [lo, hi] = [Infinity, -Infinity];
  for (const v of ground.z) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  d.legend = `Une ligne tous les ${fr(step)} m · altitude NGF`;
  const pen = (w: number) => (x: number, y: number, width: number, h: number) => `<path d="M${x} ${y + h / 2}h${width}" fill="none" stroke="${EARTH}" stroke-width="${w}"/>`;
  if (thick.length) d.rows.push({ c: { id: 'maitresse', label: 'Courbe avec son altitude', fill: EARTH }, value: '', swatch: pen(flat ? 0.35 : 0.6) });
  if (thick.length < lines.length) d.rows.push({ c: { id: 'courbe', label: `Courbe intermédiaire, tous les ${fr(step)} m (de près seulement)`, fill: EARTH }, value: '', swatch: pen(0.3) });
  if (under) d.rows.push({ c: { id: 'sous-bati', label: 'Sous un bâtiment : sol déduit, non mesuré', fill: EARTH }, value: '', swatch: (x, y, w, h) => `<path d="M${x} ${y + h / 2}h${w}" fill="none" stroke="${EARTH}" stroke-width=".3" stroke-dasharray=".7 .7" opacity=".6"/>` });
  d.total = `De ${fr(lo)} à ${fr(hi)} m dans le cadre : ${fr(hi - lo)} m de dénivelé`;
  d.notes = [`Sol nu, sans bâtiments ni arbres. Source des altitudes : IGN, ${ground.source}, une valeur tous les ${fr(every, 1)} m.`,
    `Sous les bâtiments, le sol est déduit de ce qui l’entoure${houses ? '' : ' (bâtiments non récupérés : ces parties ne sont pas distinguées)'}. Ne sont pas dessinés : les courbes de moins de ${LEAST} m, les anneaux de moins de ${LEAST_RING} m, et ceux de moins de ${DOUBTFUL_RING} m sous un bâtiment (creux isolés du relevé). Indicatif : ce n’est pas un relevé de géomètre.`];
  return d;
}

/** Altitudes of the samples that the sheet or the map really shows. */
function within(g: Ground, v: Box): Float32Array {
  const s = (2 * g.half) / (g.n - 1);
  return g.z.filter((_, k) => { const [x, y] = [(k % g.n) * s - g.half, g.half - Math.floor(k / g.n) * s]; return x >= v.x0 && x <= v.x1 && y >= v.y0 && y <= v.y1; });
}

export const relief: MapLayer = {
  id: 'relief-courbes', group: 'Environnement', title: 'Relief : courbes de niveau', source: 'IGN, LiDAR HD (MNT) ou RGE ALTI, Licence Ouverte 2.0.', form: 'ligne', reach: REACH,
  missing: 'Relief : non récupéré',
  async load({ frame }, view) {
    // A printed sheet may show more than the map: the same spacing, up to 1 km around.
    const wide = Math.max(REACH, Math.ceil(Math.max(-view.x0, view.x1, -view.y0, view.y1) / STEP) * STEP);
    const [ground, around] = await Promise.all([fetchGround(frame, wide, Math.min(401, (2 * wide) / STEP + 1)), fetchContext(frame, view, 0)]);
    if (!ground) throw new Error('altitudes non récupérées');
    const { contours, contourStep } = await import('../dxf/geometry');
    const seen = { ...ground, z: within(ground, view) };
    const step = contourStep(seen);
    const inside = ([x, y]: Pt) => x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1;
    const lines = contours(ground, step).flatMap((c) => (c.pts.every(inside) ? [c] : split(closing(c), inside).filter((x) => x.yes).map((x): Contour => ({ ...c, closed: false, pts: x.pts }))));
    return {
      drawing: drawContours(lines, step, seen, around.buildings.ok ? around.buildings.items.flatMap((b) => b.polys) : null, (2 * ground.half) / (ground.n - 1)), at: new Date(), source: `IGN, ${ground.source}, Licence Ouverte 2.0.`,
      read: (p) => ({ text: `Sol à ≈ ${fr(groundAt(ground, p), 1)} m NGF` }),
    };
  },
};
