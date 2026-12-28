/** The sheet of one building on A4 pages drawn in millimetres: the footprint at a true scale, the values, then what the student wrote. */

import { esc } from '../../context/sheet';
import { scaleBar, type Poly } from '../../context/geo';
import type { Pt } from '../../volume/frame';
import { LOST, NONE, SOURCES, type Row } from './facts';
import { QUESTIONS, type Answers } from './part';

export const A4 = { w: 210, h: 297 };
const [LEFT, RIGHT, BOTTOM] = [14, 196, 276];
const BOX = { x: LEFT, y: 34, w: 104, h: 90 };
const [INK, MUTED, FAINT] = ['#1c1b16', '#615c4d', '#928b79'];
const FONT = "'Segoe UI', system-ui, sans-serif";
/** Usual scales of a drawing; the largest that holds the building is taken. */
const SCALES = [50, 100, 200, 500, 1000, 2000, 5000];

export interface Paper {
  /** « Bâtiment 1 sur 2 ». */
  name: string;
  /** Parcel and town. */
  place: string;
  building: Poly[];
  parcel: Poly[];
  neighbours: Poly[];
  rows: Row[];
  warnings: string[];
  answers: Answers;
  /** Edition and day of the BDNB, in words. */
  bdnb?: string;
  date: string;
}

const n = (v: number): string => String(+v.toFixed(2));

let ctx: CanvasRenderingContext2D | null | undefined;
/** Width in mm of a text `size` mm high. */
function widthOf(text: string, size: number, bold: boolean): number {
  if (ctx === undefined) ctx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!ctx) return text.length * size * 0.55;
  ctx.font = `${bold ? '600 ' : ''}100px ${FONT}`;
  return (ctx.measureText(text).width * size) / 100;
}
export function wrap(text: string, width: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (let word of paragraph.split(/[ \t]+/)) {
      if (line && widthOf(`${line} ${word}`, size, bold) > width) { out.push(line); line = ''; }
      // A word longer than the line is cut: nothing may leave the page.
      while (!line && word.length > 1 && widthOf(word, size, bold) > width) {
        let k = word.length - 1;
        while (k > 1 && widthOf(word.slice(0, k), size, bold) > width) k--;
        out.push(word.slice(0, k));
        word = word.slice(k);
      }
      line = line ? `${line} ${word}` : word;
    }
    out.push(line);
  }
  return out;
}

