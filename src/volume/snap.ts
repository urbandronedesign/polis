/** Drawing aids on a horizontal plane: corners, edges, right angles. Pure. */

import { ccw, type Pt } from './frame';
import { edge } from './shape';

export interface Snap {
  p: Pt;
  kind: 'corner' | 'edge' | 'free';
  /** Direction of the edge caught. */
  dir?: Pt;
}

/** Nearest corner within `tol` metres, else nearest edge, else the point itself. */
export function snapTo(p: Pt, rings: Pt[][], tol: number): Snap {
  let best: Snap = { p, kind: 'free' };
  let d = tol;
  for (const r of rings) for (const q of r) {
    const k = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (k < d) [best, d] = [{ p: q, kind: 'corner' }, k];
  }
  if (best.kind === 'corner') return best;
  for (const r of rings) r.forEach((_, i) => {
    const e = edge(r, i);
    if (!(e.len > 0)) return;
    const t = Math.min(e.len, Math.max(0, (p[0] - e.a[0]) * e.dir[0] + (p[1] - e.a[1]) * e.dir[1]));
    const q: Pt = [e.a[0] + e.dir[0] * t, e.a[1] + e.dir[1] * t];
    const k = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (k < d) [best, d] = [{ p: q, kind: 'edge', dir: e.dir }, k];
  });
  return best;
}

export function longestDir(r: Pt[]): Pt {
  return r.map((_, i) => edge(r, i)).reduce((a, b) => (b.len > a.len + 1e-6 ? b : a)).dir;
}

const step = (v: number) => Math.round(v * 20) / 20;

/** Signed width and depth from `a` to `b` along `dir` and its left; to the nearest 5 cm unless exact. */
export function extent(a: Pt, b: Pt, dir: Pt, exact: boolean): [number, number] {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const s = x * dir[0] + y * dir[1];
  const t = -x * dir[1] + y * dir[0];
  return exact ? [s, t] : [step(s), step(t)];
}

export function rectangle(a: Pt, dir: Pt, w: number, d: number): Pt[] {
  const at = (s: number, t: number): Pt => [a[0] + s * dir[0] - t * dir[1], a[1] + s * dir[1] + t * dir[0]];
  return ccw([at(0, 0), at(w, 0), at(w, d), at(0, d)]);
}

/** Next corner of a polygon: along or across `dir` when close to it (6°), length to 5 cm. */
export function squared(from: Pt, to: Pt, dir: Pt): Pt {
  const [s, t] = extent(from, to, dir, true);
  const near = Math.tan((6 * Math.PI) / 180);
  const [u, v] = Math.abs(t) < Math.abs(s) * near ? [step(s), 0] : Math.abs(s) < Math.abs(t) * near ? [0, step(t)] : [s, t];
  return [from[0] + u * dir[0] - v * dir[1], from[1] + u * dir[1] + v * dir[0]];
}

/** "12,5 x 8" → [12.5, 8]. */
export const numbersIn = (text: string): number[] => (text.match(/-?\d+(?:[.,]\d+)?/g) ?? []).map((v) => Number(v.replace(',', '.')));
