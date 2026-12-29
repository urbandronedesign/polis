/**
 * Where values are worked out: square cells on the ground, walls and roofs. Each flat face gets its own small picture,
 * one pixel a cell, packed with the others in one image: colours change without touching the geometry. Pure.
 */

import type { Pt } from '../volume/frame';
import { groundAt, type Ground } from '../volume/site3d';
import type { Triangles } from './shapes';

export interface Receivers {
  /** Three numbers a cell: its centre, a little in front of its face. */
  pos: Float32Array;
  /** Outward direction of its face. */
  nrm: Float32Array;
  /** Size of a cell (m). */
  cell: number;
  /** The picture: which cell each pixel shows, -1 = none. Row 0 = bottom. */
  texels: Int32Array;
  w: number;
  h: number;
  /** What to draw (x east, y north, z altitude), with its place in the picture. */
  mesh: { position: Float32Array; uv: Float32Array; index: Uint32Array | null };
}

/** Only for reading: in front of the wall, so that a cell does not shade itself. */
const FRONT = 0.05;
/** The layer is drawn this far in front of the walls (m). */
export const LIFT = 0.04;
const FLAT = 0.9999;

interface Face { n: number[]; d: number; tris: number[] }

/** Triangles of one solid lying in the same plane. */
export function facesOf(tri: Triangles): Face[] {
  const out: Face[] = [];
  for (let k = 0; k < tri.length; k += 9) {
    const [ax, ay, az] = [tri[k], tri[k + 1], tri[k + 2]];
    const [ux, uy, uz] = [tri[k + 3] - ax, tri[k + 4] - ay, tri[k + 5] - az];
    const [vx, vy, vz] = [tri[k + 6] - ax, tri[k + 7] - ay, tri[k + 8] - az];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-6) continue;
    for (let a = 0; a < 3; a++) n[a] /= l;
    const d = n[0] * ax + n[1] * ay + n[2] * az;
    const same = out.find((f) => f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2] > FLAT && Math.abs(f.d - d) < 0.03);
    if (same) same.tris.push(k); else out.push({ n, d, tris: [k] });
  }
  return out;
}

const areaOf = (t: Triangles, k: number): number => {
  const [ux, uy, uz, vx, vy, vz] = [t[k + 3] - t[k], t[k + 4] - t[k + 1], t[k + 5] - t[k + 2], t[k + 6] - t[k], t[k + 7] - t[k + 1], t[k + 8] - t[k + 2]];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
};

/** m² of the walls and roofs that would be read. */
export const surfaceOf = (solids: Triangles[]): number =>
  solids.reduce((s, t) => s + facesOf(t).reduce((a, f) => a + (f.n[2] < -0.5 ? 0 : f.tris.reduce((b, k) => b + areaOf(t, k), 0)), 0), 0);

