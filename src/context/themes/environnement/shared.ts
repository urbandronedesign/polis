/** What the environment maps share: requests, contour lines, areas, colours. Every doubt is an error: a hole would read as "nothing here". */

import type { Frame, Pt } from '../../../volume/frame';
import { signedArea } from '../../../volume/frame';
import { INK, PALE, type Klass } from '../../classes';
import { fetchContext } from '../../data';
import type { Box, Poly } from '../../geo';
import type { ThemeRequest, ThemeTools } from '../../theme';

/** One-hue ramps, light to dark: checked on white with the dataviz validator (`--ordinal`), so they also read in greyscale. */
export const WARM = ['#ff9a5f', '#e56f17', '#b55505', '#873d02', '#532302'];
export const GREEN = ['#6eca73', '#4aa651', '#248430', '#026117', '#033c0c'];
/** Covers the whole sheet, so its lightest step may come close to white. */
export const VIOLET = ['#ebe3fd', '#c9adfe', '#ab79f5', '#8451c9', '#5f279e', '#340060'];

export const steps = (id: string, ramp: string[], labels: string[]): Klass[] => labels.map((label, i) => ({ id: `${id}${i}`, label, fill: ramp[i] }));
export const unknown = (id: string, label: string): Klass => ({ id, label, fill: PALE, unknown: true });
/** How many limits a value has reached: 0 = under the first. */
export const rank = (v: number, limits: number[]): number => limits.filter((l) => v >= l).length;

export const fr = (v: number, digits = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const percent = (v: number): string => (v > 0 && v < 0.01 ? '< 1 %' : `${fr(v * 100)} %`);
export const plural = (n: number, one: string, many = `${one}s`): string => `${fr(n)} ${n > 1 ? many : one}`;

export async function get(who: string, url: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000), ...init });
  if (!res.ok) throw new Error(`${who} : réponse HTTP ${res.status}`);
  return res;
}

export async function json(who: string, url: string, init: RequestInit = {}): Promise<unknown> {
  const text = await (await get(who, url, init)).text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new Error(`${who} : réponse illisible ou coupée`);
  }
}

export interface LonLatBox { w: number; s: number; e: number; n: number }
export function lonLat(frame: Frame, b: Box): LonLatBox {
  const [w, s] = frame.toLonLat([b.x0, b.y0]);
  const [e, n] = frame.toLonLat([b.x1, b.y1]);
  return { w, s, e, n };
}
export const meets = (a: LonLatBox, b: LonLatBox): boolean => a.w < b.e && a.e > b.w && a.s < b.n && a.n > b.s;
export const grownBox = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });
export const rectangle = (b: Box): Poly => ({ ring: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], holes: [] });

// --- grids ---------------------------------------------------------------------

/** Values on a regular grid of local metres. Row 0 = north; `x0`, `y0` = centre of the first cell. */
export interface Grid { x0: number; y0: number; cell: number; w: number; h: number; z: Float32Array }

export function gridOver(b: Box, cell: number): Grid {
  const [w, h] = [Math.ceil((b.x1 - b.x0) / cell), Math.ceil((b.y1 - b.y0) / cell)];
  return { x0: b.x0 + cell / 2, y0: b.y1 - cell / 2, cell, w, h, z: new Float32Array(w * h) };
}
export const centre = (g: Grid, i: number): Pt => [g.x0 + (i % g.w) * g.cell, g.y0 - Math.floor(i / g.w) * g.cell];
export function at(g: Grid, [x, y]: Pt): number {
  const [c, r] = [Math.round((x - g.x0) / g.cell), Math.round((g.y0 - y) / g.cell)];
  return c < 0 || r < 0 || c >= g.w || r >= g.h ? NaN : g.z[r * g.w + c];
}
/** Share of the cells inside `view` that pass the test. */
export function share(g: Grid, view: Box, test: (v: number) => boolean): number {
  let [all, own] = [0, 0];
  for (let i = 0; i < g.z.length; i++) {
    const [x, y] = centre(g, i);
    if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
    all++;
    if (test(g.z[i])) own++;
  }
  return all ? own / all : 0;
}

/** Writes `v` in the cells whose centre is inside; courtyards are left alone. */
export function paint(g: Grid, polys: Poly[], v: number): void {
  for (const p of polys) {
    const rows = new Map<number, number[]>();
    for (const ring of [p.ring, ...p.holes]) {
      ring.forEach(([ax, ay], i) => {
        const [bx, by] = ring[(i + 1) % ring.length];
        const from = Math.max(0, Math.ceil((g.y0 - Math.max(ay, by)) / g.cell));
        const to = Math.min(g.h - 1, Math.floor((g.y0 - Math.min(ay, by)) / g.cell));
        for (let r = from; r <= to; r++) {
          const y = g.y0 - r * g.cell;
          if (ay > y === by > y) continue;
          const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
          const list = rows.get(r);
          if (list) list.push(x);
          else rows.set(r, [x]);
        }
      });
    }
    for (const [r, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const to = Math.min(g.w - 1, Math.floor((xs[k + 1] - g.x0) / g.cell));
        for (let c = Math.max(0, Math.ceil((xs[k] - g.x0) / g.cell)); c <= to; c++) g.z[r * g.w + c] = v;
      }
    }
  }
}

