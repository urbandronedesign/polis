/**
 * The worked piece of ground apart from the rest: what surrounds the parcel is looked at once and kept, the parcel's own ground is
 * looked at in each state, as it was and as it becomes. Used by the ground maps and by src/analysis/facades/world.ts. Pure.
 */

import { groundAt, groundNear, type Ground, type Patch } from '../volume/site3d';

/** Under this much the ground hides nothing (m): the noise of the survey. */
const LEAST = 0.15;

export interface Worked {
  /** The whole ground once the earth is moved. */
  ground: Ground;
  /** The piece of land: what was noted without it stays right while it is the same. */
  key: string;
  on: (x: number, y: number) => boolean;
  box: Box;
  /** Highest points of the piece. */
  before: number;
  after: number;
  /** Steepest way up (tangent) under which this ground can hide anything from a point: before, and once the earth is moved. */
  ceiling: (x: number, y: number, z: number) => [number, number];
  /** Where the earth really moves; null when it does not. */
  moved: { box: Box; high: number; /** The finished altitude; NaN where nothing moves. */ at: (x: number, y: number) => number } | null;
}
/** West, east, south, north. */
type Box = [number, number, number, number];

export function workedOf(natural: Ground, p: Patch): Worked {
  const { share, land } = p.on!;
  const { nx, ny, step, x0, y1, z } = p;
  const w = nx + 1;
  const sides = land.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]] as const));
  const all = land.flat();
  const top = (l: Float32Array, k: number) => Math.max(l[k], l[k + 1], l[k + w], l[k + w + 1]);
  const own = (l: Float32Array) => share.reduce((m, s, i) => (s ? Math.max(m, top(l, i + Math.floor(i / nx))) : m), -Infinity);
  const under = Float32Array.from(z, (_, i) => groundAt(natural, [x0 + (i % w) * step, y1 - Math.floor(i / w) * step]));
  const other = Uint8Array.from(z, (v, i) => +(Math.abs(v - under[i]) > 0.01));
  const live = new Uint8Array(nx * ny);
  let [high, c0, c1, r0, r1] = [-Infinity, nx, -1, ny, -1];
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const [i, k] = [r * nx + c, r * w + c];
    if (!share[i] || !(other[k] || other[k + 1] || other[k + w] || other[k + w + 1])) continue;
    live[i] = 1;
    high = Math.max(high, top(z, k));
    [c0, c1, r0, r1] = [Math.min(c0, c), Math.max(c1, c), Math.min(r0, r), Math.max(r1, r)];
  }
  // Highest points of squares of 8 cells: natural, finished, and finished where it moves.
  const parts: number[] = [];
  for (let r = 0; r < ny; r += 8) for (let c = 0; c < nx; c += 8) {
    const m = [-Infinity, -Infinity, -Infinity];
    for (let q = r; q < Math.min(ny, r + 8); q++) for (let e = c; e < Math.min(nx, c + 8); e++) {
      const i = q * nx + e;
      if (!share[i]) continue;
      m[0] = Math.max(m[0], top(under, q * w + e));
      m[1] = Math.max(m[1], top(z, q * w + e));
      if (live[i]) m[2] = Math.max(m[2], top(z, q * w + e));
    }
    if (m[1] > -Infinity) parts.push(x0 + c * step, x0 + Math.min(nx, c + 8) * step, y1 - Math.min(ny, r + 8) * step, y1 - r * step, ...m);
  }
  const within = (s: number, x: number, y: number): boolean => {
    if (s <= 0 || s >= 1 - 1e-6) return s > 0;
    let odd = false;
    for (const [a, b] of sides) if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
    return odd;
  };
  return {
    ground: { ...natural, patches: [...(natural.patches ?? []), p] }, key: JSON.stringify(land),
    on(x, y) {
      const [c, r] = [Math.floor((x - x0) / step), Math.floor((y1 - y) / step)];
      return c >= 0 && r >= 0 && c < nx && r < ny && within(share[r * nx + c], x, y);
    },
    box: [Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0])), Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))],
    before: own(under), after: own(z),
    ceiling(x, y, h) {
      let [a, b] = [-Infinity, -Infinity];
      for (let k = 0; k < parts.length; k += 7) {
        const d = Math.hypot(Math.max(parts[k] - x, 0, x - parts[k + 1]), Math.max(parts[k + 2] - y, 0, y - parts[k + 3]));
        const up = (v: number, least: number) => (v - h - LEAST > 0 ? (v - h - LEAST) / Math.max(least, d) : 0);
        // Read from 3 m on, and from 0.4 m where the earth moves. A ray going down meets the ground at any distance.
        a = Math.max(a, up(parts[k + 4], 3));
        b = Math.max(b, up(parts[k + 5], 3), up(parts[k + 6], 0.4));
      }
      return [a, b];
    },
    moved: c1 < 0 ? null : {
      box: [x0 + c0 * step, x0 + (c1 + 1) * step, y1 - (r1 + 1) * step, y1 - r0 * step], high,
      at(x, y) {
        const [u, v] = [(x - x0) / step, (y1 - y) / step];
        const [c, r] = [Math.floor(u), Math.floor(v)];
        if (c < 0 || r < 0 || c >= nx || r >= ny || !live[r * nx + c] || !within(share[r * nx + c], x, y)) return NaN;
        const [k, s, t] = [r * w + c, u - c, v - r];
        return (z[k] * (1 - s) + z[k + 1] * s) * (1 - t) + (z[k + w] * (1 - s) + z[k + w + 1] * s) * t;
      },
    },
  };
}

