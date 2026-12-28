/** The way itself, along the streets: access/network.ts keeps only the distances. Pure. */

import type { Pt } from '../../volume/frame';
import type { Net, Snap } from '../access/network';

/** The same rule as access/network.ts: two ends within 20 cm are one crossing. */
const key = (p: Pt): string => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`;

/** Points of a way between two distances from its start, in the order of the walk. */
function piece(line: Pt[], from: number, to: number): Pt[] {
  const [lo, hi] = [Math.min(from, to), Math.max(from, to)];
  const out: Pt[] = [];
  let gone = 0;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (s: number): Pt => { const t = l ? Math.max(0, Math.min(1, (s - gone) / l)) : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    if (gone + l >= lo && gone <= hi) { if (!out.length) out.push(at(lo)); out.push(at(hi)); }
    gone += l;
  }
  return from <= to ? out : out.reverse();
}

/** Shortest way from the start of the net to a point of a street; empty when it cannot be followed. */
export function routeTo(net: Net, x: Snap): Pt[] {
  const { start, ways, ends, lengths } = net;
  const total = net.to(x);
  if (!Number.isFinite(total)) return [];
  if (x.way === start.way && Math.abs(Math.abs(x.s - start.s) - total) < 0.01) return piece(ways[x.way].line, start.s, x.s);
  const links = new Map<string, [number, 0 | 1][]>();
  ways.forEach(({ line }, w) => ([0, 1] as const).forEach((e) => { const k = key(e ? line[line.length - 1] : line[0]); const l = links.get(k); if (l) l.push([w, e]); else links.set(k, [[w, e]]); }));
  const endOf = (w: number, e: 0 | 1): Pt => (e ? ways[w].line[ways[w].line.length - 1] : ways[w].line[0]);
  // Walked backwards, from the place to the start.
  let e: 0 | 1 = ends[x.way][0] + x.s <= ends[x.way][1] + lengths[x.way] - x.s ? 0 : 1;
  const out = piece(ways[x.way].line, x.s, e ? lengths[x.way] : 0);
  let d = ends[x.way][e];
  let k = key(endOf(x.way, e));
  for (let guard = 0; guard <= ways.length; guard++) {
    const here = links.get(k) ?? [];
    const last = here.find(([w, f]) => w === start.way && Math.abs(d - (f ? lengths[w] - start.s : start.s)) < 0.01);
    if (last) return [...out, ...piece(ways[start.way].line, last[1] ? lengths[start.way] : 0, start.s)].reverse();
    const next = here.find(([w, f]) => { const o = ends[w][f ? 0 : 1]; return o < d && Math.abs(o + lengths[w] - d) < 0.01; });
    if (!next) return [];
    const [w, f] = next;
    out.push(...piece(ways[w].line, f ? lengths[w] : 0, f ? 0 : lengths[w]));
    e = f ? 0 : 1;
    d = ends[w][e];
    k = key(endOf(w, e));
  }
  return [];
}
