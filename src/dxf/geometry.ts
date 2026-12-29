/** Shapes of the DXF file: closed volumes, contour lines, and where to write on a plan. */

import { ShapeUtils, Vector2 } from 'three';
import { signedArea, type Pt } from '../volume/frame';
import type { Ground } from '../volume/site3d';
import type { P3 } from './writer';

/** Points in the middle of a straight wall: the roof's triangles would skip them and leave the volume open. */
export function corners(r: Pt[]): Pt[] {
  let out = r;
  for (let i = 0; i < out.length && out.length > 3; ) {
    const a = out[(i + out.length - 1) % out.length];
    const b = out[i];
    const c = out[(i + 1) % out.length];
    const off = Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / (Math.hypot(c[0] - a[0], c[1] - a[1]) || 1);
    if (off < 1e-4) {
      out = out.filter((_, k) => k !== i);
      i = Math.max(0, i - 1);
    } else i++;
  }
  return out;
}

/** How far a corner is from the inside of a segment; Infinity beyond its ends. */
function offEdge(p: Pt, a: Pt, b: Pt): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(dx, dy);
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len;
  return t > 1e-3 && t < len - 1e-3 ? Math.abs(dx * (p[1] - a[1]) - dy * (p[0] - a[0])) / len : Infinity;
}

/**
 * Courtyards in line give triangles without thickness, or triangles whose long side
 * passes over a corner. Both leave a seam that a CAD program reports as an open
 * volume: the flat ones go, and the triangle beside them is cut at the corner.
 */
function stitch(flat: Pt[], after: number[], roof: number[][]): number[][] {
  const thin = ([a, b, c]: number[]) => Math.min(offEdge(flat[a], flat[b], flat[c]), offEdge(flat[b], flat[c], flat[a]), offEdge(flat[c], flat[a], flat[b])) < 1e-4;
  const todo = roof.filter((t) => !thin(t));
  const used = new Set(todo.flatMap(([a, b, c]) => [`${a}/${b}`, `${b}/${c}`, `${c}/${a}`]));
  const out: number[][] = [];
  for (let t = todo.pop(); t; t = todo.pop()) {
    let cut = false;
    for (let i = 0; i < 3 && !cut; i++) {
      const [a, b, c] = [t[i], t[(i + 1) % 3], t[(i + 2) % 3]];
      if (after[a] === b || used.has(`${b}/${a}`)) continue;
      const m = flat.findIndex((p, k) => k !== a && k !== b && k !== c && offEdge(p, flat[a], flat[b]) < 1e-4);
      if (m < 0) continue;
      used.delete(`${a}/${b}`);
      for (const e of [`${a}/${m}`, `${m}/${b}`, `${m}/${c}`, `${c}/${m}`]) used.add(e);
      todo.push([a, m, c], [m, b, c]);
      cut = true;
    }
    if (!cut) out.push(t);
  }
  return out;
}

/**
 * A closed volume, faces turned outwards. Outline counter-clockwise, courtyards
 * clockwise. Edges between two triangles of a roof are marked hidden (~index).
 */
export function solid(outline: Pt[], holes: Pt[][], z0: number, z1: number): { pts: P3[]; faces: number[][] } {
  const rings = [outline, ...holes].map(corners);
  const flat = rings.flat();
  const n = flat.length;
  const after: number[] = [];
  for (const r of rings) {
    const start = after.length;
    r.forEach((_, i) => after.push(start + ((i + 1) % r.length)));
  }
  const walls = after.map((j, i) => [i, j, n + j, n + i]);
  const v2 = (r: Pt[]) => r.map(([x, y]) => new Vector2(x, y));
  const roof = ShapeUtils.triangulateShape(v2(rings[0]), rings.slice(1).map(v2)).map((t) => (signedArea(t.map((k) => flat[k])) < 0 ? [t[0], t[2], t[1]] : [...t]));
  const caps = stitch(flat, after, roof).flatMap((up) => {
    const wall = (a: number, b: number) => after[a] === b || after[b] === a;
    const mark = (f: number[], shift: number) => f.map((a, i) => (wall(a, f[(i + 1) % 3]) ? a + shift : ~(a + shift)));
    return [mark(up, n), mark([up[0], up[2], up[1]], 0)];
  });
  return { pts: [...flat.map(([x, y]): P3 => [x, y, z0]), ...flat.map(([x, y]): P3 => [x, y, z1])], faces: [...walls, ...caps] };
}

/** A point well inside a shape, courtyards excluded: middle of its widest horizontal slice. */
export function labelPoint(rings: Pt[][]): Pt {
  const ys = rings[0].map((p) => p[1]);
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  let best = { w: 0, p: rings[0][0] };
  for (let k = 1; k < 16; k++) {
    const y = y0 + ((y1 - y0) * k) / 16;
    const xs = rings.flatMap((r) => r.flatMap((a, i) => {
      const b = r[(i + 1) % r.length];
      return a[1] > y !== b[1] > y ? [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : [];
    })).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best.w) best = { w: xs[i + 1] - xs[i], p: [(xs[i] + xs[i + 1]) / 2, y] };
  }
  return best.p;
}

