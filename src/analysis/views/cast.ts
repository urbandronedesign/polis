/** What a line of sight meets first, and how far. Reads the search trees of simulation/bvh.ts, which only say whether something is in the way. Pure. */

import type { Crowns, Mesh } from '../../simulation/bvh';
import { THROUGH } from '../../simulation/engine';
import type { World } from '../facades/world';

const stack = new Int32Array(128);
const inverse = (d: number) => 1 / (Math.abs(d) < 1e-12 ? 1e-12 : d);

/** Does the ray enter the box at `k` before `far`? */
function enters(b: Float32Array, k: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number, far: number): boolean {
  const [x0, x1, y0, y1, z0, z1] = [(b[k] - ox) * ix, (b[k + 3] - ox) * ix, (b[k + 1] - oy) * iy, (b[k + 4] - oy) * iy, (b[k + 2] - oz) * iz, (b[k + 5] - oz) * iz];
  const near = Math.max(0, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1));
  const end = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1));
  return near <= end * (1 + 1e-6) && near < far;
}

/** Last hit of `nearest`: the triangle. */
export const met = { tri: -1 };
/** Distance to the nearest triangle, or `far` when none is nearer. `d` is a unit vector. */
export function nearest(m: Mesh, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
  met.tri = -1;
  if (!m.count) return far;
  const { box, next, count, order } = m['nodes'];
  const t = m['t'];
  const [ix, iy, iz] = [inverse(dx), inverse(dy), inverse(dz)];
  let top = 0;
  stack[top++] = 0;
  while (top) {
    const n = stack[--top];
    if (!enters(box, 6 * n, ox, oy, oz, ix, iy, iz, far)) continue;
    const c = count[n];
    if (!c) { stack[top++] = next[n]; stack[top++] = n + 1; continue; }
    for (let j = next[n]; j < next[n] + c; j++) {
      const k = 9 * order[j];
      const ux = t[k + 3], uy = t[k + 4], uz = t[k + 5], vx = t[k + 6], vy = t[k + 7], vz = t[k + 8];
      const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
      const det = ux * px + uy * py + uz * pz;
      if (det > -1e-9 && det < 1e-9) continue;
      const f = 1 / det;
      const sx = ox - t[k], sy = oy - t[k + 1], sz = oz - t[k + 2];
      const u = f * (sx * px + sy * py + sz * pz);
      if (u < 0 || u > 1) continue;
      const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux;
      const v = f * (dx * qx + dy * qy + dz * qz);
      if (v < 0 || u + v > 1) continue;
      const w = f * (vx * qx + vy * qy + vz * qz);
      if (w > 1e-4 && w < far) { far = w; met.tri = order[j]; }
    }
  }
  return far;
}

/** Distance to the nearest crown nearer than `far` (else Infinity) and the share of the sight that passes all of them. */
export const leaves = { at: Infinity, pass: 1 };
export function crownsBefore(c: Crowns, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, inLeaf: boolean): void {
  if (!c.count) return;
  const { box, next, count, order } = c['nodes'];
  const e = c['e'];
  const [ix, iy, iz] = [inverse(dx), inverse(dy), inverse(dz)];
  let top = 0;
  stack[top++] = 0;
  while (top) {
    const n = stack[--top];
    if (!enters(box, 6 * n, ox, oy, oz, ix, iy, iz, far)) continue;
    const k0 = count[n];
    if (!k0) { stack[top++] = next[n]; stack[top++] = n + 1; continue; }
    for (let j = next[n]; j < next[n] + k0; j++) {
      const k = 6 * order[j];
      const x = (ox - e[k]) * e[k + 3], y = (oy - e[k + 1]) * e[k + 3], z = (oz - e[k + 2]) * e[k + 4];
      const u = dx * e[k + 3], v = dy * e[k + 3], w = dz * e[k + 4];
      const a = u * u + v * v + w * w, b = x * u + y * v + z * w;
      const d = b * b - a * (x * x + y * y + z * z - 1);
      if (d <= 0) continue;
      const r = Math.sqrt(d);
      const [t0, t1] = [(-b - r) / a, (-b + r) / a];
      if (t1 <= 0 || t0 >= far) continue;
      leaves.at = Math.min(leaves.at, Math.max(0, t0));
      leaves.pass *= inLeaf || e[k + 5] ? THROUGH.leaf : THROUGH.bare;
    }
  }
}

/** Distance to the terrain, or `far`. `project`: as it is beside the project. */
export function groundAhead(w: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number, project = false): number {
  const flat = Math.sqrt(dx * dx + dy * dy);
  if (!w.site.ground) { const t = dz < -1e-9 ? (w.site.flatZ - oz) / dz : Infinity; return t > 0 ? Math.min(t, far) : far; }
  if (flat < 1e-6) { if (dz > 0) return far; const t = oz - w.groundZ([ox, oy], project); return t > 0 ? Math.min(far, t) : far; }
  if (dz > 0 && oz > w.top) return far;
  let [t0, over] = [0, oz - w.groundZ([ox, oy], project)];
  // Banks and retaining walls are thin: shorter strides where the earth is moved.
  const fine = project && w.worked;
  const near = (t: number) => fine && fine.on(ox + dx * t, oy + dy * t);
  for (let t = (fine ? 0.5 : 1) / flat; t0 < far; t += (near(t) ? 0.5 : t * flat < 40 ? 1 : 2.5) / flat) {
    const at = Math.min(t, far);
    const up = oz + dz * at;
    if (dz >= 0 && up > w.top) return far;
    const h = up - w.groundZ([ox + dx * at, oy + dy * at], project);
    if (h <= 0) return over <= 0 ? at : t0 + ((at - t0) * over) / (over - h);
    [t0, over] = [at, h];
  }
  return far;
}