const cut = { from: 0, to: 0 };
/** The part of a ray over a box; false when it never is. */
function over(b: Box, ox: number, oy: number, ux: number, uy: number, to: number): boolean {
  let from = 0;
  if (Math.abs(ux) < 1e-9) { if (ox < b[0] || ox > b[1]) return false; } else {
    const [s, t] = [(b[0] - ox) / ux, (b[1] - ox) / ux];
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
  }
  if (Math.abs(uy) < 1e-9) { if (oy < b[2] || oy > b[3]) return false; } else {
    const [s, t] = [(b[2] - oy) / uy, (b[3] - oy) / uy];
    from = Math.max(from, Math.min(s, t));
    to = Math.min(to, Math.max(s, t));
  }
  cut.from = from;
  cut.to = to;
  return from < to;
}

/**
 * Is the worked piece of ground in the way, as it was or as it becomes? Both states are read at the same points, those read when
 * nothing is worked: the empty parcel does not change with the building, and relief that was there already counts the same twice.
 * What the earthworks add is then read more closely, banks and walls being near and steep. `was`: height of the same point before.
 */
export function earthHides(w: Worked, natural: Ground, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, after: boolean, was = oz): boolean {
  const flat = Math.sqrt(dx * dx + dy * dy);
  if (flat < 1e-6) return false;
  const rise = dz / flat;
  const [ux, uy] = [dx / flat, dy / flat];
  const g = after ? w.ground : natural;
  if (over(w.box, ox, oy, ux, uy, ((after ? w.after : w.before) - oz) / Math.max(rise, 1e-6))) {
    const { from, to } = cut;
    for (let t = 3; t < to; t += t < 40 ? 2.5 : 6) {
      if (t < from) continue;
      const [x, y] = [ox + ux * t, oy + uy * t];
      if (w.on(x, y) && groundNear(g, x, y) > oz + rise * t + LEAST) return true;
    }
  }
  const m = w.moved;
  if (!after || !m || !over(m.box, ox, oy, ux, uy, (m.high - oz) / Math.max(rise, 1e-6))) return false;
  const { from, to } = cut;
  for (let t = Math.max(0.4, from); t < to; t += t < 8 ? 0.4 : t < 30 ? 1 : 2) {
    const [x, y] = [ox + ux * t, oy + uy * t];
    // What already hid as much before is not the doing of the earthworks.
    if (m.at(x, y) > oz + rise * t + LEAST && !(groundAt(natural, [x, y]) > was + rise * t + LEAST)) return true;
  }
  return false;
}

const seen = new WeakMap<Float32Array, string>();
/** Two finished grounds with the same key are the same: for what is kept until something changes. '' when the earth is left as it is. */
export function earthKey(finished: Ground | null | undefined): string {
  const p = finished?.patches?.at(-1);
  if (!p?.on) return '';
  let key = seen.get(p.z);
  if (!key) {
    let h = 0x811c9dc5;
    for (const v of new Uint32Array(p.z.buffer, p.z.byteOffset, p.z.length)) h = Math.imul(h ^ v ^ (v >>> 16), 0x01000193);
    seen.set(p.z, (key = `${p.nx}x${p.ny} ${(h >>> 0).toString(36)} ${p.on.land.flat().length}`));
  }
  return key;
}
