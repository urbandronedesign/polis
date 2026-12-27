/** Symbols, line badges and labels of the transport maps, in sheet millimetres. Pure.
 *  A mode is told by its letter, its shape and its line pattern; colour comes on top (checked in greyscale). */

import type { Pt } from '../../../volume/frame';
import { INK, MUTED, PAPER } from '../../classes';
import { clipSegment, type Box } from '../../geo';
import { esc } from '../../sheet';
import type { ThemeTools } from '../../theme';
import { byName, type Line, type Mode, type Network, type Stop, type Track } from './network';

// Same three hues as src/context/classes.ts: they pass the dataviz validator for all pairs on white.
export const HUE: Record<Mode, string> = { fer: INK, metro: '#257de0', tram: '#00b894', autre: MUTED, bus: '#f47230' };
const LETTER: Partial<Record<Mode, string>> = { fer: 'G', metro: 'M', tram: 'T' };

export const f = (v: number): string => String(+v.toFixed(2));
/** Average glyph width, a little generous: the printed font may be a wider fallback. */
export const wide = (s: string, size: number): number => s.length * size * 0.54;

/** Pieces of a line inside a box: a bus line is drawn over a few hundred metres, not over its whole route. */
export function pieces(line: Pt[], b: Box): Pt[][] {
  const out: Pt[][] = [];
  let joined = false;
  for (let i = 1; i < line.length; i++) {
    const c = clipSegment(line[i - 1], line[i], b);
    if (!c) { joined = false; continue; }
    if (joined) out[out.length - 1].push(c[1]);
    else out.push([c[0], c[1]]);
    joined = c[1][0] === line[i][0] && c[1][1] === line[i][1];
  }
  return out;
}

export function strokes(d: string, m: Mode, k: number): string {
  if (!d) return '';
  const pen = (color: string, w: number, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${f(w * k)}" stroke-linejoin="round"${more}/>`;
  const dash = (a: number, b: number) => ` stroke-dasharray="${f(a * k)} ${f(b * k)}"`;
  if (m === 'fer') return pen(INK, 1.1) + pen(PAPER, 0.65, dash(1.6, 1.6));
  if (m === 'metro') return pen(PAPER, 1.7) + pen(HUE.metro, 1.1);
  if (m === 'tram') return pen(PAPER, 1.5) + pen(HUE.tram, 1, dash(2.4, 0.6));
  if (m === 'autre') return pen(MUTED, 0.5, dash(0.5, 0.7));
  return pen(HUE.bus, 0.45);
}

export function drawTracks(tracks: Track[], t: ThemeTools): string {
  const out: string[] = [];
  for (const m of ['bus', 'autre', 'tram', 'metro', 'fer'] as Mode[]) {
    // Both directions of a line often share one drawing: once is enough.
    const d = [...new Set(tracks.filter((r) => r.mode === m).flatMap((r) => pieces(r.line, t.view).map(t.line)))].join('');
    if (d) out.push(`<g id="lignes-${m}">${strokes(d, m, t.k)}</g>`);
  }
  return out.join('');
}

export const markerRadius = (m: Mode): number => (m === 'bus' ? 0.8 : m === 'autre' ? 1.5 : 2);

export function marker([x, y]: Pt, m: Mode, k: number, off = false): string {
  const r = markerRadius(m) * k * (off ? 0.8 : 1);
  const paint = off ? `fill="${PAPER}" stroke="${MUTED}" stroke-width="${f(0.25 * k)}"` : `fill="${HUE[m]}" stroke="${PAPER}" stroke-width="${f(0.3 * k)}"`;
  const shape = m === 'fer' ? `<rect x="${f(x - r)}" y="${f(y - r)}" width="${f(2 * r)}" height="${f(2 * r)}" ${paint}/>`
    : m === 'tram' ? `<rect x="${f(x - r)}" y="${f(y - r)}" width="${f(2 * r)}" height="${f(2 * r)}" rx="${f(0.45 * r)}" ${paint}/>`
      : m === 'autre' ? `<path d="M${f(x)} ${f(y - r)}l${f(r)} ${f(r)}l${f(-r)} ${f(r)}l${f(-r)} ${f(-r)}Z" ${paint}/>`
        : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" ${paint}/>`;
  const l = LETTER[m];
  return shape + (l ? `<text x="${f(x)}" y="${f(y + r * 0.52)}" font-size="${f(r * 1.45)}" font-weight="700" text-anchor="middle" fill="${off ? MUTED : m === 'tram' ? INK : PAPER}">${l}</text>` : '');
}

/** Black or white, whichever reads better on a line's colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.19 ? INK : PAPER;
}

export interface Badge { name: string; color: string | null }
/** One badge per line name: branches and directions share it. */
export function badges(lines: Record<string, Line>, ids: string[]): Badge[] {
  const by = new Map<string, Badge>();
  for (const i of ids) { const l = lines[i]; if (l && !by.has(l.name)) by.set(l.name, { name: l.name, color: l.color }); }
  return [...by.values()].sort((a, b) => byName(a.name, b.name));
}

const badgeWidth = (b: Badge, size: number): number => Math.max(size * 1.5, wide(b.name, size) + size * 0.7);
export function badgeRows(all: Badge[], size: number, most: number): Badge[][] {
  const rows: Badge[][] = [];
  let w = Infinity;
  for (const b of all) {
    const bw = badgeWidth(b, size) + size * 0.25;
    if (w + bw > most) { rows.push([]); w = 0; }
    rows[rows.length - 1].push(b);
    w += bw;
  }
  return rows;
}
const rowWidth = (r: Badge[], size: number): number => r.reduce((s, b) => s + badgeWidth(b, size) + size * 0.25, 0);

export function drawBadges(rows: Badge[][], x0: number, y0: number, size: number): string {
  const h = size * 1.35;
  return rows.map((r, i) => {
    let x = x0;
    const y = y0 + i * (h + size * 0.2);
    return r.map((b) => {
      const w = badgeWidth(b, size);
      const s = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(size * 0.3)}" fill="${b.color ?? PAPER}" stroke="${b.color ? PAPER : MUTED}" stroke-width="${f(size * 0.08)}"/>`
        + `<text x="${f(x + w / 2)}" y="${f(y + size * 1.03)}" font-size="${f(size)}" font-weight="600" text-anchor="middle" fill="${b.color ? inkOn(b.color) : INK}">${esc(b.name)}</text>`;
      x += w + size * 0.25;
      return s;
    }).join('');
  }).join('');
}

