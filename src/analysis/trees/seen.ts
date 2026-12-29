/**
 * Which trees are seen from the façades of a floor. Five points of each crown are looked at: its middle, high, low and both
 * sides. Shapes and rays are those of « Ce qu'on voit d'ici » (views/), so that both analyses agree. Pure.
 */

import type { Pt } from '../../volume/frame';
import type { Breath } from '../../simulation/engine';
import { crownsBefore, groundAhead, leaves, nearest } from '../views/cast';
import type { V3, ViewEngine } from '../views/engine';

export interface Eye { at: V3; /** The way the façade looks. */ n: [number, number]; /** On a wall of the project, which may have moved since. */ own: boolean }
export interface Station { name: string; eyes: Eye[] }
/** A crown as the rays know it (simulation/bvh.ts): an egg around `c`. */
export interface Target { at: Pt; c: V3; /** The same beside the project, when the earth is moved under it. */ later?: V3; r: number; half: number; /** Stands where the project is drawn: gone with it. */ gone: boolean }
export interface FloorSeen {
  name: string;
  /** Points of the façade that have a view. 0: a blind wall. */
  open: number;
  /** Metres from the nearest point that sees each tree; NaN when none does. */
  from: Float32Array;
  /** Metres from the nearest point of the façade, seen or not; Infinity when farther than FAR. */
  near: Float32Array;
  /** Which point sees it, -1 when none does. */
  eye: Int16Array;
  /** Where those points are. */
  eyes: V3[];
}

/** Farther trees are not looked for (m). */
export const FAR = 100;
/** Points of a crown to be seen, of five. */
export const ENOUGH = 2;
/** Under this share of the sight left by other crowns, nothing is recognised: same limit as views/engine.ts. */
const CLEAR = 0.4;
const PART = 0.6;

/** Metres to the outside of the crown; 0 from inside it. */
function entry(t: Target, [x, y, z]: V3, dx: number, dy: number, dz: number): number {
  const [ax, ay, az] = [(x - t.c[0]) / t.r, (y - t.c[1]) / t.r, (z - t.c[2]) / t.half];
  const [u, v, w] = [dx / t.r, dy / t.r, dz / t.half];
  const a = u * u + v * v + w * w;
  const b = ax * u + ay * v + az * w;
  const d = b * b - a * (ax * ax + ay * ay + az * az - 1);
  return d <= 0 ? Infinity : Math.max(0, (-b - Math.sqrt(d)) / a);
}

export function seesTree(engine: ViewEngine, e: Eye, t: Target, leaf: boolean, project: boolean): boolean {
  const w = engine.world;
  const [x, y, z] = e.at;
  const [hx, hy] = [t.c[0] - x, t.c[1] - y];
  const l = Math.hypot(hx, hy) || 1;
  const [sx, sy] = [(-hy / l) * t.r * PART, (hx / l) * t.r * PART];
  const up = t.half * PART;
  let good = 0;
  const points: V3[] = [t.c, [t.c[0], t.c[1], t.c[2] + up], [t.c[0], t.c[1], t.c[2] - up], [t.c[0] + sx, t.c[1] + sy, t.c[2]], [t.c[0] - sx, t.c[1] - sy, t.c[2]]];
  for (let i = 0; i < points.length && good < ENOUGH && good + points.length - i >= ENOUGH; i++) {
    let [dx, dy, dz] = [points[i][0] - x, points[i][1] - y, points[i][2] - z];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.3) { good++; continue; }
    dx /= d; dy /= d; dz /= d;
    if (e.n[0] * dx + e.n[1] * dy <= 0) continue;
    // Up to the outside of this crown: it does not hide itself.
    const far = Math.min(d, entry(t, e.at, dx, dy, dz)) - 0.05;
    if (far <= 0) { good++; continue; }
    if (nearest(w.around, x, y, z, dx, dy, dz, far) < far) continue;
    if ((!project || w.site.stands) && nearest(w.existing, x, y, z, dx, dy, dz, far) < far) continue;
    if (project && nearest(w.own, x, y, z, dx, dy, dz, far) < far) continue;
    leaves.at = Infinity;
    leaves.pass = 1;
    crownsBefore(w.crowns, x, y, z, dx, dy, dz, far, leaf);
    crownsBefore(project ? w.ownTrees : w.oldTrees, x, y, z, dx, dy, dz, far, leaf);
    if (leaves.pass < CLEAR || groundAhead(w, x, y, z, dx, dy, dz, far, project) < far - 0.01) continue;
    good++;
  }
  return good >= ENOUGH;
}

export const beside = (t: Target, project: boolean): Target => (project && t.later ? { ...t, c: t.later } : t);

export async function seenFrom(engine: ViewEngine, s: Station, targets: Target[], leaf: boolean, project: boolean, breathe: Breath): Promise<FloorSeen> {
  const eyes = s.eyes.filter((e) => !engine.refuse({ id: 0, eye: e.at, n: e.own ? e.n : null, leaf, project }));
  const [from, near, eye] = [new Float32Array(targets.length).fill(NaN), new Float32Array(targets.length).fill(Infinity), new Int16Array(targets.length).fill(-1)];
  for (let i = 0; i < targets.length; i++) {
    const t = beside(targets[i], project);
    if (project && t.gone) continue;
    // Nearest first: the first that sees it gives the distance.
    const list = eyes.map((e, k) => ({ e, k, d: Math.hypot(t.at[0] - e.at[0], t.at[1] - e.at[1]) })).filter((q) => q.d <= FAR).sort((a, b) => a.d - b.d);
    if (!list.length) continue;
    near[i] = list[0].d;
    for (const q of list) {
      if (seesTree(engine, q.e, t, leaf, project)) { from[i] = q.d; eye[i] = q.k; break; }
      await breathe();
    }
    if ((i & 7) === 7) await breathe();
  }
  return { name: s.name, open: eyes.length, from, near, eye, eyes: eyes.map((e) => e.at) };
}
