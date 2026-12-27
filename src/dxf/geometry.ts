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

/** Contour lines at whole altitudes. Each cell is cut in two triangles, so a line never has to choose its way. */
export function contours(g: Ground, step: number): Contour[] {
  const { n } = g;
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of g.z) {
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  const out: Contour[] = [];
  for (let z = Math.ceil(lo / step) * step; z <= hi; z += step) {
    const at = new Map<string, Pt>();
    const links = new Map<string, string[]>();
    const above = (k: number) => g.z[k] >= z;
    /** Where the line crosses the segment between two samples, named by the pair. */
    const cut = (a: number, b: number): string => {
      const [p, q] = a < b ? [a, b] : [b, a];
      const key = `${p}/${q}`;
      if (!at.has(key)) {
        const t = (z - g.z[p]) / (g.z[q] - g.z[p]);
        const [A, B] = [p, q].map((k) => samplePoint(g, Math.floor(k / n), k % n));
        at.set(key, [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]);
      }
      return key;
    };
    const link = (a: string, b: string) => {
      links.set(a, [...(links.get(a) ?? []), b]);
      links.set(b, [...(links.get(b) ?? []), a]);
    };
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const k = r * n + c;
        for (const t of [[k, k + 1, k + n], [k + 1, k + n + 1, k + n]]) {
          const cuts = [[0, 1], [1, 2], [2, 0]].filter(([i, j]) => above(t[i]) !== above(t[j])).map(([i, j]) => cut(t[i], t[j]));
          if (cuts.length === 2) link(cuts[0], cuts[1]);
        }
      }
    }
    const seen = new Set<string>();
    const walk = (from: string, closed: boolean) => {
      const pts: Pt[] = [];
      for (let k: string | undefined = from; k && !seen.has(k); k = links.get(k)!.find((o) => !seen.has(o))) {
        seen.add(k);
        const p = at.get(k)!;
        const last = pts[pts.length - 1];
        if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.001) pts.push(p);
      }
      if (pts.length > (closed ? 2 : 1)) out.push({ z, pts, closed });
    };
    // Lines that end at the edge of the terrain first, then the loops.
    for (const [k, l] of links) if (l.length === 1 && !seen.has(k)) walk(k, false);
    for (const k of links.keys()) if (!seen.has(k)) walk(k, true);
  }
  return out;
}