/** `cell`: wanted size; a face narrower than that still gets one cell. Faces looking down are left out. */
export function faceReceivers(solids: Triangles[], cell: number): Receivers {
  interface Tile { w: number; h: number; ids: Int32Array; x: number; y: number; put: (x: number, y: number) => void }
  const tiles: Tile[] = [];
  const pos: number[] = [];
  const nrm: number[] = [];
  const position: number[] = [];
  const uv: number[] = [];
  for (const tri of solids) {
    for (const f of facesOf(tri)) {
      const [nx, ny, nz] = f.n;
      if (nz < -0.5) continue;
      // Walls: level and upright. Roofs: along their longest side, so that the cells follow the building.
      let u: number[];
      if (Math.abs(nz) < 0.7) {
        const l = Math.hypot(nx, ny);
        u = [-ny / l, nx / l, 0];
      } else {
        let best = 0;
        u = [1, 0, 0];
        for (const k of f.tris) {
          for (let a = 0; a < 3; a++) {
            const [p, q] = [k + 3 * a, k + 3 * ((a + 1) % 3)];
            const s = [tri[q] - tri[p], tri[q + 1] - tri[p + 1], tri[q + 2] - tri[p + 2]];
            const l = Math.hypot(s[0], s[1], s[2]);
            if (l > best) { best = l; u = s.map((c) => c / l); }
          }
        }
      }
      const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
      const flat = f.tris.map((k) => [0, 1, 2].map((a): Pt => {
        const p = k + 3 * a;
        return [tri[p] * u[0] + tri[p + 1] * u[1] + tri[p + 2] * u[2], tri[p] * v[0] + tri[p + 1] * v[1] + tri[p + 2] * v[2]];
      }));
      let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const t of flat) for (const [a, b] of t) { u0 = Math.min(u0, a); u1 = Math.max(u1, a); v0 = Math.min(v0, b); v1 = Math.max(v1, b); }
      if (u1 - u0 < 0.02 || v1 - v0 < 0.02) continue;
      const [w, h] = [Math.max(1, Math.round((u1 - u0) / cell)), Math.max(1, Math.round((v1 - v0) / cell))];
      const [su, sv] = [(u1 - u0) / w, (v1 - v0) / h];
      const ids = new Int32Array(w * h).fill(-1);
      const add = (i: number, a: number, b: number) => {
        ids[i] = pos.length / 3;
        pos.push(...[0, 1, 2].map((c) => a * u[c] + b * v[c] + (f.d + FRONT) * f.n[c]));
        nrm.push(nx, ny, nz);
      };
      let any = false;
      for (const [p, q, r] of flat) {
        const det = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
        if (Math.abs(det) < 1e-9) continue;
        const [c0, c1] = [Math.max(0, Math.floor((Math.min(p[0], q[0], r[0]) - u0) / su)), Math.min(w - 1, Math.floor((Math.max(p[0], q[0], r[0]) - u0) / su))];
        const [r0, r1] = [Math.max(0, Math.floor((Math.min(p[1], q[1], r[1]) - v0) / sv)), Math.min(h - 1, Math.floor((Math.max(p[1], q[1], r[1]) - v0) / sv))];
        for (let y = r0; y <= r1; y++) {
          for (let x = c0; x <= c1; x++) {
            if (ids[y * w + x] >= 0) continue;
            const [a, b] = [u0 + (x + 0.5) * su, v0 + (y + 0.5) * sv];
            const s = ((a - p[0]) * (r[1] - p[1]) - (b - p[1]) * (r[0] - p[0])) / det;
            const t = ((q[0] - p[0]) * (b - p[1]) - (q[1] - p[1]) * (a - p[0])) / det;
            if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
            add(y * w + x, a, b);
            any = true;
          }
        }
      }
      if (!any) {
        const [a, b] = [0, 1].map((i) => (flat[0][0][i] + flat[0][1][i] + flat[0][2][i]) / 3);
        add(Math.min(h - 1, Math.floor((b - v0) / sv)) * w + Math.min(w - 1, Math.floor((a - u0) / su)), a, b);
      }
      const at = position.length / 3;
      for (const k of f.tris) for (let i = 0; i < 9; i++) position.push(tri[k + i] + LIFT * f.n[i % 3]);
      tiles.push({
        w, h, ids, x: 0, y: 0,
        put: (x, y) => flat.forEach((t, j) => t.forEach(([a, b], i) => { uv[2 * (at + 3 * j + i)] = x + (a - u0) / su; uv[2 * (at + 3 * j + i) + 1] = y + (b - v0) / sv; })),
      });
    }
  }
  // Rows of pictures, the tallest first, one empty pixel all round each.
  const total = tiles.reduce((s, t) => s + (t.w + 2) * (t.h + 2), 0);
  const W = Math.max(16, ...tiles.map((t) => t.w + 2), Math.ceil(Math.sqrt(total) * 1.1));
  let [x, y, row] = [0, 0, 0];
  for (const t of [...tiles].sort((a, b) => b.h - a.h)) {
    if (x + t.w + 2 > W) { y += row; x = row = 0; }
    [t.x, t.y] = [x + 1, y + 1];
    row = Math.max(row, t.h + 2);
    x += t.w + 2;
  }
  const H = Math.max(1, y + row);
  const texels = new Int32Array(W * H).fill(-1);
  for (const t of tiles) {
    // A cell whose centre is outside the face, and the empty border, borrow the nearest one: no gap along the edges.
    let ids = t.ids;
    for (let pass = 0; pass < 3 && ids.includes(-1); pass++) {
      const next = ids.slice();
      ids.forEach((id, i) => {
        if (id >= 0) return;
        const [c, r] = [i % t.w, Math.floor(i / t.w)];
        for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          if (c + dc >= 0 && c + dc < t.w && r + dr >= 0 && r + dr < t.h && ids[i + dc + dr * t.w] >= 0) { next[i] = ids[i + dc + dr * t.w]; return; }
        }
      });
      ids = next;
    }
    for (let r = -1; r <= t.h; r++) {
      for (let c = -1; c <= t.w; c++) texels[(t.y + r) * W + t.x + c] = ids[Math.min(t.h - 1, Math.max(0, r)) * t.w + Math.min(t.w - 1, Math.max(0, c))];
    }
    t.put(t.x, t.y);
  }
  return {
    pos: Float32Array.from(pos), nrm: Float32Array.from(nrm), cell, texels, w: W, h: H,
    mesh: { position: Float32Array.from(position), uv: Float32Array.from(uv, (c, i) => c / (i % 2 ? H : W)), index: null },
  };
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
export const boxAround = (p: Pt[], m: number): Box => ({
  x0: Math.min(...p.map((q) => q[0])) - m, y0: Math.min(...p.map((q) => q[1])) - m, x1: Math.max(...p.map((q) => q[0])) + m, y1: Math.max(...p.map((q) => q[1])) + m,
});

