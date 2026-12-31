/** Where the pedestrian of « Études » stands and looks: one place for the whole site, so that every proposal is judged from there. Pure. */

import { summitOf, type Block } from '../volume/blocks';
import type { Pt } from '../volume/frame';
import { inside } from '../volume/shape';

export interface Eye { at: Pt; to: Pt }
/** Eyes above the ground, m. */
export const EYE = 1.6;
/** Nearer than this, there is no direction. */
const LEAST = 2;

const point = (v: unknown): v is Pt => Array.isArray(v) && v.length === 2 && v.every((c) => typeof c === 'number' && Math.abs(c) < 200);
export const eyePart = {
  name: 'pieton', label: 'le point de vue du piéton', version: 1, maxText: 200, slot: (id: string): string => `polis.etudes-pieton.${id}`,
  read(v: unknown): Eye | null {
    const { at, to } = (v ?? {}) as { at?: unknown; to?: unknown };
    return point(at) && point(to) && Math.hypot(at[0] - to[0], at[1] - to[1]) >= LEAST ? { at: [at[0], at[1]], to: [to[0], to[1]] } : null;
  },
};

export const under = (p: Pt, rings: Pt[][]): boolean => rings.some((r) => inside(p, r));

const boxes = new WeakMap<Pt[], [number, number, number, number]>();
function boxOf(r: Pt[]): [number, number, number, number] {
  let b = boxes.get(r);
  if (!b) {
    const [xs, ys] = [r.map((p) => p[0]), r.map((p) => p[1])];
    boxes.set(r, b = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]);
  }
  return b;
}
/** Nothing stands between them, but for the `last` metres: what is built on the parcel itself. */
function clear(a: Pt, b: Pt, all: Pt[][], last: number): boolean {
  const [x0, x1, y0, y1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  // Only those the line can meet.
  const walls = all.filter((r) => { const [l, w, s, n] = boxOf(r); return w > x0 && l < x1 && n > y0 && s < y1; });
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let t = 1; t < d - last; t++) if (under([a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d], walls)) return false;
  return true;
}
/** Middle of the side of the parcel that gives on a street: that is what a passer-by sees between two neighbours. */
function frontOf(land: Pt[][], streets: Pt[][]): { at: Pt; ends: [Pt, Pt] } | null {
  const roads = streets.flatMap((l) => l.slice(1).map((b, i): [Pt, Pt] => [l[i], b]));
  if (!roads.length) return null;
  const sides = land.flatMap((r) => r.map((a, i): { at: Pt; ends: [Pt, Pt]; cost: number } => {
    const b = r[(i + 1) % r.length];
    const at: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    // Long sides first: a cut corner is nearer to the crossing than the façade is to its street.
    return { at, ends: [a, b], cost: Math.min(...roads.map(([p, q]) => off(at, p, q))) - Math.min(30, Math.hypot(b[0] - a[0], b[1] - a[1])) / 5 };
  }));
  return sides.length ? sides.reduce((m, x) => (x.cost < m.cost ? x : m)) : null;
}

