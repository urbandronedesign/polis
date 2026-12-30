/** What a vertical cut through the site meets. Shared by the drawing, the live strip and the cut 3D view. */

import { grounded, standsAt, type Block } from './blocks';
import type { Pt } from './frame';
import type { Project } from './model';
import { profile } from './pitch';
import type { Solid } from './shade';
import { sliceRoof } from './lod2';
import { signedArea } from './frame';
import { cutThrough, shapeOf } from './shaped';
import { groundAt, HALF, type Ground } from './site3d';
import { met } from './terrain/faces';
import { finishedAt, type Finished } from './terrain/grade';

/** From A (left) to B (right). One looks to the left of the way from A to B: swapping them turns round. */
export interface Cut { a: Pt; b: Pt }
/** `za`, `zb`: height of a sloping top at each end; `of`: the building it belongs to. */
export interface Slice { from: number; to: number; z0: number; z1: number; za?: number; zb?: number; of?: Solid }

/** A volume of the project, cut. `ring`: all round what is cut; `line`: its top from left to right, none for a free shape; `floors`: from, to, altitude. */
export interface Own extends Slice { eaves: number; line: Pt[] | null; ring: Pt[]; /** Openings inside it: a courtyard whose walls lean. */ holes?: Pt[][]; floors: [number, number, number][]; levels: number; foot: boolean; level?: number }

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
  list.map((s) => {
    const [from, to] = [Math.max(s.from, t0), Math.min(s.to, t1)];
    if (s.za === undefined || s.zb === undefined) return { ...s, from, to };
    const z = (t: number) => s.za! + ((s.zb! - s.za!) * (t - s.from)) / (s.to - s.from || 1);
    const [za, zb] = [z(from), z(to)];
    return { ...s, from, to, za, zb, z1: Math.max(za, zb) };
  }).filter((s) => s.to - s.from > 0.02);

/** Stretches of one building that touch, as one outline: [distance, altitude] from left to right along the top. */
export function outlines(list: Slice[]): { from: number; to: number; z0: number; z1: number; top: Pt[] }[] {
  const out: { from: number; to: number; z0: number; z1: number; top: Pt[]; of?: Solid }[] = [];
  for (const s of [...list].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    const top: Pt[] = [[s.from, s.za ?? s.z1], [s.to, s.zb ?? s.z1]];
    if (last && s.of && last.of === s.of && s.from - last.to < 0.05) {
      last.to = s.to;
      last.z1 = Math.max(last.z1, s.z1);
      last.top.push(...top);
    } else out.push({ from: s.from, to: s.to, z0: s.z0, z1: s.z1, top, of: s.of });
  }
  return out;
}

/** Altitude of a line of ground at its point nearest to `t`. */
export function nearestOn(earth: Pt[], t: number): number {
  let [lo, hi] = [0, earth.length - 1];
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (earth[m][0] <= t) lo = m; else hi = m; }
  return earth[t - earth[lo][0] < earth[hi][0] - t ? lo : hi][1];
}

/**
 * `range`: the stretch wanted, in metres from A. Ground every metre, or flat at the project's floor when unknown.
 * `finished`: the ground is then the finished one, and `natural` what it was, at the same distances.
 */