export function scaleFor(polys: Poly[], w = BOX.w - 8, h = BOX.h - 8): number {
  const all = polys.flatMap((p) => p.ring);
  const [xs, ys] = [all.map((p) => p[0]), all.map((p) => p[1])];
  const [dx, dy] = [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  return SCALES.find((s) => (dx * 1000) / s <= w && (dy * 1000) / s <= h) ?? 10_000;
}

interface Style { size?: number; bold?: boolean; colour?: string; italic?: boolean }
const write = (x: number, y: number, t: string, { size = 3.4, bold, colour = INK, italic }: Style = {}): string =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${colour}"${bold ? ' font-weight="600"' : ''}${italic ? ' font-style="italic"' : ''}>${esc(t)}</text>`;
const rule = (y: number, x0 = LEFT, x1 = RIGHT, dash = false): string => `<path d="M${n(x0)} ${n(y)}H${n(x1)}" stroke="${FAINT}" stroke-width=".2"${dash ? ' stroke-dasharray=".8 .8"' : ''}/>`;

function plan(p: Paper): string {
  const scale = scaleFor(p.building);
  const all = p.building.flatMap((b) => b.ring);
  const mid = (k: 0 | 1) => (Math.min(...all.map((q) => q[k])) + Math.max(...all.map((q) => q[k]))) / 2;
  const [cx, cy] = [mid(0), mid(1)];
  const at = ([x, y]: Pt): string => `${n(BOX.x + BOX.w / 2 + ((x - cx) * 1000) / scale)} ${n(BOX.y + BOX.h / 2 - ((y - cy) * 1000) / scale)}`;
  const path = (polys: Poly[]) => polys.flatMap((q) => [q.ring, ...q.holes]).map((r) => `M${r.map(at).join('L')}Z`).join('');
  const bar = scaleBar(scale, 60);
  const [kx, ky] = [BOX.x + BOX.w + 8, BOX.y];
  const key = (i: number, look: string, label: string) => `<rect x="${kx}" y="${n(ky + 38 + 7 * i)}" width="8" height="4.5" ${look}/>${write(kx + 11, ky + 41.6 + 7 * i, label)}`;
  const near = 'fill="#ede9de" stroke="#928b79" stroke-width=".2"';
  const own = 'fill="#c9c1ab" stroke="#1c1b16" stroke-width=".7"';
  const land = 'fill="none" stroke="#2f5170" stroke-width=".5" stroke-dasharray="3 1.2 .6 1.2"';
  // The clip is a nested <svg>: no identifier, so that several pages can live in one document.
  return `<svg x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" viewBox="${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}" style="width:${BOX.w}px;height:${BOX.h}px" overflow="hidden"><path d="${path(p.neighbours)}" fill-rule="evenodd" ${near}/><path d="${path(p.building)}" fill-rule="evenodd" stroke-linejoin="round" ${own}/><path d="${path(p.parcel)}" ${land}/></svg>
<rect x="${BOX.x}" y="${BOX.y}" width="${BOX.w}" height="${BOX.h}" fill="none" stroke="${FAINT}" stroke-width=".25"/>
${write(kx, ky + 6, `Emprise au 1:${scale.toLocaleString('fr-FR')}`, { size: 5, bold: true })}
<path d="M${kx} ${ky + 12}v3h${n(bar.mm)}v-3" fill="none" stroke="${INK}" stroke-width=".4"/>${write(kx, ky + 19, `${bar.metres.toLocaleString('fr-FR')} m, soit ${n(bar.mm).replace('.', ',')} mm sur la feuille`)}
${write(kx, ky + 25, 'Imprimez à 100 %, puis vérifiez cette barre.', { size: 3, colour: MUTED })}
<path d="M${kx + 60} ${ky + 71}l2.4 -7l2.4 7l-2.4 -1.6z" fill="${INK}"/>${write(kx + 61.2, ky + 75, 'N', { size: 3.2, bold: true })}
${key(0, own, 'Bâtiment de cette fiche')}${key(1, near, p.neighbours.length ? 'Autres bâtiments' : 'Autres bâtiments : non chargés')}${key(2, land, 'Parcelle (cadastre)')}`;
}

/** Fills pages from top to bottom. */
function book(p: Paper) {
  const pages: string[][] = [];
  const b = {
    y: 0,
    turn(): void {
      pages.push([write(LEFT, 18, 'Garder ou démolir ?', { size: 6.5, bold: true }), write(LEFT, 25, `${p.name} · ${p.place}`, { size: 3.8, colour: MUTED }), rule(28.5)]);
      b.y = 36;
    },
    /** Makes sure that `h` mm are free. */
    room(h: number): void { if (b.y + h > BOTTOM) b.turn(); },
    put(s: string): void { pages[pages.length - 1].push(s); },
    done: (): string[] => pages.map((body, i) => `<svg xmlns="http://www.w3.org/2000/svg" width="${A4.w}mm" height="${A4.h}mm" viewBox="0 0 ${A4.w} ${A4.h}" font-family="${FONT}"><rect width="${A4.w}" height="${A4.h}" fill="#fff"/>${body.join('\n')}${rule(279)}${write(LEFT, 283, SOURCES, { size: 2.6, colour: MUTED })}${write(LEFT, 287, p.bdnb ?? '', { size: 2.6, colour: MUTED })}${write(LEFT, 291, `Fait avec Polis le ${p.date}. Valeurs publiées ou calculées, non vérifiées sur place. Polis ne donne pas d’avis. Page ${i + 1} sur ${pages.length}.`, { size: 2.6, colour: MUTED })}</svg>`),
  };
  b.turn();
  return b;
}

export function pagesOf(p: Paper): string[] {
  const b = book(p);
  b.put(plan(p));
  b.y = BOX.y + BOX.h + 9;

  const [X, W] = [66, RIGHT - 66];
  for (const row of p.rows) {
    const lines: { t: string; s: Style; h: number }[] = [];
    for (const f of row.facts) {
      for (const t of wrap(`${f.text} (${f.kind})`, W, 3.5, true)) lines.push({ t, s: { size: 3.5, bold: true }, h: 4.3 });
      for (const t of wrap([f.source, f.note].filter(Boolean).join('. '), W, 2.8)) lines.push({ t, s: { size: 2.8, colour: MUTED }, h: 3.6 });
    }
    if (!row.facts.length) lines.push({ t: row.missing ? LOST : NONE, s: { size: 3.5, italic: true, colour: MUTED }, h: 4.3 });
    if (row.missing) lines.push({ t: row.missing, s: { size: 2.8, colour: MUTED }, h: 3.6 });
    const name = wrap(row.label, X - LEFT - 4, 3.5);
    b.room(Math.max(4.3 * name.length, lines.reduce((s, l) => s + l.h, 0)) + 2);
    const top = b.y;
    name.forEach((t, i) => b.put(write(LEFT, top + 4.3 * i, t, { size: 3.5, colour: MUTED })));
    for (const l of lines) { b.put(write(X, b.y, l.t, l.s)); b.y += l.h; }
    b.y = Math.max(b.y, top + 4.3 * name.length);
    b.put(rule(b.y - 2.4, LEFT, RIGHT, true));
    b.y += 1.8;
  }
  for (const w of p.warnings) wrap(`À savoir : ${w}`, RIGHT - LEFT, 3).forEach((t) => { b.room(4); b.put(write(LEFT, b.y, t, { size: 3 })); b.y += 4; });

  // What the student thinks: always on its own page, with lines to write on where nothing was typed.
  b.turn();
  const blank = (x0: number, x1: number, from: number, count: number) => Array.from({ length: count }, (_, i) => rule(from + 8 * i, x0, x1)).join('');
  const half = (RIGHT - LEFT - 8) / 2;
  const sides = ([['Garder', p.answers.keep], ['Démolir', p.answers.demolish]] as const).map(([title, t], k) => ({ title, x: LEFT + k * (half + 8), lines: t.trim() ? wrap(t.trim(), half, 3.4) : [] }));
  const headings = () => { for (const s of sides) b.put(write(s.x, b.y, s.title, { size: 4.6, bold: true })); b.y += 7; };
  headings();
  const long = Math.max(...sides.map((s) => s.lines.length));
  if (!long) b.put(sides.map((s) => blank(s.x, s.x + half, b.y + 5, 6)).join(''));
  else for (const s of sides) if (!s.lines.length) b.put(blank(s.x, s.x + half, b.y + 5, 6));
  const start = b.y;
  for (let i = 0; i < long; i++) {
    if (b.y + 4.4 > BOTTOM) { b.turn(); headings(); }
    for (const s of sides) if (s.lines[i]) b.put(write(s.x, b.y, s.lines[i]));
    b.y += 4.4;
  }
  // Still on the first page: the blank lines beside a short text need their room.
  if (sides.some((s) => !s.lines.length) && b.y >= start) b.y = Math.max(b.y, start + 50);
  b.y += 6;
  for (const q of QUESTIONS) {
    const t = p.answers.answers[q.id]?.trim() ?? '';
    const asked = wrap(q.ask, RIGHT - LEFT, 3);
    b.room(6 + 4 * asked.length + (t ? 5 : 16));
    b.put(write(LEFT, b.y, q.title, { size: 3.8, bold: true }));
    b.y += 4.6;
    for (const a of asked) { b.put(write(LEFT, b.y, a, { size: 3, colour: MUTED })); b.y += 4; }
    b.y += 0.8;
    if (t) for (const l of wrap(t, RIGHT - LEFT, 3.4)) { b.room(4.4); b.put(write(LEFT, b.y, l)); b.y += 4.4; }
    else { b.put(blank(LEFT, RIGHT, b.y + 4, 2)); b.y += 14; }
    b.y += 4;
  }
  return b.done();
}
