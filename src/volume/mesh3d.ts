/** Geometry of the 3D view. three's axes: x = east, y = up, z = south. */

import * as THREE from 'three';
import type { Pt } from './frame';

const v2 = (q: Pt[]) => q.map(([x, y]) => new THREE.Vector2(x, y));

export function fromPositions(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export function cap(rings: Pt[][], y: number, down = false): number[] {
  const [r, ...holes] = rings;
  const all = rings.flat();
  return THREE.ShapeUtils.triangulateShape(v2(r), holes.map(v2)).flatMap((t) => (down ? [t[0], t[2], t[1]] : t).flatMap((k) => [all[k][0], y, -all[k][1]]));
}

export const quad = (a: Pt, b: Pt, y0: number, y1: number): number[] =>
  [a[0], y0, -a[1], b[0], y0, -b[1], b[0], y1, -b[1], a[0], y0, -a[1], b[0], y1, -b[1], a[0], y1, -a[1]];

/** Walls first (two triangles each, ring by ring), then the roof, then the underside if asked. */
export function prism(r: Pt[], z0: number, z1: number, holes: Pt[][] = [], underside = false): THREE.BufferGeometry {
  const rings = [r, ...holes];
  const pos = rings.flatMap((q) => q.flatMap((a, i) => quad(a, q[(i + 1) % q.length], z0, z1)));
  return fromPositions([...pos, ...cap(rings, z1), ...(underside ? cap(rings, z0, true) : [])]);
}

/** Which face of a `prism` a triangle belongs to. `total`: triangles above the underside included, for a sloped roof, whose number is its own. */
export function faceOf(rings: Pt[][], triangle: number, total?: number): { ring: number; wall: number } | 'roof' | 'underside' {
  let k = Math.floor(triangle / 2);
  for (let ring = 0; ring < rings.length; ring++) {
    if (k < rings[ring].length) return { ring, wall: k };
    k -= rings[ring].length;
  }
  const walls = rings.reduce((s, q) => s + q.length, 0);
  const capSize = walls + 2 * (rings.length - 1) - 2;
  if (total !== undefined) return triangle >= total - capSize ? 'underside' : 'roof';
  return triangle - 2 * walls < capSize ? 'roof' : 'underside';
}

export const wallFace = (a: Pt, b: Pt, y0: number, y1: number): THREE.BufferGeometry => fromPositions(quad(a, b, y0, y1));
export const flatFace = (rings: Pt[][], y: number): THREE.BufferGeometry => fromPositions(cap(rings, y));

export const loop = (r: Pt[], y: number, m: THREE.Material): THREE.LineLoop =>
  new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.map(([x, z]) => new THREE.Vector3(x, y, -z))), m);

/** Floor lines, plus the upright edges, of one volume as a single object. */
export function floorLines(rings: Pt[][], y0: number, levels: number, floorH: number, m: THREE.Material): THREE.LineSegments {
  const pos: number[] = [];
  const y1 = y0 + levels * floorH;
  for (const r of rings) {
    r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      for (let k = 0; k <= levels; k++) pos.push(a[0], y0 + k * floorH, -a[1], b[0], y0 + k * floorH, -b[1]);
      pos.push(a[0], y0, -a[1], a[0], y1, -a[1]);
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(g, m);
}

export function emptyGroup(g: THREE.Group): void {
  g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  g.clear();
}