/** Which way the ground faces, over 5 m: the terrain has one altitude every 2.5 m. */
export function slopeAt(g: Ground | null, x: number, y: number): [number, number, number] {
  if (!g) return [0, 0, 1];
  const [gx, gy] = [(groundAt(g, [x + 2.5, y]) - groundAt(g, [x - 2.5, y])) / 5, (groundAt(g, [x, y + 2.5]) - groundAt(g, [x, y - 2.5])) / 5];
  const l = Math.hypot(gx, gy, 1);
  return [-gx / l, -gy / l, 1 / l];
}

/** The ground around the parcel. `up`: height of the readings above it. */
export function groundReceivers(b: Box, ground: Ground | null, flatZ: number, cell: number, up = 0.1): Receivers {
  const [w, h] = [Math.ceil((b.x1 - b.x0) / cell), Math.ceil((b.y1 - b.y0) / cell)];
  const z = (x: number, y: number) => (ground ? groundAt(ground, [x, y]) : flatZ);
  const pos = new Float32Array(3 * w * h);
  const nrm = new Float32Array(3 * w * h);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = 3 * (r * w + c);
      const [x, y] = [b.x0 + (c + 0.5) * cell, b.y0 + (r + 0.5) * cell];
      pos.set([x, y, z(x, y) + up], i);
      nrm.set(slopeAt(ground, x, y), i);
    }
  }
  const position = new Float32Array(3 * (w + 1) * (h + 1));
  const uv = new Float32Array(2 * (w + 1) * (h + 1));
  const index = new Uint32Array(6 * w * h);
  for (let r = 0; r <= h; r++) {
    for (let c = 0; c <= w; c++) {
      const i = r * (w + 1) + c;
      const [x, y] = [b.x0 + c * cell, b.y0 + r * cell];
      position.set([x, y, z(x, y) + 0.12], 3 * i);
      uv.set([c / w, r / h], 2 * i);
      if (c < w && r < h) index.set([i, i + 1, i + w + 2, i, i + w + 2, i + w + 1], 6 * (r * w + c));
    }
  }
  return { pos, nrm, cell, texels: Int32Array.from({ length: w * h }, (_, i) => i), w, h, mesh: { position, uv, index } };
}