/** Position of a terrain sample: row 0 = north, column 0 = west. */
export const samplePoint = (g: Ground, row: number, col: number): Pt => {
  const step = (2 * g.half) / (g.n - 1);
  return [col * step - g.half, g.half - row * step];
};

export interface Contour {
  z: number;
  pts: Pt[];
  closed: boolean;
}

/** Metres between contour lines: 1 m, or more where there would be over 40 of them. */
export function contourStep(g: Ground): number {
  const range = g.z.reduce((m, v) => Math.max(m, v), -Infinity) - g.z.reduce((m, v) => Math.min(m, v), Infinity);
  return [1, 2, 5, 10, 20].find((s) => range / s <= 40) ?? 50;
}

/** Altitudes at the corners of nx × ny cells, from the north-west. `skip`: cells left to another grid. */
interface Grid { x0: number; y1: number; step: number; nx: number; ny: number; z: Float32Array; skip?: (c: number, r: number) => boolean }

/** Each cell is cut in two triangles, so a line never has to choose its way. */
function trace({ x0, y1, step: wide, nx, ny, z: all, skip }: Grid, step: number): Contour[] {
  const w = nx + 1;
  const size = w * (ny + 1);
  const levels = new Map<number, { at: Map<number, Pt>; links: Map<number, number[]> }>();
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    if (skip?.(c, r)) continue;
    const k = r * w + c;
    const [a, b, d, e] = [all[k], all[k + 1], all[k + w], all[k + w + 1]];
    const last = Math.floor(Math.max(a, b, d, e) / step);
    for (let i = Math.floor(Math.min(a, b, d, e) / step) + 1; i <= last; i++) {
      const z = i * step;
      let l = levels.get(i);
      if (!l) levels.set(i, (l = { at: new Map(), links: new Map() }));
      const { at, links } = l;
      /** Where the line crosses the segment between two samples, named by the pair. */
      const cut = (m: number, n: number): number => {
        const [p, q] = m < n ? [m, n] : [n, m];
        const key = p * size + q;
        if (!at.has(key)) {
          const t = (z - all[p]) / (all[q] - all[p]);
          const [px, py, qx, qy] = [x0 + (p % w) * wide, y1 - Math.floor(p / w) * wide, x0 + (q % w) * wide, y1 - Math.floor(q / w) * wide];
          at.set(key, [px + t * (qx - px), py + t * (qy - py)]);
        }
        return key;
      };
      const link = (m: number, n: number) => { const had = links.get(m); if (had) had.push(n); else links.set(m, [n]); };
      for (const [p, q, s] of [[k, k + 1, k + w], [k + 1, k + w + 1, k + w]]) {
        const [u, v, x] = [all[p] >= z, all[q] >= z, all[s] >= z];
        if (u === v && v === x) continue;
        const [m, n] = u === v ? [cut(q, s), cut(s, p)] : v === x ? [cut(p, q), cut(s, p)] : [cut(p, q), cut(q, s)];
        link(m, n);
        link(n, m);
      }
    }
  }
  const out: Contour[] = [];
  for (const [i, { at, links }] of [...levels].sort((a, b) => a[0] - b[0])) {
    const seen = new Set<number>();
    const walk = (from: number, closed: boolean) => {
      const pts: Pt[] = [];
      for (let k: number | undefined = from; k !== undefined && !seen.has(k); k = links.get(k)!.find((o) => !seen.has(o))) {
        seen.add(k);
        const p = at.get(k)!;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.001) pts.push(p);
      }
      if (pts.length > (closed ? 2 : 1)) out.push({ z: i * step, pts, closed });
    };
    // Lines that end at the edge of the grid first, then the loops.
    for (const [k, l] of links) if (l.length === 1 && !seen.has(k)) walk(k, false);
    for (const k of links.keys()) if (!seen.has(k)) walk(k, true);
  }
  return out;
}

/** Lines of two grids that meet at their common edge become one again. */
function joined(lines: Contour[]): Contour[] {
  const out = lines.filter((l) => l.closed);
  const open = lines.filter((l) => !l.closed);
  const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 0.005 && Math.abs(a[1] - b[1]) < 0.005;
  while (open.length) {
    let l = open.pop()!;
    for (let i = 0; i < open.length; i++) {
      const o = open[i];
      if (o.z !== l.z) continue;
      const end = l.pts[l.pts.length - 1];
      const [first, last] = [o.pts[0], o.pts[o.pts.length - 1]];
      const pts = same(end, first) ? [...l.pts, ...o.pts.slice(1)] : same(end, last) ? [...l.pts, ...o.pts.slice(0, -1).reverse()]
        : same(l.pts[0], last) ? [...o.pts, ...l.pts.slice(1)] : same(l.pts[0], first) ? [...o.pts.slice(1).reverse(), ...l.pts] : null;
      if (!pts) continue;
      l = { ...l, pts };
      open.splice(i, 1);
      i = -1;
    }
    if (l.pts.length > 3 && same(l.pts[0], l.pts[l.pts.length - 1])) out.push({ ...l, pts: l.pts.slice(0, -1), closed: true });
    else out.push(l);
  }
  return out.sort((a, b) => a.z - b.z);
}

