/** What a vertical cut through the site meets. Shared by the drawing, the live strip and the cut 3D view. */

import type { Pt } from './frame';
import type { Project } from './model';
import type { Solid } from './shade';
import { groundAt, HALF, type Ground } from './site3d';

/** From A (left) to B (right). One looks to the left of the way from A to B: swapping them turns round. */
export interface Cut { a: Pt; b: Pt }
export interface Slice { from: number; to: number; z0: number; z1: number }

export function axes({ a, b }: Cut): { u: Pt; look: Pt; length: number; at: (t: number) => Pt } {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const u: Pt = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return { u, look: [-u[1], u[0]], length, at: (t) => [a[0] + u[0] * t, a[1] + u[1] * t] };
}

/** Where a line leaves and enters rings, as distances along it. */
export function crossings(rs: Pt[][], o: Pt, u: Pt): [number, number][] {
  const side = (p: Pt) => (p[0] - o[0]) * -u[1] + (p[1] - o[1]) * u[0];
  const along = (p: Pt) => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1];
  const ts = rs.flatMap((r) => r.flatMap((a, i) => {
    const b = r[(i + 1) % r.length];
    const [sa, sb] = [side(a), side(b)];
    return sa > 0 === sb > 0 ? [] : [along(a) + (sa / (sa - sb)) * (along(b) - along(a))];
  })).sort((a, b) => a - b);
  return Array.from({ length: Math.floor(ts.length / 2) }, (_, i): [number, number] => [ts[2 * i], ts[2 * i + 1]]);
}

/** Part of the line that lies on the loaded square, as distances from A; null when it misses it. */
export function onBoard(cut: Cut): [number, number] | null {
  const { u } = axes(cut);
  let [t0, t1] = [-Infinity, Infinity];
  for (const i of [0, 1] as const) {
    if (Math.abs(u[i]) < 1e-9) {
      if (Math.abs(cut.a[i]) > HALF) return null;
      continue;
    }
    const [p, q] = [(-HALF - cut.a[i]) / u[i], (HALF - cut.a[i]) / u[i]];
    t0 = Math.max(t0, Math.min(p, q));
    t1 = Math.min(t1, Math.max(p, q));
  }
  return t1 - t0 > 0.1 ? [t0, t1] : null;
}

const clip = (list: Slice[], [t0, t1]: [number, number]): Slice[] =>
  list.map((s) => ({ ...s, from: Math.max(s.from, t0), to: Math.min(s.to, t1) })).filter((s) => s.to - s.from > 0.02);

/** `range`: the stretch wanted, in metres from A. Ground every metre, or flat at the project's floor when unknown. */
export function sliceSite(cut: Cut, range: [number, number], solids: Solid[], project: Project, ground: Ground | null) {
  const { u, at } = axes(cut);
  const steps = Math.max(1, Math.ceil(range[1] - range[0]));
  const earth = Array.from({ length: steps + 1 }, (_, i): Pt => {
    const t = range[0] + ((range[1] - range[0]) * i) / steps;
    return [t, ground ? groundAt(ground, at(t)) : project.baseZ];
  });
  return {
    earth,
    neighbours: clip(solids.filter((s) => s.top > s.base).flatMap((s) => crossings(s.rings, cut.a, u).map(([from, to]) => ({ from, to, z0: s.base, z1: s.top }))), range),
    own: project.blocks.flatMap((b) => clip(crossings([b.outline, ...b.holes], cut.a, u)
      .map(([from, to]) => ({ from, to, z0: project.baseZ + b.from, z1: project.baseZ + b.from + b.levels * b.floorH })), range).map((s) => ({ ...s, levels: b.levels }))),
  };
}

/** Across the street through the middle of the parcel: the first section anyone wants. Read from left to right, as on the plan. */
export function firstCut(middle: Pt, street: Pt | undefined, half = 60): Cut {
  const s: Pt = street ? [middle[0] - street[0], middle[1] - street[1]] : [0, 1];
  const len = Math.hypot(s[0], s[1]);
  const way = s[0] < -0.01 * len ? -1 : 1;
  const u: Pt = len > 1 ? [(way * s[0]) / len, (way * s[1]) / len] : [0, 1];
  return { a: [middle[0] - u[0] * half, middle[1] - u[1] * half], b: [middle[0] + u[0] * half, middle[1] + u[1] * half] };
}
