/**
 * Walls cut into floors and bays, roofs into squares. A cell is the exact part of the face it covers (gables, dormers),
 * read at its middle: at mid height of a floor for a wall. Pure.
 */

import { facesOf } from '../../simulation/receivers';
import type { Triangles } from '../../simulation/shapes';
import type { Band, Solid, Who } from './world';

export interface Cells {
  /** Three numbers a cell: the point read, a little in front of the face, and the way the face looks. */
  pos: Float32Array;
  nrm: Float32Array;
  area: Float32Array;
  /** Number in `faces`. */
  face: Int32Array;
  /** Number in the bands of its face; -1 on a roof. */
  band: Int16Array;
  faces: FaceInfo[];
  /** Triangles to draw (x east, y north, z altitude), and the cell of each. */
  tri: Float32Array;
  of: Int32Array;
}
export interface FaceInfo { who: Who; roof: boolean; /** Outward. */ n: [number, number, number]; /** Length of a wall (m). */ length: number; bands: Band[] }
export interface CutOptions { /** Wanted width of a bay (m). */ bay: number; /** Side of a roof cell (m). */ tile: number; walls: boolean; roofs: boolean }

/** The reading is in front of the face, as for the ground maps, so that a cell does not shade itself. */
const FRONT = 0.05;
const LIFT = 0.04;
/** From this much looking up, a face is a roof: a steep mansard is one. */
const ROOF = 0.25;
/** Under this a cell is a scrap of a corner: drawn with its neighbours' colours would be better, but it is left out. */
const SCRAP = 0.01;

type P2 = [number, number];
/** The part of a polygon on one side of a line parallel to an axis. */
function clip(p: P2[], axis: 0 | 1, at: number, above: boolean): P2[] {
  const out: P2[] = [];
  const inside = (q: P2) => (above ? q[axis] >= at : q[axis] <= at);
  for (let i = 0; i < p.length; i++) {
    const [a, b] = [p[i], p[(i + 1) % p.length]];
    if (inside(a)) out.push(a);
    if (inside(a) !== inside(b)) {
      const t = (at - a[axis]) / (b[axis] - a[axis]);
      const c: P2 = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      c[axis] = at;
      out.push(c);
    }
  }
  return out;
}

/** 3 m slices from the foot of the walls: the real floors are not known. A last scrap goes with the slice under it. */
export function slices(base: number, top: number): Band[] {
  const n = Math.max(1, Math.round((top - base) / 3 - 0.0001));
  return Array.from({ length: n }, (_, k) => ({ z0: base + 3 * k, z1: k === n - 1 ? Math.max(top, base + 3 * n) : base + 3 * (k + 1), name: n === 1 ? 'toute la hauteur' : k === n - 1 ? `plus de ${3 * k} m` : `${3 * k} à ${3 * (k + 1)} m` }));
}

export const topOf = (t: Triangles): number => { let z = -Infinity; for (let i = 2; i < t.length; i += 3) z = Math.max(z, t[i]); return z; };

