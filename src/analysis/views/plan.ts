/** The view drawn in plan, in millimetres at a round scale: usable on a board. North up. Pure. */

import type { Pt } from '../../volume/frame';
import type { Seen } from './engine';
import { INK } from './look';

export interface PlanInput {
  seen: Seen;
  eye: Pt;
  parcel: Pt[];
  /** Outer rings and courtyards. */
  buildings: Pt[][][];
  project: Pt[][][];
  title: string;
  /** Lines under the drawing. */
  notes: string[];
}

const SCALES = [200, 500, 1000, 2000];
const SHEET = { w: 297, h: 210, x: 10, y: 10, dw: 277, dh: 158 };
const n1 = (v: number) => String(Math.round(v * 100) / 100);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The outline of what is seen at eye level. */
export function isovist(seen: Seen, eye: Pt): Pt[] {
  const { from, step, far, closed } = seen.level;
  const out = Array.from(far, (t, i): Pt => { const a = ((from + i * step) * Math.PI) / 180; return [eye[0] + Math.sin(a) * t, eye[1] + Math.cos(a) * t]; });
  return closed ? out : [eye, ...out];
}
/** The largest round scale at which the whole view holds on the sheet. */
export function scaleFor(shape: Pt[]): number {
  const [xs, ys] = [shape.map((p) => p[0]), shape.map((p) => p[1])];
  const [w, h] = [Math.max(...xs) - Math.min(...xs) + 10, Math.max(...ys) - Math.min(...ys) + 10];
  return SCALES.find((s) => (w * 1000) / s <= SHEET.dw && (h * 1000) / s <= SHEET.dh) ?? SCALES[SCALES.length - 1];
}

/** `sheet`: an A4 page with its title and notes; else the drawing alone, for the panel. */
export function planSvg(q: PlanInput, sheet: boolean): string {
  const shape = isovist(q.seen, q.eye);
  const scale = scaleFor(shape);
  const k = 1000 / scale;
  const all = [...shape, q.eye];
  const mid = [0, 1].map((a) => (Math.min(...all.map((p) => p[a])) + Math.max(...all.map((p) => p[a]))) / 2);
  const [cx, cy] = [SHEET.x + SHEET.dw / 2, SHEET.y + SHEET.dh / 2];
  const at = (p: Pt): Pt => [cx + (p[0] - mid[0]) * k, cy - (p[1] - mid[1]) * k];
  const path = (rings: Pt[][]) => rings.map((r) => `M${r.map((p) => at(p).map(n1).join(' ')).join('L')}Z`).join('');
  const [ex, ey] = at(q.eye);
  // The edge of the model is not an end of the view: dashed there.
  const { end, closed } = q.seen.level;
  const rim = closed ? shape : shape.slice(1);
  let [solid, open] = ['', ''];
  const loose = (i: number) => end[i] === 5 || end[i] === 0;
  for (let i = 0; i + (closed ? 0 : 1) < rim.length; i++) {
    const j = (i + 1) % rim.length;
    const d = `M${at(rim[i]).map(n1).join(' ')}L${at(rim[j]).map(n1).join(' ')}`;
    if (loose(i) && loose(j)) open += d; else solid += d;
  }
  const rings = [25, 50, 100, 200].filter((r) => r * k < 150 && r * k > 6);
  const drawing = `<g clip-path="url(#cadre)">
<path d="${path([shape])}" fill="${INK.seen}" fill-opacity=".45"/>
<path d="${q.buildings.map(path).join('')}" fill="#d9d5ca" stroke="#5f5a4c" stroke-width=".18" fill-rule="evenodd"/>
<path d="${q.project.map(path).join('')}" fill="${INK.projet}" stroke="${INK.projet}" stroke-width=".2" fill-rule="evenodd"/>
<path d="${path([q.parcel])}" fill="none" stroke="#1c1b16" stroke-width=".5" stroke-dasharray="4 1 .8 1"/>
${rings.map((r) => `<circle cx="${n1(ex)}" cy="${n1(ey)}" r="${n1(r * k)}" fill="none" stroke="#5f5a4c" stroke-width=".13" stroke-dasharray=".6 1"/><text x="${n1(ex)}" y="${n1(ey - r * k - 0.6)}" font-size="2.6" text-anchor="middle" fill="#1c1b16" stroke="#fff" stroke-width=".7" paint-order="stroke">${r} m</text>`).join('')}
<path d="${solid}" fill="none" stroke="#1c1b16" stroke-width=".3"/><path d="${open}" fill="none" stroke="#1c1b16" stroke-width=".3" stroke-dasharray="1.4 1.1"/>
<circle cx="${n1(ex)}" cy="${n1(ey)}" r="1.5" fill="#1c1b16" stroke="#fff" stroke-width=".5"/></g>`;
  const bar = [100, 50, 20, 10].find((m) => m * k <= 60)!;
  const [bx, by] = [SHEET.x + 4, SHEET.y + SHEET.dh - 4];
  const marks = `<g stroke="#1c1b16" stroke-width=".4" fill="none"><path d="M${bx} ${by - 1.5}v1.5h${n1(bar * k)}v-1.5"/></g><text x="${bx}" y="${by - 2.6}" font-size="3" fill="#1c1b16" stroke="#fff" stroke-width=".7" paint-order="stroke">${bar} m</text>
<g transform="translate(${SHEET.x + SHEET.dw - 7} ${SHEET.y + 12})"><path d="M0-8L2.4 0H-2.4Z" fill="#1c1b16"/><text y="4" font-size="3.6" text-anchor="middle" fill="#1c1b16">N</text></g>`;
  const defs = `<defs><clipPath id="cadre"><rect x="${SHEET.x}" y="${SHEET.y}" width="${SHEET.dw}" height="${SHEET.dh}"/></clipPath></defs>`;
  const font = 'font-family="Segoe UI, system-ui, sans-serif"';
  if (!sheet) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${SHEET.x} ${SHEET.y} ${SHEET.dw} ${SHEET.dh}" class="an-plan" role="img" aria-label="${esc(q.title)}" ${font}>${defs}${drawing}${marks}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHEET.w}mm" height="${SHEET.h}mm" viewBox="0 0 ${SHEET.w} ${SHEET.h}" ${font}><rect width="${SHEET.w}" height="${SHEET.h}" fill="#fff"/>${defs}${drawing}${marks}
<rect x="${SHEET.x}" y="${SHEET.y}" width="${SHEET.dw}" height="${SHEET.dh}" fill="none" stroke="#1c1b16" stroke-width=".25"/>
<text x="${SHEET.x}" y="176" font-size="5" font-weight="600" fill="#1c1b16">${esc(q.title)}</text><text x="${SHEET.x + SHEET.dw}" y="176" font-size="4" text-anchor="end" fill="#1c1b16">1:${scale} sur A4</text>
${q.notes.map((t, i) => `<text x="${SHEET.x}" y="${182 + 4.4 * i}" font-size="3" fill="#1c1b16">${esc(t)}</text>`).join('')}</svg>`;
}