export function sliceSite(cut: Cut, range: [number, number], solids: Solid[], project: Project, ground: Ground | null, finished: Finished | null = null) {
  const { u, at } = axes(cut);
  const steps = Math.max(1, Math.ceil((range[1] - range[0]) * (finished ? 4 : 1)));
  const ts = Array.from({ length: steps + 1 }, (_, i) => range[0] + ((range[1] - range[0]) * i) / steps);
  if (finished) {
    // Both sides of the limit, and of a wall between platforms: a retaining wall is upright.
    ts.push(...[...crossings(finished.plot.land, cut.a, u).flat(), ...met(finished, cut.a, u)].flatMap((t) => [t - 0.005, t + 0.005]).filter((t) => t > range[0] && t < range[1]));
    ts.sort((a, b) => a - b);
  }
  const on = grounded(project.blocks);
  const feet = standsAt(project.blocks);
  const line = (z: (p: Pt) => number) => ts.map((t): Pt => [t, z(at(t))]);
  const natural = line((p) => (ground ? groundAt(ground, p) : project.baseZ));
  const where = (b: Block) => ({ levels: b.levels, foot: on.has(b.id), level: feet.has(b.id) ? project.baseZ + feet.get(b.id)! : undefined });
  /** A free shape is cut as it is: a wall may lean, a roof fold. */
  const freeSlices = (b: Block): Own[] => {
    const s = shapeOf(b);
    if (!s) return [];
    const rings = cutThrough(s, [cut.a[0], cut.a[1], 0], [u[1], -u[0], 0], ([x, y, z]) => [(x - cut.a[0]) * u[0] + (y - cut.a[1]) * u[1], z + project.baseZ]);
    const within = (all: Pt[]) => [[range[0], 1], [range[1], -1]].reduce((r, [t, way]) => r.flatMap((p, i): Pt[] => {
        const q = r[(i + 1) % r.length];
        const [a, c] = [(p[0] - t) * way, (q[0] - t) * way];
        const mid: Pt[] = a > 0 !== c > 0 ? [[t, p[1] + (a / (a - c)) * (q[1] - p[1])]] : [];
        return a > 0 ? [p, ...mid] : mid;
      }), all);
    const [outer, open] = [rings.filter((r) => signedArea(r) > 0), rings.filter((r) => signedArea(r) < 0)];
    const inside = (p: Pt, r: Pt[]) => crossings([r], [0, p[1]], [1, 0]).some(([a, c]) => p[0] > a && p[0] < c);
    return outer.flatMap((whole): Own[] => {
      const ring = within(whole);
      const holes = open.filter((h) => inside(h[0], whole)).map(within).filter((h) => h.length > 2);
      const [ts, zs] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
      const [from, to, z0, z1] = [Math.min(...ts), Math.max(...ts), Math.min(...zs), Math.max(...zs)];
      if (ring.length < 3 || to - from < 0.02) return [];
      const floors = Array.from({ length: b.levels + 1 }, (_, i) => project.baseZ + b.from + i * b.floorH)
        .flatMap((z, i) => crossings([ring, ...holes], [0, z + (i === b.levels ? -0.01 : 0.01)], [1, 0]).map(([p, q]): [number, number, number] => [p, q, z]));
      return [{ from, to, z0, z1, eaves: Math.min(z1, project.baseZ + b.from + b.levels * b.floorH), floors, ring, ...(holes.length ? { holes } : {}), line: null, ...where(b) }];
    });
  };
  return {
    earth: finished ? line((p) => finishedAt(finished, p)) : natural,
    natural: finished ? natural : null,
    neighbours: clip(solids.filter((s) => s.top > s.base).flatMap((s): Slice[] => (s.roof
      ? sliceRoof(s.roof, cut).map((r) => ({ from: r.from, to: r.to, z0: s.base, z1: Math.max(r.za, r.zb), za: r.za, zb: r.zb, of: s }))
      : crossings(s.rings, cut.a, u).map(([from, to]) => ({ from, to, z0: s.base, z1: s.top, of: s })))), range),
    /** `foot`: it stands on the ground, on a platform when there are several. `level`: altitude of the platform that carries it, if any. */
    own: project.blocks.flatMap((b): Own[] => (b.shape ? freeSlices(b) : clip(crossings([b.outline, ...b.holes], cut.a, u)
      .map(([from, to]) => ({ from, to, z0: project.baseZ + b.from, z1: project.baseZ + b.from + b.levels * b.floorH })), range).map((s): Own => {
        // `eaves`: top of the walls; `line`: the roof, from left to right.
        const line = profile(b, cut.a, u, s.from, s.to).map(([t, h]): Pt => [t, s.z1 + h]);
        return { ...s, z1: Math.max(...line.map((p) => p[1])), eaves: s.z1, floors: Array.from({ length: b.levels + 1 }, (_, i): [number, number, number] => [s.from, s.to, s.z0 + ((s.z1 - s.z0) * i) / b.levels]), ring: [[s.from, s.z0], ...line, [s.to, s.z0]], line, ...where(b) };
      }))),
  };
}

/** Where the perpendicular from `p` meets the nearest of these lines, drawn on straight if it must be: a section aimed there crosses the street squarely. */
export function facing(p: Pt, lines: Pt[][], within = 60): Pt | undefined {
  let best: { d: number; at: Pt } | undefined;
  for (const l of lines) for (let i = 0; i + 1 < l.length; i++) {
    const [a, b] = [l[i], l[i + 1]];
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
    const len2 = ux * ux + uy * uy;
    // A stub at a corner says nothing of the street's direction.
    if (len2 < 4) continue;
    const t = ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / len2;
    const s = Math.min(1, Math.max(0, t));
    const d = Math.hypot(a[0] + ux * s - p[0], a[1] + uy * s - p[1]);
    if (d < (best?.d ?? within)) best = { d, at: [a[0] + ux * t, a[1] + uy * t] };
  }
  return best?.at;
}