export function cut(solids: Solid[], o: CutOptions): Cells {
  const [pos, nrm, area, face, band, tris, of]: number[][] = [[], [], [], [], [], [], []];
  const faces: FaceInfo[] = [];
  for (const s of solids) {
    if (!(s.walls && o.walls) && !(s.roof && o.roofs)) continue;
    for (const f of facesOf(s.tri)) {
      const [nx, ny, nz] = f.n;
      const roof = nz > ROOF;
      if (nz < -ROOF || (roof ? !(s.roof && o.roofs) : !(s.walls && o.walls))) continue;
      const t = s.tri;
      const l = Math.hypot(nx, ny);
      let to: (x: number, y: number, z: number) => P2;
      let back: (a: number, b: number) => [number, number, number];
      if (!roof) {
        // Along the wall, and altitude.
        const [ux, uy, mx, my] = [-ny / l, nx / l, nx / l, ny / l];
        to = (x, y, z) => [x * ux + y * uy, z];
        back = (a, z) => { const m = (f.d - nz * z) / l; return [a * ux + m * mx, a * uy + m * my, z]; };
      } else {
        // Along its longest side, and up the slope.
        let [best, u]: [number, number[]] = [0, [1, 0, 0]];
        for (const k of f.tris) for (let a = 0; a < 3; a++) {
          const [p, q] = [k + 3 * a, k + 3 * ((a + 1) % 3)];
          const d = [t[q] - t[p], t[q + 1] - t[p + 1], t[q + 2] - t[p + 2]];
          const len = Math.hypot(d[0], d[1], d[2]);
          if (len > best) [best, u] = [len, d.map((c) => c / len)];
        }
        const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
        to = (x, y, z) => [x * u[0] + y * u[1] + z * u[2], x * v[0] + y * v[1] + z * v[2]];
        back = (a, b) => [0, 1, 2].map((c) => a * u[c] + b * v[c] + f.d * f.n[c]) as [number, number, number];
      }
      // Two wings of one building may lie in the same plane: each piece of wall is one wall.
      const flat = f.tris.map((k) => [0, 1, 2].map((a) => to(t[k + 3 * a], t[k + 3 * a + 1], t[k + 3 * a + 2]))).map((p) => ({ p, a: Math.min(...p.map((q) => q[0])), b: Math.max(...p.map((q) => q[0])) })).sort((x, y) => x.a - y.a);
      const runs: { a: number; b: number; list: P2[][] }[] = [];
      for (const x of flat) {
        const r = runs[runs.length - 1];
        if (r && (roof || x.a < r.b + 0.1)) { r.b = Math.max(r.b, x.b); r.list.push(x.p); } else runs.push({ a: x.a, b: x.b, list: [x.p] });
      }
      for (const r of runs) {
        if (r.b - r.a < 0.3) continue;
        const wide = roof ? o.tile : o.bay;
        const nu = Math.max(1, Math.round((r.b - r.a) / wide));
        const su = (r.b - r.a) / nu;
        let rows: { z0: number; z1: number }[] = s.bands;
        if (roof) {
          const vs = r.list.flat().map((q) => q[1]);
          const [v0, v1] = [Math.min(...vs), Math.max(...vs)];
          const nv = Math.max(1, Math.round((v1 - v0) / wide));
          rows = Array.from({ length: nv }, (_, k) => ({ z0: v0 + ((v1 - v0) * k) / nv, z1: v0 + ((v1 - v0) * (k + 1)) / nv }));
        }
        const at = faces.length;
        let used = false;
        for (let row = 0; row < rows.length; row++) {
          const { z0, z1 } = rows[row];
          const across = r.list.map((p) => clip(clip(p, 1, z0, true), 1, z1, false)).filter((p) => p.length > 2);
          if (!across.length) continue;
          for (let c = 0; c < nu; c++) {
            const [a0, a1] = [r.a + c * su, r.a + (c + 1) * su];
            let [sum, ca, cb] = [0, 0, 0];
            const parts: P2[][] = [];
            for (const p of across) {
              const q = clip(clip(p, 0, a0, true), 0, a1, false);
              if (q.length < 3) continue;
              let mine = 0;
              for (let i = 1; i + 1 < q.length; i++) {
                const w = Math.abs((q[i][0] - q[0][0]) * (q[i + 1][1] - q[0][1]) - (q[i + 1][0] - q[0][0]) * (q[i][1] - q[0][1])) / 2;
                mine += w;
                ca += (w * (q[0][0] + q[i][0] + q[i + 1][0])) / 3;
                cb += (w * (q[0][1] + q[i][1] + q[i + 1][1])) / 3;
              }
              sum += mine;
              if (mine > 1e-5) parts.push(q);
            }
            if (sum < SCRAP) continue;
            const id = area.length;
            const m = back(ca / sum, cb / sum);
            pos.push(m[0] + FRONT * nx, m[1] + FRONT * ny, m[2] + FRONT * nz);
            nrm.push(nx, ny, nz);
            area.push(sum);
            face.push(at);
            band.push(roof ? -1 : row);
            used = true;
            for (const q of parts) {
              const p3 = q.map(([a, b]) => { const p = back(a, b); return [p[0] + LIFT * nx, p[1] + LIFT * ny, p[2] + LIFT * nz]; });
              for (let i = 1; i + 1 < p3.length; i++) { tris.push(...p3[0], ...p3[i], ...p3[i + 1]); of.push(id); }
            }
          }
        }
        if (used) faces.push({ who: s.who, roof, n: [nx, ny, nz], length: r.b - r.a, bands: roof ? [] : s.bands });
      }
    }
  }
  return {
    pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), area: Float32Array.from(area), face: Int32Array.from(face), band: Int16Array.from(band), faces,
    tri: Float32Array.from(tris), of: Int32Array.from(of),
  };
}

export const sizeOf = (c: Cells): number => c.area.length;
export function pick(c: Cells, keep: (i: number) => boolean): Cells {
  const n = c.area.length;
  const to = new Int32Array(n).fill(-1);
  let k = 0;
  for (let i = 0; i < n; i++) if (keep(i)) to[i] = k++;
  const three = (a: Float32Array) => { const out = new Float32Array(3 * k); for (let i = 0; i < n; i++) if (to[i] >= 0) out.set(a.subarray(3 * i, 3 * i + 3), 3 * to[i]); return out; };
  const kept = Array.from(c.of.keys()).filter((t) => to[c.of[t]] >= 0);
  const tri = new Float32Array(9 * kept.length);
  kept.forEach((t, i) => tri.set(c.tri.subarray(9 * t, 9 * t + 9), 9 * i));
  const has = (_: number, i: number) => to[i] >= 0;
  return { pos: three(c.pos), nrm: three(c.nrm), area: c.area.filter(has), face: c.face.filter(has), band: c.band.filter(has), faces: c.faces, tri, of: Int32Array.from(kept, (t) => to[c.of[t]]) };
}
