/** Where a tree is planted in a 3D view, and which planted tree is under the pointer. */

import * as THREE from 'three';
import { isTouch } from '../ui/touch';
import type { Pt } from './frame';
import type { planterOf } from './plant-tool';
import type { Pointing } from './tool-types';

/** Distance from a point to a segment, on the screen. */
export const offLine = (p: Pt, a: Pt, b: Pt) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
};

export function createPlantPick({ h, ray, aim, onPlane }: Pointing, planter: ReturnType<typeof planterOf>) {
  /** Free ground under the pointer; else why there is none. The ground is IGN's, in the realistic view too. */
  function soil(e: { clientX: number; clientY: number }): Pt | string {
    aim(e);
    const hit = ray.intersectObjects([...h.volumes(), ...h.context()], false)[0];
    // Of what surrounds the project, the ground alone casts no shadow.
    if (hit && (hit.object.userData.block !== undefined || hit.object.castShadow)) return 'On plante au sol, pas sur un bâtiment.';
    if (hit) return [hit.point.x, -hit.point.z];
    let p: Pt = [0, 0];
    for (let i = 0, z = 0; i < 5; i++) {
      const q = onPlane(z);
      if (!q || q.distanceTo(ray.ray.origin) > 900) return 'Pas de sol ici.';
      p = [q.x, -q.z];
      z = planter.level(p);
    }
    return p;
  }
  /** The planted tree under the pointer: near its trunk, or on its crown, unless a building stands before it. */
  function plantNear(e: PointerEvent): { id: number; at: Pt } | null {
    const trees = planter.absent ? [] : planter.trees();
    if (!h.screen || !trees.length) return null;
    aim(e);
    const eye = ray.ray.origin.clone();
    const wall = ray.intersectObjects([...h.volumes(), ...h.context().filter((o) => o.castShadow)], false)[0]?.distance ?? Infinity;
    let best: { id: number; at: Pt } | null = null;
    let d = isTouch(e) ? 22 : 10;
    for (const t of trees) {
      const z = planter.level(t.at);
      const r = t.crown?.radius ?? 0;
      const mid = new THREE.Vector3(t.at[0], h.base() + z + t.height * 0.64, -t.at[1]);
      const [foot, heart] = [h.screen(t.at, z), h.screen(t.at, z + t.height * 0.64)];
      if (!foot || !heart || mid.distanceTo(eye) - (planter.on ? r : 0) > wall) continue; // volumes are taken too: the nearer wins
      const k = Math.min(offLine([e.clientX, e.clientY], foot, heart), Math.max(0, Math.hypot(heart[0] - e.clientX, heart[1] - e.clientY) - (0.7 * r) / h.pixelSize(mid)));
      if (k < d) [best, d] = [{ id: t.planted!.id, at: t.at }, k];
    }
    return best;
  }

  return { soil, plantNear };
}