/** The parts of lines inside rings (courtyards count as outside), or outside them. */
export function clipLines(lines: Contour[], rings: Pt[][], keep: 'inside' | 'outside'): Contour[] {
  const all = rings.flat();
  const [x0, x1, y0, y1] = [Math.min(...all.map((p) => p[0])), Math.max(...all.map((p) => p[0])), Math.min(...all.map((p) => p[1])), Math.max(...all.map((p) => p[1]))];
  const sides = rings.flatMap((r) => r.map((a, i): [Pt, Pt] => [a, r[(i + 1) % r.length]]));
  const within = (p: Pt) => { let odd = false; for (const [a, b] of sides) if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; return odd; };
  const wanted = keep === 'inside';
  return lines.flatMap((l): Contour[] => {
    if (l.pts.every((p) => p[0] < x0) || l.pts.every((p) => p[0] > x1) || l.pts.every((p) => p[1] < y0) || l.pts.every((p) => p[1] > y1)) return wanted ? [] : [l];
    const pts = l.closed ? [...l.pts, l.pts[0]] : l.pts;
    const out: Pt[][] = [];
    let now: Pt[] | null = null;
    let cuts = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const ts = [0, 1];
      if (Math.max(a[0], b[0]) >= x0 && Math.min(a[0], b[0]) <= x1 && Math.max(a[1], b[1]) >= y0 && Math.min(a[1], b[1]) <= y1) for (const [p, q] of sides) {
        const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-12) continue;
        const [t, u] = [((p[0] - a[0]) * ey - (p[1] - a[1]) * ex) / det, ((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / det];
        if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) ts.push(t);
      }
      cuts += ts.length - 2;
      ts.sort((m, n) => m - n);
      const at = (t: number): Pt => (t === 0 ? a : t === 1 ? b : [a[0] + t * dx, a[1] + t * dy]);
      for (let k = 0; k + 1 < ts.length; k++) {
        if (within(at((ts[k] + ts[k + 1]) / 2)) !== wanted) { now = null; continue; }
        if (!now) out.push((now = [at(ts[k])]));
        now.push(at(ts[k + 1]));
      }
    }
    if (!cuts) return out.length ? [l] : [];
    // A loop cut elsewhere than where it was begun: its first and last pieces are one.
    const [first, last] = [out[0], out[out.length - 1]];
    if (l.closed && out.length > 1 && first[0] === last[last.length - 1]) { out.pop(); out[0] = [...last, ...first.slice(1)]; }
    return out.map((p) => ({ z: l.z, pts: p, closed: false }));
  });
}

const known = new WeakMap<Float32Array, { step: number; lines: Contour[] }>();
/** The ground as IGN measured it, the parcel finer when it was asked for. Kept: a volume that slides does not change it. */
function natural(g: Ground, step: number): Contour[] {
  const fine = g.patches?.find((p) => !p.on);
  const key = fine?.z ?? g.z;
  const had = known.get(key);
  if (had?.step === step) return had.lines;
  const wide = (2 * g.half) / (g.n - 1);
  const all: Grid = { x0: -g.half, y1: g.half, step: wide, nx: g.n - 1, ny: g.n - 1, z: g.z };
  let lines: Contour[];
  if (!fine) lines = trace(all, step);
  else {
    const [c0, r0] = [Math.round((fine.x0 + g.half) / wide), Math.round((g.half - fine.y1) / wide)];
    const [c1, r1] = [c0 + Math.round((fine.nx * fine.step) / wide), r0 + Math.round((fine.ny * fine.step) / wide)];
    // At half a metre, the measure trembles: a ring you could step over is no relief.
    const small = (l: Contour) => l.closed && l.pts.reduce((s, p, i) => s + Math.hypot(p[0] - l.pts[(i + 1) % l.pts.length][0], p[1] - l.pts[(i + 1) % l.pts.length][1]), 0) < 4;
    lines = joined([...trace({ ...all, skip: (c, r) => c >= c0 && c < c1 && r >= r0 && r < r1 }, step), ...trace(fine, step).filter((l) => !small(l))]);
  }
  known.set(key, { step, lines });
  return lines;
}
/** Contour lines at whole altitudes. Where the ground is worked, those of the finished one: they stop at the limit when a wall stands there. */
export function contours(g: Ground, step: number): Contour[] {
  let out = natural(g, step);
  for (const p of g.patches ?? []) if (p.on) {
    const { share, land } = p.on;
    out = [...clipLines(out, land, 'outside'), ...clipLines(trace({ ...p, skip: (c, r) => share[r * p.nx + c] === 0 }, step), land, 'inside')];
  }
  return out;
}