/** Douglas–Peucker on a closed ring. */
export function simplify(ring: Pt[], tol: number): Pt[] {
  if (ring.length < 5) return ring;
  const keep = new Uint8Array(ring.length + 1);
  const far = ring.reduce((b, p, i) => (Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) > Math.hypot(ring[b][0] - ring[0][0], ring[b][1] - ring[0][1]) ? i : b), 0);
  const todo: [number, number][] = [[0, far], [far, ring.length]];
  keep[0] = keep[far] = 1;
  while (todo.length) {
    const [a, b] = todo.pop()!;
    const [p, q] = [ring[a], ring[b % ring.length]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dx, dy) || 1;
    let [most, worst] = [tol, -1];
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((ring[i][0] - p[0]) * dy - (ring[i][1] - p[1]) * dx) / l;
      if (d > most) [most, worst] = [d, i];
    }
    if (worst > 0) { keep[worst] = 1; todo.push([a, worst], [worst, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}

/**
 * Outline of what reaches `limit`, by marching squares, in the unit of the grid's metres.
 * One area whose rings alternate (even-odd): holes need no owner. Null when nothing does.
 */
export function contour(g: Grid, limit: number, minArea = 0, tol = g.cell * 0.2): Poly | null {
  const { w, h, z } = g;
  // One ring of cells around the grid, just under the limit, closes every outline.
  const v = (c: number, r: number) => (c < 0 || r < 0 || c >= w || r >= h ? limit - 1 : z[r * w + c]);
  const W = w + 2;
  const next = new Map<number, number>();
  const where = new Map<number, Pt>();
  const cross = (c0: number, r0: number, c1: number, r1: number): Pt => {
    const [a, b] = [v(c0, r0), v(c1, r1)];
    const t = Math.min(0.999, Math.max(0.001, (limit - a) / (b - a)));
    return [g.x0 + (c0 + t * (c1 - c0)) * g.cell, g.y0 - (r0 + t * (r1 - r0)) * g.cell];
  };
  for (let r = -1; r < h; r++) {
    for (let c = -1; c < w; c++) {
      const [a, b, d, e] = [v(c, r) >= limit, v(c + 1, r) >= limit, v(c + 1, r + 1) >= limit, v(c, r + 1) >= limit];
      if (a === b && b === d && d === e) continue;
      const id = (r + 1) * W + c + 1;
      const [top, right, bottom, left] = [id * 2, (id + 1) * 2 + 1, (id + W) * 2, id * 2 + 1];
      if (a !== b) where.set(top, cross(c, r, c + 1, r));
      if (a !== e) where.set(left, cross(c, r, c, r + 1));
      if (b !== d) where.set(right, cross(c + 1, r, c + 1, r + 1));
      if (e !== d) where.set(bottom, cross(c, r + 1, c + 1, r + 1));
      // Clockwise round the cell: each way out is joined to the way in.
      const out: number[] = [];
      const back: number[] = [];
      if (a && !b) out.push(top); else if (!a && b) back.push(top);
      if (b && !d) out.push(right); else if (!b && d) back.push(right);
      if (d && !e) out.push(bottom); else if (!d && e) back.push(bottom);
      if (e && !a) out.push(left); else if (!e && a) back.push(left);
      if (out.length === 1) next.set(out[0], back[0]);
      else if (a) { next.set(top, left); next.set(bottom, right); }
      else { next.set(right, top); next.set(left, bottom); }
    }
  }
  const rings: Pt[][] = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const ring: Pt[] = [];
    for (let k: number | undefined = start; k !== undefined;) {
      ring.push(where.get(k)!);
      const n: number | undefined = next.get(k);
      next.delete(k);
      k = n === start ? undefined : n;
    }
    if (ring.length >= 3 && Math.abs(signedArea(ring)) > minArea) rings.push(simplify(ring, tol));
  }
  const [ring, ...holes] = rings.filter((r) => r.length >= 3);
  return ring ? { ring, holes } : null;
}

// --- drawing -------------------------------------------------------------------

/** Building outlines, to be drawn over a colour that covers the sheet's pale buildings. The sheet has them already: nothing is asked again. */
export async function buildingsOf(r: ThemeRequest): Promise<Poly[]> {
  const { buildings } = await fetchContext(r.frame, r.view, 0);
  return buildings.ok ? buildings.items.flatMap((b) => b.polys) : [];
}
export const outlines = (t: ThemeTools, polys: Poly[]): string =>
  (polys.length ? `<path id="contours" d="${t.path(polys)}" fill="none" stroke="${INK}" stroke-width="${+(0.08 * t.k).toFixed(2)}" stroke-opacity="0.6"/>` : '');
