/** Small pieces shared by the panels of this family: a chart that takes a tap, a table, a printed sheet. */

import './form.css';
import { el } from '../../ui/dom';
import { createPress } from '../../ui/touch';
import { esc, glue, wrap } from '../../context/sheet';
import { printSvg, saveSvg } from '../../context/output';
import type { Stage3D } from '../../volume/scene3d';
import { keyed } from '../facades/kit';
import { ONPAPER } from './draw';

/** `body` in units of a `w` × `h` drawing. The whole drawing takes the tap: the mark nearest to the finger wins, so small marks stay reachable. */
/** A map whose colours are those drawn on the model: light ground in both themes, so that dark always means the same. */
export function onPaper(box: HTMLElement): HTMLElement {
  box.classList.add('fx-paper', 'paper');
  return box;
}
export function chart(label: string, w: number, h: number, body: string, tap?: (x: number, y: number) => void): HTMLElement {
  const box = el('div', { class: `fx-chart${tap ? ' tap' : ''}`, role: 'img', 'aria-label': label });
  box.innerHTML = `<svg viewBox="0 0 ${w} ${h}" width="100%" font-family="var(--font-ui)" aria-hidden="true">${body}</svg>`;
  if (tap) box.addEventListener('click', (e) => {
    const r = box.firstElementChild!.getBoundingClientRect();
    tap(((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h);
  });
  return box;
}

export function table(head: string[], rows: (string | HTMLElement)[][], caption: string): HTMLElement {
  return el('div', { class: 'fx-scroll' }, el('table', { class: 'fx-table' }, el('caption', {}, caption),
    el('thead', {}, el('tr', {}, ...head.map((x) => el('th', { scope: 'col' }, x)))),
    el('tbody', {}, ...rows.map(([first, ...rest]) => el('tr', {}, el('th', { scope: 'row' }, first), ...rest.map((x) => el('td', {}, x)))))));
}

export const notes = (title: string, all: string[]): HTMLElement => el('details', { class: 'fx-notes' }, el('summary', {}, title), ...all.map((x) => el('p', { class: 'srcline' }, x)));
export const button = (label: string, act: () => void, more: Record<string, string | boolean> = {}): HTMLButtonElement => el('button', { class: 'btn', type: 'button', onclick: act, ...more }, label);
/** One mark after the other, for the keyboard and for marks that lie on each other. */
export const stepper = (what: string, now: string, step: (d: 1 | -1) => void): HTMLElement => el('div', { class: 'fx-step', role: 'group', 'aria-label': what },
  button('Précédent', () => step(-1), { 'aria-label': `${what} : précédent` }), el('strong', { 'aria-live': 'polite' }, now), button('Suivant', () => step(1), { 'aria-label': `${what} : suivant` }));

/** A press that stays in place on the 3D view. Returns how to stop listening. */
export function onTap(stage: Stage3D, wanted: () => boolean, act: (x: number, y: number) => void): () => void {
  const press = createPress();
  const down = (e: PointerEvent) => press.down(e, wanted());
  const up = (e: PointerEvent) => { if (press.up(e) && wanted()) act(e.clientX, e.clientY); };
  stage.canvas.addEventListener('pointerdown', down);
  stage.canvas.addEventListener('pointerup', up);
  return () => { stage.canvas.removeEventListener('pointerdown', down); stage.canvas.removeEventListener('pointerup', up); };
}

/** Words over several lines on a sheet, `w` millimetres wide. */
export const block = (x: number, y: number, size: number, w: number, words: string, fill: string, bold = false): string =>
  wrap(glue(words), size, w).map((l, i) => `<text x="${x}" y="${(y + i * size * 1.35).toFixed(2)}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="600"' : ''}>${esc(l)}</text>`).join('');

export interface Key { title: string; sub: string; rows: { color: string; label: string }[]; foot: string }
/** The key of these analyses is in the panel; a picture of the view takes it along, as the strips of the others do. */
export async function withPictureKey(views: HTMLElement, blob: Blob | null, k: Key): Promise<Blob | null> {
  if (!blob) return blob;
  // `keyed` reads colours from the page: the strip is in it, out of sight, for that time only.
  const strip = el('div', { 'aria-hidden': 'true', style: 'position:fixed;left:-9999px;top:0' },
    el('div', { class: 'an-title' }, el('strong', {}, k.title), el('span', {}, k.sub)),
    el('ul', { class: 'an-rows' }, ...k.rows.map((r) => el('li', {}, el('span', { class: 'an-swatch', style: `background:${r.color}` }), r.label))),
    el('p', { class: 'an-foot' }, k.foot));
  views.append(strip);
  try { return await keyed(strip, blob); } finally { strip.remove(); }
}

export const COLUMN = 92;
export interface Sheet { title: string; sub: string; /** Drawn in millimetres on 420 × 297; the column on the right is taken by the words. */ body: string; column: { size?: number; bold?: boolean; text: string; gap?: number }[]; foot: string[] }
/** A3, landscape: drawings on the left, words on the right, sources at the bottom of the column. */
export function sheetSvg(s: Sheet): string {
  const c = ONPAPER;
  const x = 420 - 10 - COLUMN;
  const line = (y: number, size: number, words: string, bold: boolean, fill: string) => `<text x="${x}" y="${y.toFixed(2)}" font-size="${size}" fill="${fill}"${bold ? ' font-weight="600"' : ''}>${esc(words)}</text>`;
  const foot = s.foot.flatMap((f) => [...wrap(glue(f), 2.7, COLUMN), '']);
  let z = 297 - 10 - foot.length * 3.5 + 3.5;
  let out = '';
  // Long reservations make the words smaller: nothing may leave the page, the sources last of all.
  for (const f of [1, 0.93, 0.86, 0.8, 0.74, 0.68, 0.62]) {
    out = '';
    let y = 16;
    for (const { size = 3.4, bold = false, text, gap = 1.6 } of [{ size: 7, bold: true, text: s.title, gap: 2 }, { size: 3.6, text: s.sub, gap: 6 }, ...s.column.map((q) => ({ ...q, size: (q.size ?? 3.4) * f, gap: (q.gap ?? 1.6) * f }))]) {
      for (const l of wrap(glue(text), size, COLUMN)) { out += line(y, +size.toFixed(2), l, bold, c.ink); y += size * 1.35; }
      y += gap;
    }
    if (y <= z) break;
  }
  for (const l of foot) { out += line(z, 2.7, l, false, c.muted); z += 3.5; }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="420mm" height="297mm" viewBox="0 0 420 297" font-family="'Segoe UI', Inter, Arial, sans-serif"><rect width="420" height="297" fill="#ffffff"/>${s.body}<path d="M${x - 6} 10V287" stroke="${c.line}" stroke-width="0.3"/>${out}</svg>`;
}
export const outputs = (name: string, svg: () => string, host: HTMLElement): HTMLElement => el('div', { class: 'fx-actions' },
  button('Imprimer ou PDF (A3)', () => printSvg(svg(), name, 'A3', host)), button('Enregistrer en SVG', () => saveSvg(svg(), name)));
