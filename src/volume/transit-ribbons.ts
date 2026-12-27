/**
 * Lines as ribbons on the ground, side by side where they share a street. Pure.
 * All buses of one street make a single ribbon: forty official colours side by side cannot be read.
 */

import { pieces } from '../context/themes/transports/draw';
import type { Pt } from './frame';
import { BOX, REACH, type Route } from './transit-data';

const STEP = 8;
/** Drawings of one street or tunnel are never exactly the same: closer than this, they are one (m). */
const SAME_BUS = 14;
const SAME_RAIL = 25;
const BESIDE = 14;
const GAP = 1.5;

/** Every `STEP` metres, ends included. */
export function resample(line: Pt[], step = STEP): Pt[] {
  const out: Pt[] = line.length ? [line[0]] : [];
  let left = step;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let at = left;
    for (; at <= len; at += step) out.push([a[0] + ((b[0] - a[0]) * at) / len, a[1] + ((b[1] - a[1]) * at) / len]);
    left = at - len;
  }
  const end = line[line.length - 1];
  const last = out[out.length - 1];
  if (last && Math.hypot(end[0] - last[0], end[1] - last[1]) > step / 4) out.push(end);
  return out;
}

interface Sample { p: Pt; t: Pt; route: number; piece: number; i: number; kept: boolean }

/** One continuous ribbon. `parts[i]`: ribbons side by side at point i, in a fixed order; each lists the lines it adds up. */
export interface Strand { bus: boolean; pts: Pt[]; own: number[]; parts: string[][][]; flip: boolean[] }

const cell = (v: number): number => Math.floor(v / 30);

export function strands(routes: Route[]): Strand[] {
  const all: Sample[][] = [];
  const grid = new Map<string, Sample[]>();
  routes.forEach((r, route) => {
    // Night buses run on lines of their own, not drawn, like on the maps.
    if (r.night) return;
    for (const whole of r.pieces) {
      for (const part of pieces(whole, BOX)) {
        const pts = resample(part);
        let run: Sample[] = [];
        pts.forEach((p, i) => {
          const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          if (Math.hypot(...p) > REACH) { run = []; return; }
          if (!run.length) all.push(run);
          run.push({ p, t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], route, piece: all.length, i, kept: false });
        });
      }
    }
  });
  for (const s of all.flat()) {
    const k = `${cell(s.p[0])},${cell(s.p[1])}`;
    const list = grid.get(k);
    if (list) list.push(s);
    else grid.set(k, [s]);
  }
  /** Samples of other passages in the same street, going the same way or back. */
  const near = (s: Sample, most: number): Sample[] => {
    const out: Sample[] = [];
    const [cx, cy] = [cell(s.p[0]), cell(s.p[1])];
    for (let x = cx - 1; x <= cx + 1; x++) {
      for (let y = cy - 1; y <= cy + 1; y++) {
        for (const o of grid.get(`${x},${y}`) ?? []) {
          const d = [o.p[0] - s.p[0], o.p[1] - s.p[1]];
          if (Math.abs(d[0] * s.t[1] - d[1] * s.t[0]) <= most && Math.abs(d[0] * s.t[0] + d[1] * s.t[1]) <= STEP * 0.75
            && Math.abs(o.t[0] * s.t[0] + o.t[1] * s.t[1]) > 0.9) out.push(o);
        }
      }
    }
    return out;
  };
  const isBus = (s: Sample) => routes[s.route].mode === 'bus';
  const out: Strand[] = [];
  for (const run of all) {
    const bus = isBus(run[0]);
    for (const s of run) {
      s.kept = !near(s, bus ? SAME_BUS : SAME_RAIL).some((o) => o.kept && (bus ? isBus(o) : o.route === s.route) && !(o.piece === s.piece && Math.abs(o.i - s.i) < 6));
    }
  }
  for (const run of all) {
    const bus = isBus(run[0]);
    for (let i = 0; i < run.length; i++) {
      if (!run[i].kept) continue;
      let j = i;
      while (run[j + 1]?.kept) j++;
      // One step further at each end, to touch the ribbon that takes over.
      const part = run.slice(Math.max(0, i - 1), j + 2);
      i = j;
      if (part.length < 3 && run.length >= 3) continue;
      if (part.length < 2) continue;
      const strand: Strand = { bus, pts: part.map((s) => s.p), own: [], parts: [], flip: [] };
      for (const s of part) {
        const rails = new Set<number>();
        const buses = new Set<number>();
        for (const o of near(s, BESIDE)) (isBus(o) ? buses : rails).add(o.route);
        (bus ? buses : rails).add(s.route);
        const order = [...rails].sort((a, b) => a - b);
        strand.parts.push([...order.map((r) => [routes[r].key]), ...(buses.size ? [[...buses].map((r) => routes[r].key)] : [])]);
        strand.own.push(bus ? order.length : order.indexOf(s.route));
        // Two lines drawn in opposite directions must agree on which side comes first.
        strand.flip.push(s.t[0] + 0.3 * s.t[1] < 0);
      }
      out.push(strand);
    }
  }
  return out;
}

/** Moving average over a few points, so that a ribbon widens and shifts gently. */
export const smooth = (v: number[], reach = 3): number[] => v.map((_, i) => {
  const part = v.slice(Math.max(0, i - reach), i + reach + 1);
  return part.reduce((a, b) => a + b, 0) / part.length;
});

export interface Ribbon { bus: boolean; key: string; pts: Pt[]; width: number[]; shift: number[] }

/** Widths and sideways shifts (positive to the left of the drawing direction), in metres. */
export function lay(s: Strand, width: (key: string) => number): Ribbon {
  const w: number[] = [];
  const shift: number[] = [];
  s.parts.forEach((parts, i) => {
    const sizes = parts.map((keys) => keys.reduce((a, k) => a + width(k), 0));
    const total = sizes.reduce((a, b) => a + b, 0) + GAP * (sizes.length - 1);
    const before = sizes.slice(0, s.own[i]).reduce((a, b) => a + b + GAP, 0);
    w.push(sizes[s.own[i]]);
    shift.push((total / 2 - before - sizes[s.own[i]] / 2) * (s.flip[i] ? -1 : 1));
  });
  return { bus: s.bus, key: s.bus ? 'bus' : s.parts[0][s.own[0]][0], pts: s.pts, width: smooth(w), shift: smooth(shift) };
}

/** Left and right edges; `more` widens on each side, for the outline. */
export function edges(r: Ribbon, more = 0): [Pt, Pt][] {
  return r.pts.map((p, i) => {
    const [a, b] = [r.pts[Math.max(0, i - 1)], r.pts[Math.min(r.pts.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const n: Pt = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    const h = r.width[i] / 2 + more;
    return [[p[0] + n[0] * (r.shift[i] + h), p[1] + n[1] * (r.shift[i] + h)], [p[0] + n[0] * (r.shift[i] - h), p[1] + n[1] * (r.shift[i] - h)]];
  });
}
