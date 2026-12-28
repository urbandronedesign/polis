/** A plan at a true scale inside a window of a sheet, in millimetres: shared by the field sheet and the synthesis board. Pure. */

import type { ContextData } from '../context/data';
import { clipRing, clipSegment, joinLines, straightest, type Box, type Poly } from '../context/geo';
import { esc } from '../context/sheet';
import type { Pt } from '../volume/frame';

export interface Window { x: number; y: number; w: number; h: number }
export interface Tones {
  building: string;
  edge: string;
  parcel: string;
  parcelWidth: number;
  /** Null: no grid. */
  grid: string | null;
  names: string;
  /** Height of the street names, mm. */
  nameSize?: number;
  water: string;
}
/** The field sheet: greys of 72 % or lighter, so that the pen can be told from the print on a photo. */
export const FAINT: Tones = { building: '#e4e4e4', edge: '#b8b8b8', parcel: '#b8b8b8', parcelWidth: 1.1, grid: '#c8c8c8', names: '#b8b8b8', nameSize: 4, water: '#c8c8c8' };

export const n = (v: number): string => String(+v.toFixed(2));

/** The ground seen by a window whose centre is `at` (local metres). */
export function viewOf(win: Pick<Window, 'w' | 'h'>, scale: number, at: Pt = [0, 0]): Box {
  const [hw, hh] = [(win.w / 2000) * scale, (win.h / 2000) * scale];
  return { x0: at[0] - hw, y0: at[1] - hh, x1: at[0] + hw, y1: at[1] + hh };
}
export const putter = (win: Window, view: Box) => ([x, y]: Pt): Pt => [win.x + ((x - view.x0) / (view.x1 - view.x0)) * win.w, win.y + ((view.y1 - y) / (view.y1 - view.y0)) * win.h];

/** 1, 2 or 5 times a power of ten, at least 15 mm apart on paper. */
export function gridStep(scale: number): number {
  const least = (15 * scale) / 1000;
  const p = 10 ** Math.floor(Math.log10(least));
  return [1, 2, 5, 10].map((f) => f * p).find((s) => s >= least * (1 - 1e-9))!;
}

