/** The still form of a flow: arrows in the model itself, for people who ask for less movement and for saved pictures. */

import * as THREE from 'three';
import type { Path, VectorField, Velocity } from './field';
import { classOf, EDGE, RAMP, type Ground } from './ink';

/** x, y, z (altitude), then the direction, then the length drawn (m) and the speed (m/s). */
export interface Arrow { at: [number, number, number]; way: Velocity; long: number; speed: number; path?: number }

/** How far apart the arrows are (m) and how many seconds of travel each one shows, from how far one looks. */
export interface Pace { gap: number; seconds: number }
export const paceAt = (distance: number): Pace => (distance < 110 ? { gap: 10, seconds: 1 } : distance < 260 ? { gap: 20, seconds: 2 } : { gap: 40, seconds: 5 });

/** One arrow every `gap` metres, `up` metres over the bottom of the field, or over `ground` when it follows the ground. */
export function fieldArrows(f: VectorField, { gap, seconds }: Pace, up = 1, ground?: (x: number, y: number) => number): Arrow[] {
  const { min, max } = f.bounds;
  const out: Arrow[] = [];
  const v: Velocity = [0, 0, 0];
  const [nx, ny] = [0, 1].map((a) => Math.max(1, Math.floor((max[a] - min[a]) / gap)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const [x, y] = [min[0] + ((i + 0.5) / nx) * (max[0] - min[0]), min[1] + ((j + 0.5) / ny) * (max[1] - min[1])];
    const at: Arrow['at'] = [x, y, (ground ? ground(x, y) : min[2]) + up];
    if (!f.sample(...at, v)) continue;
    const speed = Math.hypot(...v);
    // Slower, the arrow would be a blot without a direction.
    if (speed < 0.2) continue;
    out.push({ at, way: [v[0] / speed, v[1] / speed, v[2] / speed], long: speed * seconds, speed });
  }
  return out;
}

/** Arrows along each way where something passes, every `gap` metres. */
export function pathArrows(paths: Path[], gap = 60, long = 14): Arrow[] {
  const out: Arrow[] = [];
  paths.forEach((p, path) => {
    if (p.amount === null || p.amount <= 0) return;
    let next = gap / 2;
    const q = p.points;
    for (let i = 3; i + 2 < q.length; i += 3) {
      const d: Velocity = [q[i] - q[i - 3], q[i + 1] - q[i - 2], q[i + 2] - q[i - 1]];
      const l = Math.hypot(...d);
      for (; next <= l; next += gap) {
        const u = next / l;
        out.push({ at: [q[i - 3] + d[0] * u, q[i - 2] + d[1] * u, q[i - 1] + d[2] * u], way: [d[0] / l, d[1] / l, d[2] / l], long, speed: typeof p.speed === 'number' ? p.speed : p.speed[i / 3], path });
      }
      next -= l;
    }
  });
  return out;
}

/** A flat arrow one unit long towards +x, its middle at 0; `more` makes it larger all round, for the edge. */
function shape(more: number): THREE.BufferGeometry {
  const [w, h, neck, m] = [0.055 + more, 0.17 + more, 0.16, more];
  const s = new THREE.Shape([[-0.5 - m, -w], [neck, -w], [neck, -h - m], [0.5 + 2 * m, 0], [neck, h + m], [neck, w], [-0.5 - m, w]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

/** Heights are lowered by `zero`, the altitude drawn at 0. `tint`: a colour per path instead of the speed classes. */
export function arrowMesh(list: Arrow[], zero: number, ground: Ground, tint?: (path: number) => string): THREE.Group {
  const g = new THREE.Group();
  g.name = 'flèches';
  const m = new THREE.Matrix4();
  const [x, y, z, up] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)];
  for (const [k, more] of [[0, 0.03], [1, 0]] as const) {
    const mesh = new THREE.InstancedMesh(shape(more), new THREE.MeshBasicMaterial({ color: k ? '#fff' : EDGE[ground], side: THREE.DoubleSide }), list.length);
    list.forEach((a, i) => {
      x.set(a.way[0], a.way[2], -a.way[1]);
      z.crossVectors(x, up);
      if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
      z.normalize();
      y.crossVectors(z, x);
      m.makeBasis(x.clone().multiplyScalar(a.long), y, z.multiplyScalar(a.long));
      // The edge lies just under its arrow.
      m.setPosition(a.at[0], a.at[2] - zero - (k ? 0 : a.long * 0.01), -a.at[1]);
      mesh.setMatrixAt(i, m);
      if (k) mesh.setColorAt(i, new THREE.Color(tint && a.path !== undefined ? tint(a.path) : RAMP[ground][classOf(a.speed)]));
    });
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    g.add(mesh);
  }
  return g;
}

export function dropArrows(g: THREE.Group): void {
  g.removeFromParent();
  for (const m of g.children as THREE.InstancedMesh[]) {
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
    m.dispose();
  }
}
