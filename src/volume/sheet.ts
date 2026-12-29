/** A surface that follows the ground, for colours laid on the model: IGN's cells, and finer ones where the ground is known or worked more finely. */

import * as THREE from 'three';
import { groundAt, type Ground, type Patch } from './site3d';

/** Up is y, north is -z. `uv` over a square of half side `picture`, north at the top. */
export function sheetOf(ground: Ground | null, flat: number, half: number, picture = half): THREE.BufferGeometry {
  const n = ground?.n ?? 2;
  const step = (2 * half) / (n - 1);
  const [pos, uv, index]: number[][] = [[], [], []];
  const put = (x: number, y: number) => {
    pos.push(x, ground ? groundAt(ground, [x, y]) : flat, -y);
    uv.push(0.5 + x / (2 * picture), 0.5 + y / (2 * picture));
  };
  const grid = (x0: number, y1: number, size: number, nx: number, ny: number, without?: Patch) => {
    const from = pos.length / 3;
    for (let r = 0; r <= ny; r++) for (let c = 0; c <= nx; c++) put(x0 + c * size, y1 - r * size);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      if (without) {
        const [x, y] = [x0 + (c + 0.5) * size, y1 - (r + 0.5) * size];
        if (x > without.x0 && x < without.x0 + without.nx * without.step && y < without.y1 && y > without.y1 - without.ny * without.step) continue;
      }
      const a = from + r * (nx + 1) + c;
      const b = a + nx + 1;
      // Cut along the same diagonal as the ground beneath (scene3d.ts, terrain/mesh.ts): else one pierces the other on rough land.
      if (without || size === step) index.push(a, b, a + 1, b, b + 1, a + 1);
      else index.push(a, b, b + 1, a, b + 1, a + 1);
    }
  };
  // Its lines fall on those of IGN's cells: nothing opens between the two.
  const fine = ground?.patches?.at(-1);
  grid(-half, half, step, n - 1, n - 1, fine);
  if (fine) grid(fine.x0, fine.y1, fine.step, fine.nx, fine.ny);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
