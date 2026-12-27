/** Shapes for the main map: areas that never overlap (a veil over a veil would give a colour that is in no legend), and GeoJSON. Pure. */

import { areaPathsD as areaD, booleanOpDWithPolyTree, ClipType, differenceD, FillRule, intersectD, PolyTreeD, unionD, type PathsD, type PolyPathD } from 'clipper2-ts';
import { joinLines, type Box, type Poly } from '../context/geo';
import type { Frame, Pt } from '../volume/frame';
import type { Fill } from './model';

const toPaths = (rings: Pt[][]): PathsD => rings.map((r) => r.map(([x, y]) => ({ x, y })));
const rings = (p: Poly): Pt[][] => [p.ring, ...p.holes];
const boxPath = (b: Box): PathsD => toPaths([[[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]]);

/** Some "holes" of a contour stand outside its first ring: each shape is even-odd by itself, then all are joined. */
export function merged(polys: Poly[], box?: Box): PathsD {
  const each = polys.flatMap((p) => unionD(toPaths(rings(p)), FillRule.EvenOdd));
  const all = unionD(each, FillRule.NonZero);
  return box ? intersectD(all, boxPath(box), FillRule.NonZero) : all;
}

/** Ground covered inside a box, from 0 to 1. */
export const shareOf = (polys: Poly[], box: Box): number =>
  Math.abs(areaD(merged(polys, box))) / ((box.x1 - box.x0) * (box.y1 - box.y0));

/** Outer rings with their own holes. */
export function toPolys(paths: PathsD): Poly[] {
  const tree = new PolyTreeD();
  booleanOpDWithPolyTree(ClipType.Union, paths, null, tree, FillRule.NonZero);
  const pts = (n: PolyPathD): Pt[] => (n.poly ?? []).map((q): Pt => [q.x, q.y]);
  const out: Poly[] = [];
  const walk = (outer: PolyPathD) => {
    const holes: Pt[][] = [];
    for (let i = 0; i < outer.count; i++) {
      const hole = outer.child(i);
      holes.push(pts(hole));
      for (let j = 0; j < hole.count; j++) walk(hole.child(j));
    }
    out.push({ ring: pts(outer), holes });
  };
  for (let i = 0; i < tree.count; i++) walk(tree.child(i));
  return out.filter((p) => p.ring.length >= 3);
}

/** Later fills hide earlier ones, as on paper. Hatching alone (no colour) hides nothing. */
export function flattened(fills: Fill[], box: Box): Fill[] {
  let over: PathsD = [];
  const out: Fill[] = [];
  for (const f of [...fills].reverse()) {
    const own = merged(f.polys, box);
    const left = f.color && over.length ? differenceD(own, over, FillRule.NonZero) : own;
    if (f.color) over = over.length ? unionD([...over, ...own], FillRule.NonZero) : own;
    const polys = toPolys(left);
    if (polys.length) out.unshift({ ...f, polys });
  }
  return out;
}

export interface Shape { type: 'Feature'; geometry: { type: 'Point' | 'Polygon' | 'MultiPolygon' | 'MultiLineString'; coordinates: unknown }; properties: Record<string, unknown> }

const closed = (r: Pt[], f: Frame) => [...r, r[0]].map((p) => f.toLonLat(p));
export const areaShape = (polys: Poly[], f: Frame, properties: Shape['properties'] = {}): Shape =>
  ({ type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: polys.map((p) => rings(p).map((r) => closed(r, f))) }, properties });
export const lineShape = (lines: Pt[][], f: Frame, properties: Shape['properties'] = {}): Shape =>
  ({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: lines.map((l) => l.map((p) => f.toLonLat(p))) }, properties });
export const pointShape = (at: Pt, f: Frame, properties: Shape['properties'] = {}): Shape =>
  ({ type: 'Feature', geometry: { type: 'Point', coordinates: f.toLonLat(at) }, properties });
export const collection = (features: Shape[]) => ({ type: 'FeatureCollection' as const, features });

/** Lines with every stretch kept once, joined end to end: neighbouring shapes share their limits. `tol` in metres. */
export function onceEach(lines: Pt[][], tol = 0.15): Pt[][] {
  const cell = 5;
  const corners = new Map<string, Pt[]>();
  const at = (x: number, y: number) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  for (const p of lines.flat()) { const k = at(...p); const all = corners.get(k); if (all) all.push(p); else corners.set(k, [p]); }
  const kept: Pt[][] = [];
  const middles = new Map<string, { m: Pt; len: number }[]>();
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    // Cut where the neighbour has a corner, so that both sides give the same pieces.
    const cuts = [0, len];
    const seen = new Set<string>();
    for (let s = -cell; s <= len + cell; s += cell / 2) for (const dx of [-cell, 0, cell]) for (const dy of [-cell, 0, cell]) {
      const k = at(a[0] + ((b[0] - a[0]) * s) / len + dx, a[1] + ((b[1] - a[1]) * s) / len + dy);
      if (seen.has(k)) continue;
      seen.add(k);
      for (const p of corners.get(k) ?? []) {
        const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / len;
        const off = Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / len;
        if (t > tol && t < len - tol && off < tol) cuts.push(t);
      }
    }
    cuts.sort((x, y) => x - y);
    let run: Pt[] = [];
    for (let j = 1; j < cuts.length; j++) {
      const [s, e] = [cuts[j - 1], cuts[j]];
      if (e - s < 1e-6) continue;
      const on = (t: number): Pt => [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len];
      const m = on((s + e) / 2);
      const near = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => middles.get(at(m[0] + x * cell, m[1] + y * cell)) ?? []));
      if (near.some((o) => Math.hypot(o.m[0] - m[0], o.m[1] - m[1]) < 2 * tol && Math.abs(o.len - (e - s)) < 4 * tol)) { if (run.length) { kept.push(run); run = []; } continue; }
      const k = at(...m);
      middles.set(k, [...(middles.get(k) ?? []), { m, len: e - s }]);
      if (!run.length) run.push(on(s));
      run.push(on(e));
    }
    if (run.length) kept.push(run);
  }
  return joinLines(kept, 0.01);
}

/** Outline of shapes inside a box, without the edges the box itself makes: a limit drawn there would be false. */
export function outline(polys: Poly[], box: Box): Pt[][] {
  const { x0, y0, x1, y1 } = box;
  const within = ([x, y]: Pt) => x > x0 + 0.05 && x < x1 - 0.05 && y > y0 + 0.05 && y < y1 - 0.05;
  const out: Pt[][] = [];
  for (const p of toPolys(merged(polys, box))) {
    for (const r of rings(p)) {
      let run: Pt[] = [];
      for (let i = 0; i < r.length; i++) {
        const [a, b] = [r[i], r[(i + 1) % r.length]];
        // An edge lying on the frame has its middle on it.
        if (within([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) { if (!run.length) run.push(a); run.push(b); } else if (run.length) { out.push(run); run = []; }
      }
      if (run.length) out.push(run);
    }
  }
  return out;
}
