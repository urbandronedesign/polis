/** Gathers a model's triangles by colour, near the origin, ready for the graphics card and for measuring. */

import type { Texture } from 'three';
import { BadModel, counter, DAMAGED, type Raw, type UpAxis } from './raw';

export interface Batch {
  position: Float32Array;
  normal: Float32Array;
  uv: Float32Array | null;
  index: Uint32Array;
  colour: number;
  opacity: number;
  map: Texture | null;
}
export interface Baked {
  batches: Batch[];
  /** Taken from every corner, in the file's own axes and units. */
  shift: [number, number, number];
  triangles: number;
}
/** Smallest and largest corner once upright (x east, y up, z south), in the file's units, shift included. */
export interface Box { min: [number, number, number]; max: [number, number, number] }

type V3 = [number, number, number];
export const upright = ([x, y, z]: V3, up: UpAxis): V3 => (up === 'y' ? [x, y, z] : [x, z, -y]);

function place(p: ArrayLike<number>, i: number, m: number[] | null): V3 {
  const [x, y, z] = [p[3 * i], p[3 * i + 1], p[3 * i + 2]];
  return m ? [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]] : [x, y, z];
}

export function bake(raw: Raw): Baked {
  const count = counter();
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const groups = new Map<string, { parts: Raw['parts']; corners: number; vertices: number }>();
  let triangles = 0;
  for (const p of raw.parts) {
    const n = p.position.length / 3;
    const corners = p.index ? p.index.length : n;
    if (!Number.isInteger(n) || corners % 3 || (p.index && p.index.some((i) => i >= n)) || (p.normal && p.normal.length !== 3 * n) || (p.uv && p.uv.length !== 2 * n)) throw new BadModel(DAMAGED);
    if (!corners) continue;
    count(corners / 3);
    triangles += corners / 3;
    for (let i = 0; i < n; i++) {
      const v = place(p.position, i, p.matrix);
      for (let k = 0; k < 3; k++) {
        if (!Number.isFinite(v[k]) || Math.abs(v[k]) > 1e12) throw new BadModel(DAMAGED);
        if (v[k] < min[k]) min[k] = v[k];
        if (v[k] > max[k]) max[k] = v[k];
      }
    }
    const key = `${p.colour}|${p.opacity}|${p.map?.uuid ?? ''}`;
    const g = groups.get(key) ?? { parts: [], corners: 0, vertices: 0 };
    g.parts.push(p);
    g.corners += corners;
    g.vertices += p.normal ? n : corners;
    groups.set(key, g);
  }
  if (!triangles) throw new BadModel('Aucun volume dans ce fichier.');
  const shift = min.map((v, k) => (v + max[k]) / 2) as V3;

  const batches = [...groups.values()].map(({ parts, corners, vertices }): Batch => {
    const { colour, opacity, map } = parts[0];
    const out: Batch = { position: new Float32Array(3 * vertices), normal: new Float32Array(3 * vertices), uv: map ? new Float32Array(2 * vertices) : null, index: new Uint32Array(corners), colour, opacity, map: map ?? null };
    let [v, c] = [0, 0];
    for (const p of parts) {
      const m = p.matrix;
      const det = m ? m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) : 1;
      const total = p.index ? p.index.length : p.position.length / 3;
      const at = (k: number) => (p.index ? p.index[k] : k);
      const put = (to: number, from: number): V3 => {
        const q = place(p.position, from, m);
        for (let k = 0; k < 3; k++) out.position[3 * to + k] = q[k] -= shift[k];
        if (out.uv && p.uv) out.uv.set([p.uv[2 * from], p.uv[2 * from + 1]], 2 * to);
        return q;
      };
      // A mirrored block turns its faces inside out: swap two corners.
      const order = det < 0 ? [0, 2, 1] : [0, 1, 2];
      if (p.normal) {
        // Normals turn with the cofactors, also right when a block is stretched.
        const n = m && [
          m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8],
          m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9],
          m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4],
        ];
        const s = det < 0 ? -1 : 1;
        for (let i = 0; i < p.position.length / 3; i++) {
          put(v + i, i);
          const [x, y, z] = [p.normal[3 * i], p.normal[3 * i + 1], p.normal[3 * i + 2]];
          const r = n ? [n[0] * x + n[1] * y + n[2] * z, n[3] * x + n[4] * y + n[5] * z, n[6] * x + n[7] * y + n[8] * z] : [x, y, z];
          const len = (Math.hypot(r[0], r[1], r[2]) || 1) * s;
          out.normal.set([r[0] / len, r[1] / len, r[2] / len], 3 * (v + i));
        }
        for (let t = 0; t < total; t += 3) for (const k of order) out.index[c++] = v + at(t + k);
        v += p.position.length / 3;
      } else {
        for (let t = 0; t < total; t += 3) {
          const [a, b, d] = order.map((k, i) => put(v + i, at(t + k)));
          const [u, w] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [d[0] - a[0], d[1] - a[1], d[2] - a[2]]];
          const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
          const len = Math.hypot(f[0], f[1], f[2]) || 1;
          for (let i = 0; i < 3; i++) {
            out.normal.set([f[0] / len, f[1] / len, f[2] / len], 3 * (v + i));
            out.index[c++] = v + i;
          }
          v += 3;
        }
      }
    }
    return out;
  });
  return { batches, shift, triangles };
}

export function boxOf({ batches, shift }: Baked, up: UpAxis): Box {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const { position: p, index } of batches) {
    for (const i of index) {
      const v = upright([p[3 * i] + shift[0], p[3 * i + 1] + shift[1], p[3 * i + 2] + shift[2]], up);
      for (let k = 0; k < 3; k++) {
        if (v[k] < min[k]) min[k] = v[k];
        if (v[k] > max[k]) max[k] = v[k];
      }
    }
  }
  return { min, max };
}
