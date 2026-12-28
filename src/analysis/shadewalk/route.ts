/** The walk itself: the shortest way along the streets from the parcel to a place, cut in equal pieces. Pure. */

import type { Pt } from '../../volume/frame';
import type { Net } from '../access/network';

const long = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const lengthOf = (l: Pt[]): number => l.reduce((s, p, i) => s + (i ? long(l[i - 1], p) : 0), 0);
/** Same rule as access/network.ts: two ends within 20 cm are the same junction. */
const key = (p: Pt): string => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`;

/** The part of a line between two distances from its start; turned round when `to` comes before `from`. */
export function part(line: Pt[], from: number, to: number): Pt[] {
  const [a, b] = [Math.min(from, to), Math.max(from, to)];
  const out: Pt[] = [];
  let s = 0;
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1], line[i]];
    const l = long(p, q);
    const at = (d: number): Pt => { const t = l ? Math.max(0, Math.min(1, (d - s) / l)) : 0; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    if (s + l >= a && s <= b) {
      if (!out.length) out.push(at(a));
      out.push(at(b));
    }
    s += l;
  }
  return from <= to ? out : out.reverse();
}

export interface Path { pts: Pt[]; /** Metres along the streets. */ m: number; /** Straight metres left between the street and the place; not in `pts`. */ off: number }

/** Null when no street links the place to the parcel. */
export function pathTo(net: Net, place: Pt, most = 80): Path | null {
  const x = net.snap(place, most);
  if (!x || !Number.isFinite(net.to(x))) return null;
  const { ways, ends, lengths, start } = net;
  const done = (parts: Pt[][]): Path => {
    const pts = parts.flat().filter((p, i, all) => !i || long(all[i - 1], p) > 0.01);
    return { pts, m: lengthOf(pts), off: x.off };
  };
  const viaFirst = ends[x.way][0] + x.s;
  const viaLast = ends[x.way][1] + lengths[x.way] - x.s;
  if (x.way === start.way && Math.abs(x.s - start.s) <= Math.min(viaFirst, viaLast)) return done([part(ways[x.way].line, start.s, x.s)]);

  const links = new Map<string, [number, 0 | 1][]>();
  ways.forEach(({ line }, w) => ([0, 1] as const).forEach((e) => {
    const k = key(e ? line[line.length - 1] : line[0]);
    const l = links.get(k);
    if (l) l.push([w, e]); else links.set(k, [[w, e]]);
  }));

  // Back from the place to the parcel: each step takes the street that explains the distance of the junction.
  const parts: Pt[][] = [];
  let end: 0 | 1 = viaFirst <= viaLast ? 0 : 1;
  parts.push(part(ways[x.way].line, end ? lengths[x.way] : 0, x.s));
  let left = ends[x.way][end];
  let at = key(end ? ways[x.way].line[ways[x.way].line.length - 1] : ways[x.way].line[0]);
  const seen = new Set<string>();
  while (!seen.has(at)) {
    seen.add(at);
    const here = links.get(at) ?? [];
    const first = here.find(([w, e]) => w === start.way && Math.abs((e ? lengths[w] - start.s : start.s) - left) < 1e-6);
    if (first) {
      parts.push(part(ways[start.way].line, start.s, first[1] ? lengths[start.way] : 0));
      return done(parts.reverse());
    }
    const step = here.find(([w, e]) => {
      const other = ways[w].line[e ? 0 : ways[w].line.length - 1];
      return !seen.has(key(other)) && Math.abs(ends[w][e ? 0 : 1] + lengths[w] - left) < 1e-6;
    });
    if (!step) return null;
    const [w, e] = step;
    end = e ? 0 : 1;
    parts.push(part(ways[w].line, end ? lengths[w] : 0, e ? lengths[w] : 0));
    left = ends[w][end];
    at = key(end ? ways[w].line[ways[w].line.length - 1] : ways[w].line[0]);
  }
  return null;
}

/** Equal pieces of about `step` metres, so that counting pieces is measuring length. */
export interface Piece { pts: Pt[]; mid: Pt }
export function pieces(path: Pt[], step = 5): Piece[] {
  const all = lengthOf(path);
  const n = Math.max(1, Math.round(all / step));
  return all < 0.5 ? [] : Array.from({ length: n }, (_, i) => {
    const pts = part(path, (all * i) / n, (all * (i + 1)) / n);
    return { pts, mid: part(path, (all * (i + 0.5)) / n, (all * (i + 0.5)) / n)[0] };
  });
}