/** Across the street through the middle of the parcel: the first section anyone wants. Read from left to right, as on the plan. */
export function firstCut(middle: Pt, street: Pt | undefined, half = 60): Cut {
  const s: Pt = street ? [middle[0] - street[0], middle[1] - street[1]] : [0, 1];
  const len = Math.hypot(s[0], s[1]);
  const way = s[0] < -0.01 * len ? -1 : 1;
  const u: Pt = len > 1 ? [(way * s[0]) / len, (way * s[1]) / len] : [0, 1];
  return { a: [middle[0] - u[0] * half, middle[1] - u[1] * half], b: [middle[0] + u[0] * half, middle[1] + u[1] * half] };
}

// --- moving the line --------------------------------------------------------------
// Used by the plan, by the handles of the 3D view and by the fields of the panel: one line, the same limits.

/** Shorter, the two ends cannot be told apart; longer, the line leaves the loaded square on both sides. */
export const CUT_LENGTH: [number, number] = [5, 2 * HALF * Math.SQRT2];
/** Null when the line would be too short, too long, or no longer on the site. */
export function allowedCut(cut: Cut): Cut | null {
  const l = Math.hypot(cut.b[0] - cut.a[0], cut.b[1] - cut.a[1]);
  if (!(l >= CUT_LENGTH[0] - 1e-6 && l <= CUT_LENGTH[1] + 1e-6)) return null;
  const on = onBoard(cut);
  return on && Math.min(on[1], l) - Math.max(on[0], 0) > 1 ? cut : null;
}
/** Forward (`d` > 0) is the way one looks. */
export function slideCut(cut: Cut, d: number): Cut {
  const { look } = axes(cut);
  const by = (p: Pt): Pt => [p[0] + look[0] * d, p[1] + look[1] * d];
  return { a: by(cut.a), b: by(cut.b) };
}
/** From A to A', clockwise from north, 0 to 360. */
export function bearing(cut: Cut): number {
  const { u } = axes(cut);
  return ((Math.atan2(u[0], u[1]) * 180) / Math.PI + 360) % 360;
}
/** The same middle, another length or bearing. */
export function setCutBy(cut: Cut, { length = axes(cut).length, to = bearing(cut) }: { length?: number; to?: number }): Cut {
  const m: Pt = [(cut.a[0] + cut.b[0]) / 2, (cut.a[1] + cut.b[1]) / 2];
  const [dx, dy] = [Math.sin((to * Math.PI) / 180) * (length / 2), Math.cos((to * Math.PI) / 180) * (length / 2)];
  return { a: [m[0] - dx, m[1] - dy], b: [m[0] + dx, m[1] + dy] };
}
/** The bearing of a side of the parcel, or square to one, when `to` is within `within` degrees of it. */
export function nearBearing(to: number, rings: Pt[][], within = 2.5): { to: number; how: 'parallèle' | 'perpendiculaire' } | null {
  let best: { off: number; how: 'parallèle' | 'perpendiculaire' } | null = null;
  for (const r of rings) r.forEach((a, i) => {
    const b = r[(i + 1) % r.length];
    // A stub at a corner is not a direction anyone reads.
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 2) return;
    const side = bearing({ a, b });
    for (const [turn, how] of [[0, 'parallèle'], [90, 'perpendiculaire']] as const) {
      const off = ((((side + turn - to) % 180) + 270) % 180) - 90;
      if (Math.abs(off) <= within && Math.abs(off) < Math.abs(best?.off ?? Infinity) - 1e-6) best = { off, how };
    }
  });
  const found = best as { off: number; how: 'parallèle' | 'perpendiculaire' } | null;
  return found && { to: (to + found.off + 360) % 360, how: found.how };
}
/** One end pulled to `p`, the other stays. Along a side of the parcel or square to it when near, unless `free`. */
export function pullEnd(cut: Cut, end: 'a' | 'b', p: Pt, rings: Pt[][], free = false): { cut: Cut; how: string } {
  const fixed = end === 'a' ? cut.b : cut.a;
  const next: Cut = end === 'a' ? { a: p, b: fixed } : { a: fixed, b: p };
  const near = free ? null : nearBearing(bearing(next), rings);
  if (!near) return { cut: next, how: '' };
  const { length } = axes(next);
  const [dx, dy] = [Math.sin((near.to * Math.PI) / 180) * length, Math.cos((near.to * Math.PI) / 180) * length];
  return { cut: end === 'a' ? { a: [fixed[0] - dx, fixed[1] - dy], b: fixed } : { a: fixed, b: [fixed[0] + dx, fixed[1] + dy] }, how: near.how };
}
