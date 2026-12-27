/** The plain ground put back where Google's city is hidden, at IGN's heights. */

import * as THREE from 'three';
import type { Pt } from '../volume/frame';
import { subtract, widen } from '../volume/shape';

const FINE = 5; // the spacing of the IGN heights
const DEPTH = 1;
/** Google's ground is a sheet, at up to a metre from IGN's: this far around, a lower floor closes the gap seen under its cut edge. */
const APRON = 6;

/** Top, rim, and the floor lower down around them (three axes: x east, y up, z south). `height`: metres above the building's lowest floor. */
export function groundMesh(areas: { outline: Pt[]; holes: Pt[][] }[], height: (p: Pt) => number): { top: THREE.BufferGeometry; rim: THREE.BufferGeometry; under: THREE.BufferGeometry } {
  // Coarser on a very large cut: a file may hold one kilometres wide, that would fill the memory.
  const xy = areas.flatMap((a) => a.outline);
  const span = (i: 0 | 1) => xy.reduce((m, p) => Math.max(m, p[i]), -Infinity) - xy.reduce((m, p) => Math.min(m, p[i]), Infinity);
  const STEP = xy.length ? Math.max(FINE, Math.sqrt((span(0) * span(1)) / 10_000), Math.max(span(0), span(1)) / 1000) : FINE;
  const top: number[] = [];
  const under: number[] = [];
  const rim: number[] = [];
  const put = (to: number[], p: Pt, h: number) => to.push(p[0], h, -p[1]);
  // Every side longer than a step is halved: two triangles sharing a side halve it alike, so no crack opens.
  const fill = (a: Pt, b: Pt, c: Pt, to = top, down = 0): void => {
    const l = [[a, b, c], [b, c, a], [c, a, b]].map((t) => ({ t, d: Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) })).sort((x, y) => y.d - x.d)[0];
    if (l.d <= STEP) return [a, b, c].forEach((p) => put(to, p, height(p) - down));
    const [p, q, r] = l.t;
    const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    fill(p, m, r, to, down);
    fill(m, q, r, to, down);
  };
  const v = (r: Pt[]) => r.map((p) => new THREE.Vector2(...p));
  const cover = (outline: Pt[], holes: Pt[][], to: number[], down: number) => {
    const all = [outline, ...holes].flat();
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v(outline), holes.map(v))) fill(all[a], all[b], all[c], to, down);
  };
  // Cut by itself, so that two overlapping aprons are one.
  for (const { outline } of subtract(widen(areas.map((a) => a.outline), APRON), [])) cover(outline, [], under, DEPTH);
  for (const { outline, holes } of areas) {
    cover(outline, holes, top, 0);
    for (const r of [outline, ...holes]) {
      r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        const n = Math.max(1, 2 ** Math.ceil(Math.log2(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP)));
        const at = (k: number): Pt => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
        for (let k = 0; k < n; k++) {
          const [p, q] = [at(k), at(k + 1)];
          const [hp, hq] = [height(p), height(q)];
          for (const [s, h] of [[p, hp], [p, hp - DEPTH], [q, hq - DEPTH], [p, hp], [q, hq - DEPTH], [q, hq]] as [Pt, number][]) put(rim, s, h);
        }
      });
    }
  }
  const made = (pos: number[]) => {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  return { top: made(top), rim: made(rim), under: made(under) };
}
