/**
 * Walls between platforms, drawn upright. The grid's cells are half a metre wide: read as they are, a wall would be a slope as long.
 * A cell crossed by a wall is cut along it: each side keeps its own height up to the wall, and a face joins the two. Pure.
 */

import type { Pt } from '../frame';

/** Where a wall crosses a side of a cell. Sides go round it: south, east, north, west. `z`: just before and just after, that way round. */
export interface End { p: Pt; side: number; z: [number, number] }
/** A cell cut by one wall or several, that all go to `mid`. One end only: the wall fades out in this cell. */
export interface Split { mid: Pt; ends: End[] }
/** `like`: the corner of the grid whose light it takes, the one on its side of the wall. */
export interface Node { p: Pt; z: number; like: number }
export type Triangle = [Node, Node, Node];
/** From `a` to `b`, seen from above: its height on both sides, at each end. */
export interface Face { a: Pt; b: Pt; za: [number, number]; zb: [number, number] }

interface Grid { x0: number; y1: number; step: number; nx: number; ny: number }
/** What is read of a finished ground. */
export interface Cutting { plot: Grid; f: Float32Array; splits: Map<number, Split> }

/** Corners of a cell in the order of its sides: each side starts at the corner of the same place. */
export const cornersOf = (cell: number, nx: number): number[] => {
  const i = cell + Math.floor(cell / nx);
  return [i + nx + 1, i + nx + 2, i + 1, i];
};

interface Opened { triangles: Triangle[]; faces: Face[] }
const opened = new WeakMap<Split, Opened>();
/** The two sides of a cut cell, counter-clockwise from above, and what stands between them. */
export function open(g: Cutting, cell: number): Opened {
  const s = g.splits.get(cell)!;
  const had = opened.get(s);
  if (had) return had;
  const { x0, y1, step, nx } = g.plot;
  const corners = cornersOf(cell, nx).map((i): Node => ({ p: [x0 + (i % (nx + 1)) * step, y1 - Math.floor(i / (nx + 1)) * step], z: g.f[i], like: i }));
  const n = s.ends.length;
  const triangles: Triangle[] = [];
  /** Height at the middle on the side that begins at each end. */
  const middle = s.ends.map((from, k) => {
    const to = s.ends[(k + 1) % n];
    // Corners met on the way; all four when there is one end only.
    const met: Node[] = [];
    for (let side = from.side; ;) { side = (side + 1) % 4; met.push(corners[side]); if (side === to.side) break; }
    const round: Node[] = [{ p: from.p, z: from.z[1], like: met[0].like }, ...met, { p: to.p, z: to.z[0], like: met[met.length - 1].like }];
    const mid: Node = { p: s.mid, z: (from.z[1] + to.z[0]) / 2, like: met[0].like };
    for (let i = 0; i + 1 < round.length; i++) triangles.push([mid, round[i], round[i + 1]]);
    return mid.z;
  });
  const faces = s.ends.map((e, k): Face => ({ a: e.p, b: s.mid, za: e.z, zb: [middle[(k + n - 1) % n], middle[k]] }));
  const got = { triangles, faces };
  opened.set(s, got);
  return got;
}

const area = (a: Pt, b: Pt, c: Pt): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
/** Shares of the three nodes at a point; null for a triangle without an area. */
function shares([a, b, c]: Triangle, p: Pt): [number, number, number] | null {
  const all = area(a.p, b.p, c.p);
  return all < 1e-9 ? null : [area(b.p, c.p, p) / all, area(c.p, a.p, p) / all, area(a.p, b.p, p) / all];
}
export function heightIn(t: Triangle, p: Pt): number {
  const s = shares(t, p);
  return s ? s[0] * t[0].z + s[1] * t[1].z + s[2] * t[2].z : t[0].z;
}

const cellAt = ({ x0, y1, step, nx, ny }: Grid, [x, y]: Pt): number => {
  const [c, r] = [Math.floor((x - x0) / step), Math.floor((y1 - y) / step)];
  return c < 0 || r < 0 || c >= nx || r >= ny ? -1 : r * nx + c;
};
/** Altitude in a cut cell; null in any other. */
export function heightAt(g: Cutting, p: Pt): number | null {
  const cell = g.splits.size ? cellAt(g.plot, p) : -1;
  if (!g.splits.has(cell)) return null;
  let [best, z] = [-Infinity, 0];
  for (const t of open(g, cell).triangles) {
    const s = shares(t, p);
    if (s && Math.min(...s) > best) [best, z] = [Math.min(...s), heightIn(t, p)];
  }
  return z;
}

/** A stretch within one cell, broken where the ground changes side; null when no cut cell holds it: the plain grid is then right. */
export function along(g: Cutting, a: Pt, b: Pt): { a: Pt; b: Pt; za: number; zb: number }[] | null {
  if (!g.splits.size) return null;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(dx, dy) || 1;
  // On a line of the grid, the cell can be on either side.
  const cell = [0, 1e-4, -1e-4].map((e) => cellAt(g.plot, [(a[0] + b[0]) / 2 - (dy / l) * e, (a[1] + b[1]) / 2 + (dx / l) * e])).find((c) => g.splits.has(c));
  if (cell === undefined) return null;
  const at = (t: number): Pt => [a[0] + t * dx, a[1] + t * dy];
  // Brought into that cell, by a tenth of a millimetre at most.
  const { x0, y1, step, nx } = g.plot;
  const [x, y] = [x0 + (cell % nx) * step, y1 - Math.floor(cell / nx) * step];
  const [ia, ib] = [a, b].map((p): Pt => [Math.min(Math.max(p[0], x), x + step), Math.min(Math.max(p[1], y - step), y)]);
  const got = open(g, cell).triangles.flatMap((t) => {
    const [s, e] = [shares(t, ia), shares(t, ib)];
    if (!s || !e) return [];
    let [from, to] = [0, 1];
    for (let k = 0; k < 3; k++) {
      const [p, q] = [s[k] + 1e-6, e[k] + 1e-6];
      if (p < 0 && q < 0) return [];
      if (p < 0) from = Math.max(from, p / (p - q));
      if (q < 0) to = Math.min(to, p / (p - q));
    }
    const [p, q] = [at(from), at(to)];
    return to - from < 1e-5 ? [] : [{ from, to, a: p, b: q, za: heightIn(t, p), zb: heightIn(t, q) }];
  }).sort((p, q) => p.from - q.from || q.to - p.to);
  // Along the side shared by two triangles, it is found in both: only what goes farther counts.
  let far = 0;
  const kept = got.filter((q) => { const more = q.to > far + 1e-5; far = Math.max(far, q.to); return more; });
  // Beside the cut cell, not in it: the limit is a hair away from a line of the grid.
  return kept.length ? kept : null;
}

/** Where a line from `o` along `u` meets a wall: distances from `o`. */
export function met(g: Cutting, o: Pt, u: Pt): number[] {
  const out: number[] = [];
  const side = (p: Pt) => (p[0] - o[0]) * -u[1] + (p[1] - o[1]) * u[0];
  const far = (p: Pt) => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1];
  for (const s of g.splits.values()) {
    const m = side(s.mid);
    if (Math.abs(m) > g.plot.step * 1.5) continue;
    for (const { p } of s.ends) {
      const e = side(p);
      if (m > 0 !== e > 0) out.push(far(s.mid) + (m / (m - e)) * (far(p) - far(s.mid)));
    }
  }
  return out;
}