const bounds = (rings: Pt[][]): Box => rings.flat().reduce((b, [x, y]) => ({ x0: Math.min(b.x0, x), y0: Math.min(b.y0, y), x1: Math.max(b.x1, x), y1: Math.max(b.y1, y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
export const boundsOf = (polys: Poly[]): Box => bounds(polys.map((p) => p.ring));

/** Largest scale at which the parcel, with some of its surroundings, fits in the window. */
export function fitScale<S extends number>(win: Pick<Window, 'w' | 'h'>, parcel: Poly[], scales: readonly S[], around = 15): S {
  const b = boundsOf(parcel);
  const [w, h] = [b.x1 - b.x0 + 2 * around, b.y1 - b.y0 + 2 * around];
  return scales.find((s) => (win.w * s) / 1000 >= w && (win.h * s) / 1000 >= h) ?? scales[scales.length - 1];
}

/** `data` null: the ground stays blank, and the sheet must say so. */
export function drawPlan(o: { win: Window; view: Box; scale: number; data: ContextData | null; parcel: Poly[]; tones: Tones; id: string; houses?: { at: Pt; text: string }[] }): string {
  const { win, view, scale, data, tones: t } = o;
  const put = putter(win, view);
  const out: string[] = [];
  const ring = (r: Pt[]) => (r.length < 3 ? '' : `M${r.map((p) => put(p).map(n).join(' ')).join('L')}Z`);
  const area = (ps: Poly[]) => ps.flatMap((p) => { const outer = clipRing(p.ring, view); return outer.length < 3 ? [] : [outer, ...p.holes.map((h) => clipRing(h, view))].map(ring); }).join('');
  if (data?.water.ok) { const d = area(data.water.items); if (d) out.push(`<path d="${d}" fill="none" stroke="${t.water}" stroke-width="0.35" stroke-dasharray="2 0.8"/>`); }
  if (data?.buildings.ok) { const d = area(data.buildings.items.flatMap((b) => b.polys)); if (d) out.push(`<path d="${d}" fill="${t.building}" stroke="${t.edge}" stroke-width="0.2" fill-rule="evenodd"/>`); }
  if (t.grid) {
    const step = gridStep(scale);
    let d = '';
    for (let x = Math.ceil(view.x0 / step - 1e-9) * step; x <= view.x1 + 1e-9; x += step) { const [a] = put([x, 0]); d += `M${n(a)} ${n(win.y)}v${n(win.h)}`; }
    for (let y = Math.ceil(view.y0 / step - 1e-9) * step; y <= view.y1 + 1e-9; y += step) { const [, b] = put([0, y]); d += `M${n(win.x)} ${n(b)}h${n(win.w)}`; }
    out.push(`<path d="${d}" fill="none" stroke="${t.grid}" stroke-width="0.12"/>`);
  }
  const taken: Box[] = [];
  if (data?.streets.ok) out.push(names(data.streets.items.flatMap((s) => (s.name ? [{ name: s.name, line: s.line }] : [])), view, put, scale, t.names, t.nameSize ?? 3, taken));
  out.push(numbers(o.houses ?? [], view, put, t.names, taken));
  // The parcel is not clipped by hand: a cut outline would close along the edge of the sheet.
  out.push(`<path d="${o.parcel.map((p) => [p.ring, ...p.holes].map(ring).join('')).join('')}" fill="none" stroke="${t.parcel}" stroke-width="${t.parcelWidth}" stroke-linejoin="round"/>`);
  return `<defs><clipPath id="${o.id}"><rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}"/></clipPath></defs><g clip-path="url(#${o.id})">${out.join('')}</g><rect x="${win.x}" y="${win.y}" width="${win.w}" height="${win.h}" fill="none" stroke="${t.edge}" stroke-width="0.25"/>`;
}

/** One name per street, on its longest straight stretch inside the window, where it fits and covers no other. */
function names(streets: { name: string; line: Pt[] }[], view: Box, put: (p: Pt) => Pt, scale: number, color: string, size: number, taken: Box[]): string {
  const out: string[] = [];
  for (const name of [...new Set(streets.map((s) => s.name))]) {
    const lines = joinLines(streets.filter((s) => s.name === name).map((s) => s.line).filter((l) => l.some((_, i) => i && clipSegment(l[i - 1], l[i], view))));
    const best = lines.map((l) => straightest(l, view)).filter((s) => !!s).sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]))[0];
    if (!best) continue;
    const long = name.length * size * 0.56;
    if ((Math.hypot(best[1][0] - best[0][0], best[1][1] - best[0][1]) * 1000) / scale < long + 3) continue;
    const [a, b] = [put(best[0]), put(best[1])];
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let turn = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    if (turn > 90) turn -= 180;
    if (turn <= -90) turn += 180;
    const [c, s] = [Math.abs(Math.cos((turn * Math.PI) / 180)), Math.abs(Math.sin((turn * Math.PI) / 180))];
    const box = { x0: x - (long * c + size * s) / 2, x1: x + (long * c + size * s) / 2, y0: y - (long * s + size * c) / 2, y1: y + (long * s + size * c) / 2 };
    if (taken.some((k) => k.x0 < box.x1 && k.x1 > box.x0 && k.y0 < box.y1 && k.y1 > box.y0)) continue;
    taken.push(box);
    out.push(`<text x="${n(x)}" y="${n(y + size * 0.35)}" font-size="${size}" font-weight="600" fill="${color}" text-anchor="middle" transform="rotate(${n(turn)} ${n(x)} ${n(y)})">${esc(name)}</text>`);
  }
  return out.join('');
}

/** The nearest to the middle of the plan first; one that would cover another or a street name is left out. */
function numbers(houses: { at: Pt; text: string }[], view: Box, put: (p: Pt) => Pt, color: string, taken: Box[]): string {
  const size = 2.6;
  const [cx, cy] = [(view.x0 + view.x1) / 2, (view.y0 + view.y1) / 2];
  const far = ({ at: [x, y] }: { at: Pt }) => Math.hypot(x - cx, y - cy);
  return houses.filter(({ at: [x, y] }) => x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1).sort((a, b) => far(a) - far(b)).flatMap(({ at, text }) => {
    const [x, y] = put(at);
    const w = text.length * size * 0.6;
    const box = { x0: x - w / 2 - 0.4, x1: x + w / 2 + 0.4, y0: y - size / 2, y1: y + size / 2 };
    if (taken.some((k) => k.x0 < box.x1 && k.x1 > box.x0 && k.y0 < box.y1 && k.y1 > box.y0)) return [];
    taken.push(box);
    return [`<text x="${n(x)}" y="${n(y + size * 0.35)}" font-size="${size}" font-weight="600" fill="${color}" text-anchor="middle">${esc(text)}</text>`];
  }).join('');
}
/** Named streets that cross the window. */
export const streetNames = (data: ContextData | null, view: Box): string[] =>
  (data?.streets.ok ? [...new Set(data.streets.items.filter((s) => s.name && s.line.some((_, i) => i && clipSegment(s.line[i - 1], s.line[i], view))).map((s) => s.name!))].sort((a, b) => a.localeCompare(b, 'fr')) : []);

export const northArrow = (x: number, y: number, k = 1, color = '#000'): string =>
  `<g fill="${color}"><path d="M${n(x)} ${n(y)}l${n(2.4 * k)} ${n(8.5 * k)}l${n(-2.4 * k)} ${n(-1.8 * k)}l${n(-2.4 * k)} ${n(1.8 * k)}Z"/><text x="${n(x)}" y="${n(y - 1.1 * k)}" font-size="${n(3.4 * k)}" font-weight="600" text-anchor="middle">N</text></g>`;
