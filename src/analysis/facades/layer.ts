/** Coloured cells over the faces of the model. Not lit, so that the colours are those of the legend. */

import * as THREE from 'three';
import type { Stage3D } from '../../volume/scene3d';

export interface Painted { tri: Float32Array; of: Int32Array; /** Colour of a cell; null = left bare. */ colour(i: number): string | null }

/** Solid meshes of the model that could hide a point: trees and flat layers are looked through. */
export function hidden(stage: Stage3D, ray: THREE.Raycaster, far: number): boolean {
  const solid: THREE.Object3D[] = [];
  stage.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.castShadow) solid.push(o); });
  ray.far = far;
  return ray.intersectObjects(solid, false).length > 0;
}
export function rayAt(stage: Stage3D, x: number, y: number): THREE.Raycaster {
  const b = stage.canvas.getBoundingClientRect();
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), stage.camera);
  return ray;
}

export function createCells3D(stage: Stage3D, name: string) {
  const root = new THREE.Group();
  root.name = name;
  stage.scene.add(root);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, alphaTest: 0.5, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const edge = new THREE.LineBasicMaterial({ color: '#1c1b16', depthTest: false, toneMapped: false });
  const halo = new THREE.LineBasicMaterial({ color: '#fcfbf8', depthTest: false, toneMapped: false });
  const shown = new Map<string, { mesh: THREE.Mesh; tri: Float32Array; of: Int32Array }>();
  const marks = new THREE.Group();
  root.add(marks);
  let datum = NaN;
  const rgb = new Map<string, THREE.Color>();
  const linear = (hex: string) => { let c = rgb.get(hex); if (!c) rgb.set(hex, (c = new THREE.Color(hex))); return c; };
  function drop(id: string): void {
    const s = shown.get(id);
    if (!s) return;
    root.remove(s.mesh);
    s.mesh.geometry.dispose();
    shown.delete(id);
  }
  function unmark(): void {
    for (const m of marks.children) (m as THREE.LineSegments).geometry.dispose();
    marks.clear();
  }
  return {
    show(parts: Map<string, Painted>): void {
      if (stage.datum() !== datum) { for (const k of [...shown.keys()]) drop(k); datum = stage.datum(); }
      for (const k of [...shown.keys()]) if (!parts.has(k)) drop(k);
      for (const [k, p] of parts) {
        let s = shown.get(k);
        if (s?.tri !== p.tri) {
          drop(k);
          const at = new Float32Array(p.tri.length);
          for (let i = 0; i < at.length; i += 3) { at[i] = p.tri[i]; at[i + 1] = p.tri[i + 2] - datum; at[i + 2] = -p.tri[i + 1]; }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
          geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(4 * (at.length / 3)), 4));
          const mesh = new THREE.Mesh(geo, mat);
          root.add(mesh);
          shown.set(k, (s = { mesh, tri: p.tri, of: p.of }));
        }
        const c = s.mesh.geometry.attributes.color as THREE.BufferAttribute;
        const a = c.array as Float32Array;
        for (let t = 0; t < p.of.length; t++) {
          const hex = p.colour(p.of[t]);
          const l = hex ? linear(hex) : null;
          for (let v = 0; v < 3; v++) { const j = 12 * t + 4 * v; a[j + 3] = l ? 1 : 0; if (l) { a[j] = l.r; a[j + 1] = l.g; a[j + 2] = l.b; } }
        }
        c.needsUpdate = true;
      }
      stage.render();
    },
    /** The cell under a point of the page, unless something stands before it. */
    pick(x: number, y: number): { id: string; cell: number } | null {
      if (!shown.size) return null;
      const ray = rayAt(stage, x, y);
      const hit = ray.intersectObjects([...shown.values()].map((s) => s.mesh), false)[0];
      if (!hit || hit.faceIndex === undefined || hit.faceIndex === null || hidden(stage, ray, hit.distance - 0.3)) return null;
      for (const [id, s] of shown) if (s.mesh === hit.object) return { id, cell: s.of[hit.faceIndex] };
      return null;
    },
    /** Pairs of points (x east, y north, z altitude) drawn over everything. */
    outline(pairs: Float32Array | null): void {
      unmark();
      if (pairs) {
        for (const [m, d] of [[halo, 0.06], [edge, 0]] as const) {
          const at = new Float32Array(pairs.length);
          for (let i = 0; i < at.length; i += 3) { at[i] = pairs[i]; at[i + 1] = pairs[i + 2] - stage.datum() + d; at[i + 2] = -pairs[i + 1]; }
          const l = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)), m);
          l.renderOrder = d ? 20 : 21;
          marks.add(l);
        }
      }
      stage.render();
    },
    hide(): void {
      for (const k of [...shown.keys()]) drop(k);
      unmark();
      stage.render();
    },
    size: () => [...shown.values()].reduce((n, s) => n + s.of.length, 0),
    dispose(): void {
      for (const k of [...shown.keys()]) drop(k);
      unmark();
      stage.scene.remove(root);
      for (const m of [mat, edge, halo]) m.dispose();
    },
  };
}

/** The outer edges of some triangles: those that only one of them has. */
export function rimOf(tri: Float32Array, of: Int32Array, keep: (cell: number) => boolean): Float32Array {
  const seen = new Map<string, number[] | null>();
  const key = (k: number) => `${Math.round(tri[k] * 50)} ${Math.round(tri[k + 1] * 50)} ${Math.round(tri[k + 2] * 50)}`;
  for (let t = 0; t < of.length; t++) {
    if (!keep(of[t])) continue;
    for (let e = 0; e < 3; e++) {
      const [a, b] = [9 * t + 3 * e, 9 * t + 3 * ((e + 1) % 3)];
      const [p, q] = [key(a), key(b)];
      const id = p < q ? `${p}|${q}` : `${q}|${p}`;
      seen.set(id, seen.has(id) ? null : [tri[a], tri[a + 1], tri[a + 2], tri[b], tri[b + 1], tri[b + 2]]);
    }
  }
  return Float32Array.from([...seen.values()].flatMap((x) => x ?? []));
}