interface Rect { x: number; y: number; w: number; h: number }
/** Places labels one after the other; one that finds no free spot is left out, never drawn over another. */
export class Room {
  private taken: Rect[] = [];
  private win: Rect;
  constructor(t: ThemeTools) {
    const [x0, y0] = t.put([t.view.x0, t.view.y1]);
    const [x1, y1] = t.put([t.view.x1, t.view.y0]);
    this.win = { x: x0 + t.k, y: y0 + t.k, w: x1 - x0 - 2 * t.k, h: y1 - y0 - 2 * t.k };
  }

  block(at: Pt, r: number): void { this.taken.push({ x: at[0] - r, y: at[1] - r, w: 2 * r, h: 2 * r }); }

  private free(r: Rect): boolean {
    const w = this.win;
    return r.x >= w.x && r.y >= w.y && r.x + r.w <= w.x + w.w && r.y + r.h <= w.y + w.h
      && !this.taken.some((o) => r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y);
  }

  /** Top left corner of a free box beside a symbol of radius `r`, or null. `far`: it needs a line to its symbol. */
  place([x, y]: Pt, r: number, w: number, h: number): { at: Pt; far: boolean } | null {
    for (const more of [0, r, 2.5 * r]) {
      const g = r * 1.25 + more;
      for (const [a, b] of [[g, -h / 2], [-g - w, -h / 2], [-w / 2, -g - h], [-w / 2, g], [g, -g - h / 2], [g, g - h / 2], [-g - w, -g - h / 2], [-g - w, g - h / 2]]) {
        const box = { x: x + a, y: y + b, w, h };
        if (this.free(box)) { this.taken.push(box); return { at: [box.x, box.y], far: more > 0 }; }
      }
    }
    return null;
  }
}

/** Name and line badges beside a stop. Empty when there is no room. */
export function stopLabel(net: Network, s: Stop, t: ThemeTools, room: Room, at: Pt, o: { size: number; radius: number; bold?: boolean; under?: string }): string {
  const size = o.size * t.k;
  const small = Math.max(1.7, o.size * 0.78) * t.k;
  const lines = s.lines.filter((i) => net.lines[i] && (s.mode !== 'bus' || !net.lines[i].night));
  const rows = badgeRows(badges(net.lines, lines), small, 24 * t.k);
  const h = size * 1.2 + (o.under ? small * 1.3 : 0) + rows.length * small * 1.55;
  const w = Math.max(wide(s.name, size) * (o.bold ? 1.06 : 1), wide(o.under ?? '', small), ...rows.map((r) => rowWidth(r, small)));
  const spot = room.place(at, o.radius * t.k, w, h);
  if (!spot) return '';
  const p = spot.at;
  const to: Pt = [Math.max(p[0], Math.min(p[0] + w, at[0])), Math.max(p[1], Math.min(p[1] + h, at[1]))];
  const long = Math.hypot(to[0] - at[0], to[1] - at[1]);
  const from = (i: 0 | 1) => at[i] + ((to[i] - at[i]) * o.radius * t.k) / long;
  return (spot.far ? `<path d="M${f(from(0))} ${f(from(1))}L${f(to[0])} ${f(to[1])}" stroke="${INK}" stroke-width="${f(0.18 * t.k)}"/>` : '')
    + t.label([p[0], p[1] + size * 0.95], size, s.name, o.bold ? 'font-weight="600"' : '')
    + (o.under ? t.label([p[0], p[1] + size * 1.2 + small * 0.95], small, o.under) : '')
    + drawBadges(rows, p[0], p[1] + size * 1.25 + (o.under ? small * 1.3 : 0), small);
}

/** Legend symbol of a mode: its line with its stop on it. */
export const modeSwatch = (m: Mode, k: number) => (x: number, y: number, w: number, h: number): string =>
  strokes(`M${f(x)} ${f(y + h / 2)}h${f(w)}`, m, k) + marker([x + w / 2, y + h / 2], m, k * 0.9);