/** From the edge of the parcel: near enough to be in the street, far enough to see a building of some floors. */
const BEST = 28;
/** A pedestrian's place among the streets around: `walls`, what one cannot stand in; `land`, the parcel; `trunks`, trees that would hide it. */
export function firstEye(middle: Pt, streets: Pt[][], walls: Pt[][], land: Pt[][] = [], trunks: Pt[] = []): Eye {
  const far = (p: Pt) => Math.hypot(p[0] - middle[0], p[1] - middle[1]);
  const gap = (p: Pt) => (land.length ? Math.min(...land.flatMap((r) => r.map((a, i) => off(p, a, r[(i + 1) % r.length])))) : far(p) - 16);
  let best: (Eye & { cost: number }) | null = null;
  const weigh = (p: Pt, to: Pt, last: number, more: number, front = false) => {
    const g = gap(p);
    if (g < 6 || g > 80 || under(p, land) || far(p) < LEAST) return;
    const hidden = trunks.some((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) < 15 && off(t, p, to) < 2);
    let cost = Math.abs(g - BEST) + more + (hidden ? 15 : 0);
    // The longest to work out comes last, and only for a place that may win.
    if (best && cost >= best.cost) return;
    if (front) cost += poor(p);
    if ((!best || cost < best.cost) && !under(p, walls) && clear(p, to, walls, last)) best = { at: p, to, cost };
  };
  const front = frontOf(land, streets);
  /** How wide the front looks from there, in degrees, and what a neighbour hides of it: seen along the wall, or behind another, it says little. */
  const poor = (p: Pt): number => {
    if (!front) return 0;
    const [a, b] = front.ends.map((e) => Math.atan2(e[1] - p[1], e[0] - p[0]));
    const wide = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * (180 / Math.PI);
    const seen = [0.1, 0.9].filter((t) => clear(p, [front.ends[0][0] + (front.ends[1][0] - front.ends[0][0]) * t, front.ends[0][1] + (front.ends[1][1] - front.ends[0][1]) * t], walls, 1.5)).length;
    return (40 - Math.min(40, wide)) / 2 + (2 - seen) * 8;
  };
  for (const line of streets) for (const [i, b] of line.slice(1).entries()) {
    const a = line[i], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    // From the point before the parcel, along the street.
    const foot = ((middle[0] - a[0]) * (b[0] - a[0]) + (middle[1] - a[1]) * (b[1] - a[1])) / len;
    for (let k = Math.ceil(-foot / 4); k <= (len - foot) / 4; k++) {
      const t = (foot + k * 4) / len;
      const p: Pt = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      weigh(p, middle, 12, 0, true);
      if (front) weigh(p, front.at, 1.5, 5, true);
    }
  }
  // Off the streets only when none of them sees it: from the south first.
  for (let r = 25; r < 120; r += 5) for (const [n, a] of [-90, -60, -120, 0, 180, 90].entries()) {
    weigh([middle[0] + r * Math.cos((a * Math.PI) / 180), middle[1] + r * Math.sin((a * Math.PI) / 180)], middle, 12, 70 + n);
  }
  const got = best as Eye | null;
  return got ? { at: got.at, to: got.to } : { at: open(middle, walls, land), to: middle };
}
/** Nothing sees the parcel from afar (a closed courtyard): at least not inside a wall. */
function open(middle: Pt, walls: Pt[][], land: Pt[][]): Pt {
  for (let r = 25; r < 120; r += 5) for (const a of [-90, -60, -120, 0, 180, 90]) {
    const p: Pt = [middle[0] + r * Math.cos((a * Math.PI) / 180), middle[1] + r * Math.sin((a * Math.PI) / 180)];
    if (!under(p, walls) && !under(p, land)) return p;
  }
  return [middle[0], middle[1] - 30];
}
function off(p: Pt, a: Pt, b: Pt): number {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1)));
  return Math.hypot(a[0] + x * t - p[0], a[1] + y * t - p[1]);
}

/** A press alone looks at `middle`; a press that is drawn along looks where it goes. */
export const eyeFrom = (at: Pt, to: Pt, middle: Pt): Eye => ({ at, to: Math.hypot(to[0] - at[0], to[1] - at[1]) >= LEAST * 2 ? to : Math.hypot(middle[0] - at[0], middle[1] - at[1]) >= LEAST ? middle : [at[0], at[1] + 10] });

/** Height of the horizon in the picture, from its top: low, without tilting the head. */
export const HORIZON = 0.74;
/** Half of what they see from left to right (its tangent): 65° in all, up to 84° when a proposal is tall. */
const [USUAL, WIDEST] = [Math.tan((32.5 * Math.PI) / 180), 0.9];
/** Above the horizon, for the same tangent, in a picture of 4 by 3. */
const UP = HORIZON * 2 * 0.75;
/** One width of view for all of them, so that the tallest fits; `over`: those whose top is out of the picture all the same. `up`: altitude of the eyes. */
export function lookOf(e: Eye, up: number, all: { id: number; blocks: Block[]; z: number }[]): { half: number; over: number[] } {
  const d = Math.hypot(e.to[0] - e.at[0], e.to[1] - e.at[1]) || 1;
  const [x, y] = [(e.to[0] - e.at[0]) / d, (e.to[1] - e.at[1]) / d];
  const steep = all.map((p) => Math.max(0, ...p.blocks.flatMap((b) => b.outline.map((q) => {
    const [dx, dy] = [q[0] - e.at[0], q[1] - e.at[1]];
    const deep = dx * x + dy * y;
    return deep < 1 || Math.abs(dx * y - dy * x) > deep * WIDEST ? 0 : (p.z + summitOf(b) - up) / deep;
  }))));
  const t = Math.min(WIDEST, Math.max(USUAL, (Math.max(0, ...steep) * 1.05) / UP));
  return { half: Math.round(Math.atan(t) * 1000) / 1000, over: all.filter((_, i) => steep[i] > t * UP).map((p) => p.id) };
}
