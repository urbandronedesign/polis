/** A solid as the 3D view draws it. three's axes: x = east, y = up, z = south. */

import * as THREE from 'three';
import { fromPositions } from '../mesh3d';
import { endsOf, seenEdges, triangles, type P3, type Solid } from './solid';

export const toView = (p: P3, y: number): [number, number, number] => [p[0], y + p[2], -p[1]];

export function solidMesh(s: Solid, y: number, faces: THREE.Material, lines: THREE.Material): { mesh: THREE.Mesh; edges: THREE.LineSegments } {
  const pos = s.f.flatMap((f) => triangles(s.v, f).flatMap((t) => t.flatMap((i) => toView(s.v[i], y))));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(seenEdges(s).flatMap((k) => endsOf(k).flatMap((i) => toView(s.v[i], y))), 3));
  return { mesh: new THREE.Mesh(fromPositions(pos), faces), edges: new THREE.LineSegments(g, lines) };
}
