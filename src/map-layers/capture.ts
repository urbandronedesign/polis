/**
 * Reads back what a themed sheet (src/context) draws, as shapes for the live map: same data, same
 * classes, same colours, nothing written twice. The sheet's own tools are replaced by some that keep
 * the ground shapes; the little SVG left around them (colours, widths, circles) is then read. Pure.
 *
 * Text placed for one paper scale is dropped unless it comes from `label`; `skip` names the groups to leave out.
 */

import { INK, PALE, type Klass } from '../context/classes';
import type { Box, Poly, Scale } from '../context/geo';
import type { ThemeDrawing, ThemeMap, ThemeTools } from '../context/theme';
import type { Pt } from '../volume/frame';
import { outline } from './geometry';
import { textPicture } from './pictures';
import { blankDrawing, type Drawing } from './model';

/** Screen pixels for one millimetre of the sheet. */
export const PX = 3.6;
/** Building outlines and water drawn again over a colour: on the live map the plan shows through. */
const UNDER = ['contours', 'eau-dessus'];

interface Kept { polys: Poly[][]; lines: Pt[][]; areas: [Klass, Poly[]][]; labels: [Pt, string][] }

export function captureTools(view: Box, scale: Scale): { tools: ThemeTools; kept: Kept } {
  const kept: Kept = { polys: [], lines: [], areas: [], labels: [] };
  const seen = new Map<string, string>();
  const tools: ThemeTools = {
    view, scale, k: scale / 1000, mm: 1,
    put: ([x, y]) => [x, -y],
    path: (polys) => (polys.length ? `@p${kept.polys.push(polys) - 1};` : ''),
    // The same line comes back as the same text: maps rely on it to draw it once.
    line: (points) => {
      const id = points.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ');
      if (!seen.has(id)) seen.set(id, `@l${kept.lines.push(points) - 1};`);
      return seen.get(id)!;
    },
    areas: (c, polys) => (polys.length ? `<areas n="${kept.areas.push([c, polys]) - 1}"/>` : ''),
    label: (at, _size, text) => `<label n="${kept.labels.push([[at[0], -at[1]], text]) - 1}"/>`,
  };
  return { tools, kept };
}

/** Pieces of an ordinary path, in local metres. Only the commands the maps use. */
export function readPath(d: string): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [];
  let [x, y] = [0, 0];
  const end = () => { if (run.length > 1) out.push(run); run = []; };
  for (const [, c, list] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const v = (list.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    if (c === 'Z' || c === 'z') { if (run.length) run.push(run[0]); end(); continue; }
    const step = c === 'h' || c === 'H' || c === 'v' || c === 'V' ? 1 : 2;
    if (!'MLHVlhv'.includes(c)) throw new Error(`tracé non reconnu (${c})`);
    for (let i = 0; i + step <= v.length; i += step) {
      if (c === 'M' && i === 0) end();
      if (c === 'H') x = v[i];
      else if (c === 'h') x += v[i];
      else if (c === 'V') y = v[i];
      else if (c === 'v') y += v[i];
      else if (c === 'l') { x += v[i]; y += v[i + 1]; } else [x, y] = [v[i], v[i + 1]];
      run.push([x, -y]);
    }
  }
  end();
  return out;
}

/** A colour as seen through a veil on white paper: what the legend of the sheet shows. */
export function onPaper(hex: string, veil: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex) || veil >= 1) return hex.toLowerCase();
  return `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * veil + 255 * (1 - veil)).toString(16).padStart(2, '0')).join('')}`;
}

type Style = Record<string, string> & { skip?: string };
const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity'];

export function capture(map: ThemeMap, data: unknown, view: Box, scale: Scale, skip: string[] = []): Drawing {
  const { tools, kept } = captureTools(view, scale);
  const got: ThemeDrawing = map.draw(data, tools);
  const { k } = tools;
  const hidden = new Set([...UNDER, ...skip]);
  const out: Drawing = { ...blankDrawing(), legend: got.legend ?? map.legend, rows: got.rows, total: got.total, notes: got.notes, source: got.source, period: got.period, k };
  const stack: Style[] = [{ veil: '1' } as Style];
  let rank = 0;

  const stroke = (s: Style, lines: Pt[][]) => {
    if (!lines.length || !s.stroke || s.stroke === 'none') return;
    const width = Number(s['stroke-width'] ?? k);
    const dash = s['stroke-dasharray'] && s['stroke-dasharray'] !== 'none' ? s['stroke-dasharray'].split(/[\s,]+/).map((v) => +(Number(v) / width).toFixed(2)) : undefined;
    out.strokes.push({ color: s.stroke, width: Math.max(0.6, (width / k) * PX), dash, opacity: Number(s.veil) * Number(s['stroke-opacity'] ?? 1), lines });
  };

  for (const m of got.body.matchAll(/<(\/?)([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*(\/?)>/g)) {
    const [, close, tag, list, self] = m;
    if (close) { stack.pop(); continue; }
    const own = Object.fromEntries([...list.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, a, v]) => [a, v]));
    const up = stack[stack.length - 1];
    const s = { ...Object.fromEntries(INHERITED.flatMap((a) => (up[a] === undefined ? [] : [[a, up[a]]]))), ...own } as Style;
    s.veil = String(Number(up.veil) * Number(own.opacity ?? 1));
    if (up.skip || hidden.has(own.id)) s.skip = 'yes';
    if (!self) stack.push(s);
    if (s.skip || tag === 'g' || tag === 'text') continue;

    const veil = Number(s.veil) * Number(s['fill-opacity'] ?? 1);
    if (tag === 'areas') {
      const [c, polys] = kept.areas[Number(own.n)];
      out.fills.push({ color: c.fill === 'none' ? null : c.unknown ? PALE : onPaper(c.fill, veil), hatch: c.hatch, dashed: c.unknown, polys });
    } else if (tag === 'label') {
      const [at, text] = kept.labels[Number(own.n)];
      out.marks.push({ at, svg: textPicture(text), rank: rank++ });
    } else if (tag === 'circle') {
      const fill = !s.fill || s.fill === 'none' ? '#ffffff' : s.fill;
      out.dots.push({ at: [Number(own.cx), -Number(own.cy)], color: onPaper(fill, veil), r: Math.max(2.2, (Number(own.r) / k) * PX), ring: s.stroke && s.stroke !== 'none' ? s.stroke : '#ffffff' });
    } else if (tag === 'path') {
      const d = own.d ?? '';
      const areas = [...d.matchAll(/@p(\d+);/g)].map(([, i]) => kept.polys[Number(i)]);
      const lines = [...d.matchAll(/@l(\d+);/g)].map(([, i]) => kept.lines[Number(i)]);
      const raw = readPath(d.replace(/@[pl]\d+;/g, ''));
      if (s.fill !== 'none' && areas.length) {
        const all = areas.flat();
        // One even-odd path is one shape: a ring drawn twice is a hole.
        const polys = s['fill-rule'] === 'evenodd' ? [{ ring: all[0].ring, holes: [...all[0].holes, ...all.slice(1).flatMap((p) => [p.ring, ...p.holes])] }] : all;
        out.fills.push({ color: onPaper(s.fill ?? INK, veil), polys });
      }
      stroke(s, [...(areas.length ? outline(areas.flat(), view) : []), ...lines, ...raw]);
    } else if (tag !== 'rect') throw new Error(`dessin non reconnu (${tag})`);
  }
  return out;
}
