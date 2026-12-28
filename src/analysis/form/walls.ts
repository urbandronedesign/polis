/** Finds quickly which shape holds a point, and the first wall met in a direction. Shapes are sorted in squares of 20 m. Pure. */

import type { Pt } from '../../volume/frame';

const S = 20;
export interface Shape { ring: Pt[]; holes: Pt[][] }
export interface Met { /** Metres from the start. */ d: number; /** Index of the shape. */ of: number; /** Direction of the wall, a unit vector. */ along: Pt }
export interface Walls { at(p: Pt): number; meet(p: Pt, u: Pt, most: number, skip?: (of: number) => boolean): Met | null }

export function createWalls(shapes: Shape[]): Walls {
  const walls = new Map<string, [Pt, Pt, number][]>();
  const holds = new Map<string, number[]>();
  const put = <T,>(m: Map<string, T[]>, x0: number, y0: number, x1: number, y1: number, v: T) => {
    for (let x = Math.floor(x0 / S); x <= Math.floor(x1 / S); x++) for (let y = Math.floor(y0 / S); y <= Math.floor(y1 / S); y++) {
      const k = `${x},${y}`;
      const l = m.get(k);
      if (l) l.push(v); else m.set(k, [v]);
    }
  };
  shapes.forEach(({ ring, holes }, i) => {
    const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
    put(holds, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), i);
    for (const r of [ring, ...holes]) r.forEach((a, k) => {
      const b = r[(k + 1) % r.length];
      put(walls, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]), [a, b, i]);
    });
  });
  const odd = (p: Pt, r: Pt[]): boolean => {
    let o = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < r[j][0] + ((p[1] - r[j][1]) / (r[i][1] - r[j][1])) * (r[i][0] - r[j][0])) o = !o;
    }
    return o;
  };
  return {
    at: (p) => (holds.get(`${Math.floor(p[0] / S)},${Math.floor(p[1] / S)}`) ?? []).find((i) => odd(p, shapes[i].ring) && !shapes[i].holes.some((h) => odd(p, h))) ?? -1,
    meet(p, u, most, skip) {
      let best: Met | null = null;
      const seen = new Set<string>();
      for (let t = 0; t <= most + S / 2; t += S / 2) {
        // The squares beside the ray too: a step may jump over a corner.
        if (best && best.d < t - S) break;
        const [cx, cy] = [Math.floor((p[0] + u[0] * t) / S), Math.floor((p[1] + u[1] * t) / S)];
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
          const k = `${x},${y}`;
          if (seen.has(k)) continue;
          seen.add(k);
          for (const [a, b, of] of walls.get(k) ?? []) {
            if (skip?.(of)) continue;
            const [wx, wy] = [b[0] - a[0], b[1] - a[1]];
            const den = u[0] * wy - u[1] * wx;
            if (Math.abs(den) < 1e-9) continue;
            const [ox, oy] = [a[0] - p[0], a[1] - p[1]];
            const d = (ox * wy - oy * wx) / den;
            const s = (ox * u[1] - oy * u[0]) / den;
            if (d < 0 || d > most || s < 0 || s > 1 || (best && d >= best.d)) continue;
            const l = Math.hypot(wx, wy);
            best = { d, of, along: [wx / l, wy / l] };
          }
        }
      }
      return best;
    },
  };
}
