/**
 * What stops the sun, as triangles: today's flat blocks, measured roofs (lod2.ts) and any closed mesh go down the same path.
 * Metres; x = east, y = north, z = altitude (m NGF). Pure.
 */

import { Earcut } from 'three/src/extras/Earcut.js';
import type { Pt } from '../volume/frame';
import { grounded, ringsOf, topOf, type Block } from '../volume/blocks';
import { roofMesh } from '../volume/lod2';
import { pitchTriangles } from '../volume/pitch-geo';
import type { Neighbour } from '../volume/site3d';

/** Nine numbers a triangle, corners counter-clockwise seen from outside. */
export type Triangles = Float32Array;

export interface SimSolid {
  tri: Triangles;
  /** Values are worked out on its walls and roof, not only its shade. */
  read: boolean;
}

export interface SimTree {
  at: Pt;
  /** Altitude of its foot. */
  z: number;
  height: number;
  /** Radius of the crown. */
  radius: number;
  evergreen: boolean;
  /** Planted in the project by the student: absent from every « sans le projet ». */
  planted?: true;
}

/** Walls, top and, when it does not stand on the ground, underside. */
export function prismTriangles(rings: Pt[][], z0: number, z1: number, underside = false): Triangles {
  const out: number[] = [];
  for (const r of rings) {
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      out.push(a[0], a[1], z0, b[0], b[1], z0, b[0], b[1], z1, a[0], a[1], z0, b[0], b[1], z1, a[0], a[1], z1);
    });
  }
  const starts: number[] = [];
  let n = 0;
  for (const r of rings) { if (n) starts.push(n); n += r.length; }
  const all = rings.flat();
  const caps = Earcut.triangulate(all.flat(), starts, 2);
  for (let i = 0; i < caps.length; i += 3) {
    const [a, b, c] = [all[caps[i]], all[caps[i + 1]], all[caps[i + 2]]];
    // Earcut does not promise a turning direction.
    const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
    const [p, q] = up ? [b, c] : [c, b];
    out.push(a[0], a[1], z1, p[0], p[1], z1, q[0], q[1], z1);
    if (underside) out.push(a[0], a[1], z0, q[0], q[1], z0, p[0], p[1], z0);
  }
  return Float32Array.from(out);
}

/** From the 3D view's axes (x east, y up, z south). */
export function fromView(...parts: Float32Array[]): Triangles {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) for (let i = 0; i < p.length; i += 3) { out[k++] = p[i]; out[k++] = -p[i + 2]; out[k++] = p[i + 1]; }
  return out;
}

const DOWN = 1;
/** One neighbour as it is drawn. Null when IGN has neither its height nor its roof: it casts no shade. */
export function neighbourTriangles(b: Neighbour): Triangles | null {
  if (b.roof && b.roof.method !== 'bloc' && b.roof.faces.length) {
    const m = roofMesh([b.roof], 0, DOWN);
    return fromView(m.roof, m.walls);
  }
  if (b.height === null || !Number.isFinite(b.groundZ)) return null;
  return prismTriangles([b.ring, ...b.holes], b.groundZ - DOWN, b.groundZ + b.height);
}

/** Those on the ground go down into it; the others have an underside. */
export function projectSolidsOf(blocks: Block[], baseZ: number): SimSolid[] {
  const on = grounded(blocks);
  return blocks.map((b) => {
    const up = !on.has(b.id);
    return { read: true, tri: b.roof || b.shape ? pitchTriangles(b, baseZ, up ? 0 : DOWN, up) : prismTriangles(ringsOf(b), baseZ + b.from - (up ? 0 : DOWN), baseZ + topOf(b), up) };
  });
}
