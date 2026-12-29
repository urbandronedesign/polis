/**
 * Distances that stay on the parcel. Earth does not cross the neighbour's land: where the straight way leaves the parcel, it
 * goes round its inward corners instead. Exact: the shortest way inside a polygon only ever turns at such corners. Pure.
 */

import type { Pt } from '../frame';

export interface Ways {
  /** ax, ay, bx, by of each side of the parcel. */
  sides: Float64Array;
  /** Inward corners, a hair inside. */
  corners: Pt[];
  /** Shortest way from each corner to each other. */
  between: number[][];
}
/** A hair (m): what is on the limit is looked at from just inside. */
const HAIR = 1e-3;

/** `land`: outer rings counter-clockwise, enclaves clockwise. Null when every straight way stays inside: one piece, no inward corner. */
export function waysOf(land: Pt[][]): Ways | null {
  const corners: Pt[] = [];
  for (const r of land) r.forEach((b, i) => {
    const [a, c] = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]];
    const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
    const [u, v] = [Math.hypot(ux, uy) || 1, Math.hypot(vx, vy) || 1];
    // A dent smaller than what `sees` lets through is drawing noise; any deeper one stops a way along the side.
    if ((ux * vy - uy * vx) / (Math.hypot(ux + vx, uy + vy) || 1) > -HAIR / 2) return;
    const [nx, ny] = [-uy / u - vy / v, ux / u + vx / v];
    const l = Math.hypot(nx, ny) || 1;
    corners.push([b[0] + (HAIR * nx) / l, b[1] + (HAIR * ny) / l]);
  });
  if (!corners.length && land.length === 1) return null;
  const sides = Float64Array.from(land.flatMap((r) => r.flatMap((a, i) => [...a, ...r[(i + 1) % r.length]])));
  const w: Ways = { sides, corners, between: [] };
  const n = corners.length;
  w.between = corners.map((a, i) => corners.map((b, j) => (i === j ? 0 : sees(w, a[0], a[1], b[0], b[1]) ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity)));
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) w.between[i][j] = Math.min(w.between[i][j], w.between[i][k] + w.between[k][j]);
  return w;
}

/** Is the straight way from `a`, strictly on the parcel, to `b` all on it? `b` may lie on the limit. */
export function sees({ sides }: Ways, ax: number, ay: number, bx: number, by: number): boolean {
  let [dx, dy] = [bx - ax, by - ay];
  const l = Math.sqrt(dx * dx + dy * dy);
  if (l < 2 * HAIR) return true;
  const k = 1 - (1.5 * HAIR) / l;
  dx *= k; dy *= k;
  for (let i = 0; i < sides.length; i += 4) {
    const [px, py] = [sides[i] - ax, sides[i + 1] - ay];
    const [qx, qy] = [sides[i + 2] - ax, sides[i + 3] - ay];
    if ((dx * py - dy * px) * (dx * qy - dy * qx) > 0) continue;
    const [ex, ey] = [qx - px, qy - py];
    if ((ex * -py - ey * -px) * (ex * (dy - py) - ey * (dx - px)) < 0) return false;
  }
  return true;
}

/** The nearest point of the limit, taken a hair inside the parcel. */
export function justInside({ sides }: Pick<Ways, 'sides'>, x: number, y: number): { at: Pt; d: number } {
  let [best, at]: [number, Pt] = [Infinity, [x, y]];
  for (let i = 0; i < sides.length; i += 4) {
    const [ax, ay, dx, dy] = [sides[i], sides[i + 1], sides[i + 2] - sides[i], sides[i + 3] - sides[i + 1]];
    const l2 = dx * dx + dy * dy;
    if (!l2) continue;
    const l = Math.sqrt(l2);
    // Not at the very end of a side: there the neighbouring one would be crossed.
    const t = Math.max(Math.min(0.5, (2 * HAIR) / l), Math.min(Math.max(0.5, 1 - (2 * HAIR) / l), ((x - ax) * dx + (y - ay) * dy) / l2));
    const [qx, qy] = [ax + t * dx, ay + t * dy];
    const d = (x - qx) ** 2 + (y - qy) ** 2;
    if (d < best) [best, at] = [d, [qx - (HAIR * dy) / l, qy + (HAIR * dx) / l]];
  }
  return { at, d: Math.sqrt(best) };
}

/** Distance to a building (sides as in `Ways`), without leaving the parcel. */
export function reach(w: Ways, building: Float64Array): (qx: number, qy: number, x: number, y: number) => number {
  const E = building.length / 4;
  const near = { x: 0, y: 0 };
  const nearest = (k: number, x: number, y: number): number => {
    const [ax, ay] = [building[4 * k], building[4 * k + 1]];
    const [dx, dy] = [building[4 * k + 2] - ax, building[4 * k + 3] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    near.x = ax + t * dx;
    near.y = ay + t * dy;
    return Math.hypot(x - near.x, y - near.y);
  };
  const straight = (qx: number, qy: number, x: number, y: number, limit: number): number => {
    let best = limit;
    for (let k = 0; k < E; k++) {
      const d0 = nearest(k, qx, qy);
      const [nx, ny] = [near.x, near.y];
      const d = qx === x && qy === y ? d0 : Math.hypot(x - nx, y - ny);
      if (d < best && sees(w, qx, qy, nx, ny)) best = d;
    }
    return best;
  };
  const direct = w.corners.map(([x, y]) => straight(x, y, x, y, Infinity));
  const from = w.corners.map((_, i) => w.corners.reduce((s, __, j) => Math.min(s, w.between[i][j] + direct[j]), Infinity));
  // Nearest first: the first one that is seen is most often the answer.
  const order = from.map((_, i) => i).sort((a, b) => from[a] - from[b]);
  /** `q`: where the way starts, on the parcel; `p`: the point it is measured to, the same or just across the limit. */
  return (qx, qy, x, y) => {
    let best = straight(qx, qy, x, y, Infinity);
    for (const i of order) {
      if (from[i] >= best) break;
      const c = w.corners[i];
      const d = from[i] + Math.hypot(x - c[0], y - c[1]);
      if (d < best && sees(w, qx, qy, c[0], c[1])) best = d;
    }
    return best;
  };
}
