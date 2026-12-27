/** Buildings taken together: those that touch, or those standing on one parcel. */

import type { Pt } from './frame';
import { inside, overlapArea, pathsArea } from './shape';
import type { Neighbour } from './site3d';

/** Party walls are drawn up to about a metre apart; the narrowest passages are wider. */
const TOUCH = 1;

function toSegment(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}
const box = (r: Pt[]) => {
  const [xs, ys] = [r.map((p) => p[0]), r.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const near = (r: Pt[], s: Pt[]) => r.some((p) => s.some((a, i) => toSegment(p, a, s[(i + 1) % s.length]) < TOUCH));

/** The building and all those joined to it, one touching the next: in a dense town, most of a city block. */
export function joined(all: Neighbour[], start: number): number[] {
  const boxes = all.map((n) => box(n.ring));
  const found = new Set([start]);
  const queue = [start];
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
    const [a, r] = [boxes[i], all[i].ring];
    all.forEach((n, k) => {
      const b = boxes[k];
      if (found.has(k) || b[0] > a[2] + TOUCH || b[2] < a[0] - TOUCH || b[1] > a[3] + TOUCH || b[3] < a[1] - TOUCH) return;
      if (!near(r, n.ring) && !near(n.ring, r)) return;
      found.add(k);
      queue.push(k);
    });
  }
  return [...found];
}

export const standingOn = (all: Neighbour[], parcel: Pt[][]): number[] =>
  all.flatMap((n, i) => (overlapArea([n.ring], parcel) > 0.5 * pathsArea([n.ring]) ? [i] : []));

export const buildingAt = (all: Neighbour[], p: Pt): number => all.findIndex((n) => inside(p, n.ring) && !n.holes.some((h) => inside(p, h)));
