/** Distances on foot along the streets and paths of IGN's BD TOPO, from one starting point to every other point. Pure. */

import type { Pt } from '../../volume/frame';

export interface Way { line: Pt[]; /** « Escalier », « Sentier »… */ nature: string }
export interface Snap { /** Straight metres to the street. */ off: number; at: Pt; way: number; /** Metres from the start of the way. */ s: number }
export interface Net {
  ways: Way[];
  /** Metres from the start to both ends of each way; Infinity when not reached. */
  ends: [number, number][];
  lengths: number[];
  start: Snap;
  snap(p: Pt, most?: number): Snap | null;
  /** Metres on foot to a point of a way. */
  to(x: Snap): number;
}

/** Streets are cut at every junction: two ends within 20 cm are the same place. A bridge over a street has no end there. */
const key = (p: Pt): string => `${Math.round(p[0] * 5)},${Math.round(p[1] * 5)}`;
const S = 50;

export function createNet(ways: Way[], from: Pt[]): Net | null {
  const cells = new Map<string, [number, number][]>();
  const marks = ways.map(({ line }) => line.reduce<number[]>((t, p, i) => { t.push(i ? t[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0); return t; }, []));
  const lengths = marks.map((m) => m[m.length - 1]);
  ways.forEach(({ line }, w) => { for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    for (let x = Math.floor(Math.min(a[0], b[0]) / S); x <= Math.floor(Math.max(a[0], b[0]) / S); x++) for (let y = Math.floor(Math.min(a[1], b[1]) / S); y <= Math.floor(Math.max(a[1], b[1]) / S); y++) {
      const k = `${x},${y}`;
      const l = cells.get(k);
      if (l) l.push([w, i]); else cells.set(k, [[w, i]]);
    }
  } });
  const snap = (p: Pt, most = 80): Snap | null => {
    let best: Snap | null = null;
    const n = Math.ceil(most / S);
    const [cx, cy] = [Math.floor(p[0] / S), Math.floor(p[1] / S)];
    for (let x = cx - n; x <= cx + n; x++) for (let y = cy - n; y <= cy + n; y++) for (const [w, i] of cells.get(`${x},${y}`) ?? []) {
      const [a, b] = [ways[w].line[i - 1], ways[w].line[i]];
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      const at: Pt = [a[0] + dx * t, a[1] + dy * t];
      const off = Math.hypot(p[0] - at[0], p[1] - at[1]);
      if (off <= most && (!best || off < best.off)) best = { off, at, way: w, s: marks[w][i - 1] + Math.sqrt(l2) * t };
    }
    return best;
  };

  // The street nearest to any point of the parcel's edge.
  const start = from.map((p) => snap(p)).filter((x): x is Snap => !!x).sort((a, b) => a.off - b.off)[0];
  if (!start) return null;

  const links = new Map<string, [number, 0 | 1][]>();
  ways.forEach(({ line }, w) => ([0, 1] as const).forEach((e) => {
    const k = key(e ? line[line.length - 1] : line[0]);
    const l = links.get(k);
    if (l) l.push([w, e]); else links.set(k, [[w, e]]);
  }));
  const far = new Map<string, number>();
  const heap: [number, string][] = [];
  const push = (d: number, k: string) => {
    if (d >= (far.get(k) ?? Infinity)) return;
    far.set(k, d);
    heap.push([d, k]);
    for (let i = heap.length - 1; i;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = (): [number, string] => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const first = ways[start.way].line;
  push(start.s, key(first[0]));
  push(lengths[start.way] - start.s, key(first[first.length - 1]));
  while (heap.length) {
    const [d, k] = pop();
    if (d > far.get(k)!) continue;
    for (const [w, e] of links.get(k) ?? []) {
      const l = ways[w].line;
      push(d + lengths[w], key(e ? l[0] : l[l.length - 1]));
    }
  }
  const ends = ways.map(({ line }): [number, number] => [far.get(key(line[0])) ?? Infinity, far.get(key(line[line.length - 1])) ?? Infinity]);
  return {
    ways, ends, lengths, start, snap,
    to: (x) => Math.min(ends[x.way][0] + x.s, ends[x.way][1] + lengths[x.way] - x.s, x.way === start.way ? Math.abs(x.s - start.s) : Infinity),
  };
}

/** Pieces of streets walked within each limit (m, ascending): the band of a piece is the first limit that holds it. */
export function reach(net: Net, limits: number[]): Pt[][][] {
  const out: Pt[][][] = limits.map(() => []);
  net.ways.forEach(({ line }, w) => {
    if (Math.min(...net.ends[w]) > limits[limits.length - 1] && w !== net.start.way) return;
    const steps = Math.max(1, Math.ceil(net.lengths[w] / 10));
    let run: { band: number; pts: Pt[] } | null = null;
    let s = 0;
    let i = 1;
    let gone = 0;
    const at = (d: number): Pt => {
      while (i < line.length - 1 && gone + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) < d) { gone += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]); i++; }
      const l = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) || 1;
      const t = Math.min(1, (d - gone) / l);
      return [line[i - 1][0] + (line[i][0] - line[i - 1][0]) * t, line[i - 1][1] + (line[i][1] - line[i - 1][1]) * t];
    };
    let last = at(0);
    for (let k = 0; k < steps; k++) {
      const next = (net.lengths[w] * (k + 1)) / steps;
      const band = limits.findIndex((m) => net.to({ off: 0, at: last, way: w, s: (s + next) / 2 }) <= m);
      const p = at(next);
      if (run && run.band === band) run.pts.push(p);
      else { run = { band, pts: [last, p] }; if (band >= 0) out[band].push(run.pts); }
      last = p;
      s = next;
    }
  });
  return out;
}
