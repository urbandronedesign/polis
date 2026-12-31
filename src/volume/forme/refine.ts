/**
 * The finer tools of « Forme »: slide along the edges, bevel several edges at once, knife, cut by a plane, separate.
 * Pure, as build.ts: each gives a new solid, or says in words why it cannot. `wrong` judges the result.
 */

import { along, bevel, known, offset, rings, settle, sidesOf, type Built } from './build';
import { area2, badFace, cross, dot, edgeKey, edgesOf, endsOf, FLAT, holds, isFlat, len, middle, normalOf, ONE, part, plane, planeCut, seenEdges, sub, unit, volumeOf, wrong, change, type Face, type P3, type Solid } from './solid';

const metres = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The other side of a corner, in one face. */
function beside(f: Face, i: number, key: string): string | null {
  for (const r of f) {
    const n = r.indexOf(i);
    if (n < 0) continue;
    const [a, b] = [edgeKey(i, r[(n + r.length - 1) % r.length]), edgeKey(i, r[(n + 1) % r.length])];
    if (a === key) return b;
    if (b === key) return a;
  }
  return null;
}
const far = (key: string, i: number) => { const [a, b] = endsOf(key); return a === i ? b : a; };

// --- sliding -----------------------------------------------------------------------

/** One way to slide: each corner towards the end of an edge of its own. */
export interface Rail {
  to: Map<number, number>;
  /** What the distance is counted along; null: along the edge of each corner. */
  u: P3 | null;
  /** The way the whole goes. */
  way: P3;
  /** As far as it can go (m). */
  most: number;
}

/** Every way what is picked can slide without leaving its faces. */
export function rails(s: Solid, kind: 'vertex' | 'edge', keys: string[]): Rail[] {
  const all = edgesOf(s);
  const seen = new Set(seenEdges(s, all));
  const ways = (kind === 'edge' ? edgeRails : cornerRails)(s, all, seen, keys);
  return ways.flatMap((to): Rail[] => {
    const e = [...to].map(([i, j]) => unit(sub(s.v[j], s.v[i])));
    const way = unit(e.reduce((a, x) => along(a, x, 1), [0, 0, 0] as P3));
    const u = kind === 'edge' ? measure(s, keys, [...to.keys()], way) : null;
    const most = Math.min(...[...to].map(([i, j], n) => (len(sub(s.v[j], s.v[i])) - ONE) * share(e[n], u)));
    // Ends that go opposite ways would turn the edge; sides that go every way have no distance in common.
    if (len(e.reduce((a, x) => along(a, x, 1), [0, 0, 0] as P3)) < 0.1 || (kind === 'edge' && !u && inLine(s, [...to.keys()]))) return [];
    return u && e.some((x) => share(x, u) < 0.05) ? [] : [{ to, u, way: u ?? way, most }];
  });
}
const share = (e: P3, u: P3 | null) => (u ? dot(e, u) : 1);
const inLine = (s: Solid, on: number[]) => { const a = s.v[on[0]]; const e = unit(sub(s.v[on[1]], a)); return on.every((i) => len(cross(e, sub(s.v[i], a))) < ONE); };
/** Edges stay parallel to themselves: level ones stay level. */
function measure(s: Solid, keys: string[], on: number[], way: P3): P3 | null {
  const [a, b] = endsOf(keys[0]).map((i) => s.v[i]);
  const e = unit(sub(b, a));
  const off = on.map((i) => sub(s.v[i], a));
  const wide = off.reduce((m, p) => { const c = cross(e, p); return len(c) > len(m) ? c : m; }, [0, 0, 0] as P3);
  if (len(wide) < ONE) { const u = along(way, e, -dot(way, e)); return len(u) > 0.05 ? unit(u) : null; }
  const n = unit(wide);
  const lift = dot(n, way);
  if (off.some((p) => Math.abs(dot(p, n)) > FLAT) || Math.abs(lift) < 0.1) return null;
  return lift > 0 ? n : [-n[0], -n[1], -n[2]];
}
function cornerRails(s: Solid, _: Map<string, number[]>, seen: Set<string>, keys: string[]): Map<number, number>[] {
  const mine = new Set(keys.map(Number));
  const near = (i: number) => [...seen].filter((k) => endsOf(k).includes(i)).map((k) => far(k, i)).filter((j) => !mine.has(j));
  const lead = Number(keys.at(-1));
  return near(lead).flatMap((j) => {
    const d = unit(sub(s.v[j], s.v[lead]));
    const to = new Map([[lead, j]]);
    for (const i of mine) {
      if (i === lead) continue;
      const [best] = near(i).map((o) => ({ o, k: dot(unit(sub(s.v[o], s.v[i])), d) })).sort((a, b) => b.k - a.k);
      if (!best || best.k < 0.7) return [];
      to.set(i, best.o);
    }
    return [to];
  });
}
function edgeRails(s: Solid, all: Map<string, number[]>, seen: Set<string>, keys: string[]): Map<number, number>[] {
  const mine = new Set(keys);
  /** From an edge, all along those it touches, always on the same side. */
  const run = (first: string, side: number): { to: Map<number, number>; done: Set<string> } | null => {
    const at = new Map([[first, side]]);
    const to = new Map<number, number>();
    for (const [key, f0] of at) for (const i of endsOf(key)) {
      let f = f0;
      let g = beside(s.f[f], i, key);
      const over = () => { f = all.get(g!)!.find((x) => x !== f)!; g = beside(s.f[f], i, g!); };
      while (g && g !== key && !seen.has(g)) over();
      if (!g || mine.has(g)) return null;
      const j = far(g, i);
      if (to.has(i) && to.get(i) !== j) return null;
      to.set(i, j);
      do over(); while (g && g !== key && !mine.has(g));
      if (!g || g === key) continue;
      if (at.has(g) && at.get(g) !== f) return null;
      at.set(g, f);
    }
    return { to, done: new Set(at.keys()) };
  };
  return all.get(keys[0])!.flatMap((side) => {
    const got = run(keys[0], side);
    if (!got) return [];
    const { to, done } = got;
    const mean = (m: Map<number, number>) => unit([...m].reduce((a, [i, j]) => along(a, unit(sub(s.v[j], s.v[i])), 1), [0, 0, 0] as P3));
    const d = mean(to);
    for (const k of keys) {
      if (done.has(k)) continue;
      const [best] = all.get(k)!.flatMap((f) => run(k, f) ?? []).sort((a, b) => dot(mean(b.to), d) - dot(mean(a.to), d));
      if (!best || [...best.to].some(([i, j]) => to.has(i) && to.get(i) !== j)) return [];
      best.to.forEach((j, i) => to.set(i, j));
      best.done.forEach((x) => done.add(x));
    }
    return [to];
  });
}
export function slide(s: Solid, kind: 'vertex' | 'edge', keys: string[], rail: Rail, by: number): Built | string {
  if (by < 1e-6) return { solid: s, kind, keys };
  const go = new Map<P3, P3>();
  for (const [i, j] of rail.to) {
    const e = sub(s.v[j], s.v[i]);
    go.set(s.v[i], along(s.v[i], unit(e), by / share(unit(e), rail.u)));
  }
  if (by > rail.most + 1e-6) return `Trop loin : au plus ${metres(Math.max(0, Math.floor(rail.most * 100) / 100))} m, jusqu’au sommet suivant.`;
  return { solid: change(s, rail.to.keys(), (p) => go.get(p) ?? p), kind, keys };
}

// --- bevels that meet --------------------------------------------------------------

const MANY = 'Trop d’arêtes se rejoignent à un bout : choisissez-en moins, ou gardez une seule facette.';
const HARD = 'Le chanfrein ne passe pas ici : un bout est dans un angle rentrant. Choisissez aussi l’arête qui le suit.';
const WIDE = 'Trop large pour ces arêtes.';

/** Edges cut off by `cuts` flat strips each, `by` metres wide on both faces. Several strips follow an arc. Where they meet, a face closes. */
export function bevels(s: Solid, keys: string[], by: number, cuts = 1): Built | string {
  if (keys.length === 1 && cuts === 1) return bevel(s, keys[0], by);
  if (by < 1e-6) return { solid: s, kind: 'edge', keys };
  const got = together(s, keys, by, cuts);
  const ends = keys.flatMap(endsOf);
  if (typeof got !== 'string' || cuts > 1 || new Set(ends).size !== ends.length) return got;
  // Apart from each other, they can go one after the other.
  let now = s;
  const made: string[] = [];
  for (const k of keys) { const b = bevel(now, k, by); if (typeof b === 'string') return b; now = b.solid; made.push(...b.keys); }
  return { solid: now, kind: 'edge', keys: made };
}
function together(s: Solid, keys: string[], by: number, cuts: number): Built | string {
  const all = edgesOf(s);
  const mine = new Set(keys);
  if (keys.some((k) => !all.has(k))) return 'Choisissez une arête.';
  const v = [...s.v];
  const add = (p: P3) => v.push(p) - 1;
  const at = new Map<number, string[]>();
  for (const k of all.keys()) for (const i of endsOf(k)) at.set(i, [...at.get(i) ?? [], k]);
  const touched = new Set(keys.flatMap(endsOf));

  // The new corner of each face beside a picked edge, and where the edges that are not picked are cut.
  const corner = new Map<string, number>();
  const marks = new Map<string, { p: number; d: number }[]>();
  const mark = (i: number, to: number, d: number): number => {
    const k = `${i}>${to}`;
    const l = marks.get(k) ?? marks.set(k, []).get(k)!;
    // Two faces whose angles are nearly alike: one corner, not two a few millimetres apart.
    const old = l.find((m) => Math.abs(m.d - d) < 1.5 * ONE);
    if (old) return old.p;
    const p = add(along(s.v[i], unit(sub(s.v[to], s.v[i])), d));
    l.push({ p, d });
    l.sort((a, b) => a.d - b.d);
    return p;
  };
  for (const [k, face] of s.f.entries()) {
    const n = normalOf(s.v, face[0]);
    for (const r of face) for (const [m, i] of r.entries()) {
      if (!touched.has(i)) continue;
      const [a, b] = [r[(m + r.length - 1) % r.length], r[(m + 1) % r.length]];
      const [pa, pb] = [mine.has(edgeKey(a, i)), mine.has(edgeKey(i, b))];
      if (!pa && !pb) continue;
      const [inA, inB] = [cross(n, unit(sub(s.v[i], s.v[a]))), cross(n, unit(sub(s.v[b], s.v[i])))];
      if (pa && pb) {
        const c = 1 + dot(inA, inB);
        if (c < 0.02) return 'Un angle est trop aigu pour ce chanfrein.';
        corner.set(`${k}:${i}`, add(along(s.v[i], along(inA, inB, 1), by / c)));
        continue;
      }
      const to = pa ? b : a;
      const sin = dot(unit(sub(s.v[to], s.v[i])), pa ? inA : inB);
      if (sin < 0.02) return HARD;
      corner.set(`${k}:${i}`, mark(i, to, by / sin));
    }
  }
  const tight = () => [...all.keys()].some((k) => {
    if (mine.has(k)) return false;
    const [a, b] = endsOf(k);
    const taken = (marks.get(`${a}>${b}`)?.at(-1)?.d ?? 0) + (marks.get(`${b}>${a}`)?.at(-1)?.d ?? 0);
    return taken > 0 && taken > len(sub(s.v[a], s.v[b])) - ONE;
  });

  // The strips: lines side by side along each edge, from one face to the other.
  interface Strip { key: string; x: number; y: number; A: number; B: number; e: P3; off: P3[]; r: number; ends: Map<number, number[]>; /** Corners on the end of one strip, between its two lines. */ mid: Map<string, number[]> }
  const strips: Strip[] = [];
  for (const key of keys) {
    const [f, g] = all.get(key)!;
    const [p, q] = endsOf(key);
    const [A, B] = sidesOf(s.f[f]).some(([a, b]) => a === p && b === q) ? [f, g] : [g, f];
    const e = unit(sub(s.v[q], s.v[p]));
    const a = cross(normalOf(s.v, s.f[A][0]), e);
    const b = cross(e, normalOf(s.v, s.f[B][0]));
    const cos = Math.max(-1, Math.min(1, dot(a, b)));
    const phi = Math.PI - Math.acos(cos);
    if (phi > 3.05) return 'Un angle est trop aigu pour ce chanfrein.';
    const O: P3 = phi < 0.02 ? [0, 0, 0] : along([0, 0, 0], along(a, b, 1), by / (1 + cos));
    const [ra, rb] = [sub(along([0, 0, 0], a, by), O), sub(along([0, 0, 0], b, by), O)];
    const off = Array.from({ length: cuts + 1 }, (_, k) => {
      const t = k / cuts;
      const [w0, w1] = phi < 0.02 ? [1 - t, t] : [Math.sin((1 - t) * phi) / Math.sin(phi), Math.sin(t * phi) / Math.sin(phi)];
      return along(along(O, ra, w0), rb, w1);
    });
    strips.push({ key, x: p, y: q, A, B, e, off, r: phi < 0.02 ? 0 : by * Math.tan((Math.PI - phi) / 2), ends: new Map(), mid: new Map() });
  }

  /** Do the first lines of two strips that meet lie on the same side? */
  const sameSide = (i: number, t: Strip, o: Strip) => t.A === o.A || (t.A !== o.B && beside(s.f[t.A], i, t.key) === beside(s.f[o.A], i, o.key));
  /** What replaces a corner in a face that touches no picked edge there. */
  const chains = new Map<string, number[]>();
  const kept = new Set<number>();
  /** The other faces of a corner, from the side of `A` to the side of `B`, and the edges between them. */
  function around(i: number, t: Strip): { faces: number[]; between: string[] } | null {
    const [from, to] = [beside(s.f[t.A], i, t.key), beside(s.f[t.B], i, t.key)];
    const faces: number[] = [];
    const between: string[] = [];
    let f = t.A;
    for (let g = from; g && faces.length < 50;) {
      f = all.get(g)!.find((x) => x !== f)!;
      faces.push(f);
      g = beside(s.f[f], i, g);
      if (g === to) return { faces, between };
      if (g) between.push(g);
    }
    return null;
  }
  /** The end of the strips on every face they meet there. False when an edge does not go through them. */
  function throughFan(i: number, t: Strip, a: number, b: number, { faces, between }: { faces: number[]; between: string[] }, on: (t: Strip, k: number, d: number) => P3): boolean {
    const hits: { x: number; d: number; to: number }[] = [];
    for (const g of between) {
      const to = far(g, i);
      const d = unit(sub(s.v[to], s.v[i]));
      const got = Array.from({ length: cuts }, (_, k) => {
        const chord = sub(t.off[k + 1], t.off[k]);
        const n = unit(cross(chord, t.e));
        const deep = dot(d, n);
        if (Math.abs(deep) < 1e-6) return null;
        const far = dot(t.off[k], n) / deep;
        const x = dot(sub(along([0, 0, 0], d, far), t.off[k]), chord) / dot(chord, chord);
        return far > 1e-6 && x > -1e-6 && x < 1 + 1e-6 ? { x: k + Math.max(0, Math.min(1, x)), d: far, to } : null;
      }).filter((h) => h !== null).sort((p, q) => p.d - q.d)[0];
      if (!got || got.x < (hits.at(-1)?.x ?? 0) - 1e-6) return false;
      hits.push(got);
    }
    const chain = t.off.map((_, k): number | null => (k === 0 ? a : k === cuts ? b : null));
    const extra = new Map<number, number[]>();
    const tops = hits.map((h) => {
      const p = along(s.v[i], unit(sub(s.v[h.to], s.v[i])), h.d);
      const k = Math.round(h.x);
      // On a line of the strips, or so near that it had better be.
      if (Math.abs(h.x - k) * len(sub(t.off[Math.min(cuts, k + 1)], t.off[Math.min(cuts - 1, k)])) < ONE && k > 0 && k < cuts && chain[k] === null) return (chain[k] = add(p));
      const there = chain[k];
      if (there !== null && len(sub(v[there], p)) < 1e-4) return there;
      const m = add(p);
      const e = Math.min(cuts - 1, Math.floor(h.x + 1e-9));
      extra.set(e, [...extra.get(e) ?? [], m]);
      return m;
    });
    for (let k = 1; k < cuts; k++) {
      if (chain[k] !== null) continue;
      const n = normalOf(s.v, s.f[faces[hits.filter((h) => h.x < k).length]][0]);
      const slope = dot(t.e, n);
      if (Math.abs(slope) < 0.02) return false;
      chain[k] = add(on(t, k, -dot(t.off[k], n) / slope));
    }
    const whole = chain as number[];
    const row = whole.flatMap((p, k) => [p, ...extra.get(k) ?? []]);
    const stops = [a, ...tops, b];
    if (stops.some((p, k) => k > 0 && row.indexOf(p) <= row.indexOf(stops[k - 1]))) return false;
    faces.forEach((f, k) => {
      const r = s.f[f].find((q) => q.includes(i))!;
      const m = r.indexOf(i);
      const part = row.slice(row.indexOf(stops[k]), row.indexOf(stops[k + 1]) + 1);
      const first = k ? between[k - 1] : beside(s.f[t.A], i, t.key);
      chains.set(`${f}:${i}`, edgeKey(r[(m + r.length - 1) % r.length], i) === first ? part : part.reverse());
    });
    hits.forEach((h, k) => marks.set(`${i}>${h.to}`, [{ p: tops[k], d: h.d }]));
    t.ends.set(i, whole);
    for (const [k, l] of extra) t.mid.set(`${i}:${k}`, l);
    return true;
  }
  for (const i of touched) {
    const here = strips.filter((t) => t.x === i || t.y === i);
    const near = at.get(i)!;
    const first = (t: Strip) => [corner.get(`${t.A}:${i}`)!, corner.get(`${t.B}:${i}`)!];
    /** On line `k` of a strip, `d` metres from the corner along the edge. */
    const on = (t: Strip, k: number, d: number) => along(along(s.v[i], t.off[k], 1), t.e, d);
    const reach = (t: Strip, p: number) => dot(sub(v[p], s.v[i]), t.e);
    if (here.length === 1) {
      const [t] = here;
      const [a, b] = first(t);
      if (near.length < 3) return 'Cette arête continue tout droit : choisissez aussi la suite.';
      const fan = around(i, t);
      if (fan && throughFan(i, t, a, b, fan, on)) continue;
      if (near.length === 3) return HARD;
      let n: P3;
      {
        const m = unit(cross(sub(v[b], v[a]), t.e));
        const deep = dot(sub(v[a], s.v[i]), m);
        const sides = [beside(s.f[t.A], i, t.key), beside(s.f[t.B], i, t.key)];
        if (Math.abs(deep) > 1e-6 && near.some((k) => k !== t.key && !sides.includes(k) && dot(unit(sub(s.v[far(k, i)], s.v[i])), m) * deep > 1e-6)) return MANY;
        n = cross(sub(v[a], s.v[i]), sub(v[b], s.v[i]));
        if (len(n) < 1e-6) { if (cuts > 1) return MANY; n = along(t.e, m, 0); }
        n = unit(n);
        kept.add(i);
      }
      const slope = dot(t.e, n);
      if (Math.abs(slope) < 0.02) return HARD;
      const chain = t.off.map((_, k) => (k === 0 ? a : k === cuts ? b : add(on(t, k, -dot(sub(on(t, k, 0), s.v[i]), n) / slope))));
      t.ends.set(i, chain);
      continue;
    }
    // Between two picked edges: one face, or two with an edge between them. More would leave the corner hanging.
    if (s.f.some((face) => face.some((r) => { const m = r.indexOf(i); return m >= 0 && !mine.has(edgeKey(i, r[(m + 1) % r.length])) && !mine.has(edgeKey(i, r[(m + r.length - 1) % r.length])); }))) return MANY;
    const share = new Map<number, number>();
    if (here.length === 2 && cuts > 1) {
      // The lines of the two strips meet one by one, when their angles are alike.
      const [t, o] = here;
      const flip = !sameSide(i, t, o);
      const c = dot(t.e, o.e);
      for (let k = 1; k < cuts; k++) {
        const m = flip ? cuts - k : k;
        // An edge in two parts goes straight on.
        if (1 - c * c < 1e-9) { if (len(sub(on(t, k, 0), on(o, m, 0))) < 1e-3) share.set(k, add(on(t, k, 0))); continue; }
        const w = sub(on(t, k, 0), on(o, m, 0));
        const [d, x] = [dot(t.e, w), dot(o.e, w)];
        const [p, q] = [on(t, k, (c * x - d) / (1 - c * c)), on(o, m, (x - c * d) / (1 - c * c))];
        if (len(sub(p, q)) < 1e-4) share.set(k, add(p));
      }
      if (share.size === cuts - 1) {
        const [ct, co] = [first(t), first(o)];
        t.ends.set(i, t.off.map((_, k) => (k === 0 ? ct[0] : k === cuts ? ct[1] : share.get(k)!)));
        o.ends.set(i, o.off.map((_, k) => (k === 0 ? co[0] : k === cuts ? co[1] : share.get(flip ? cuts - k : k)!)));
        continue;
      }
    }
    for (const t of here) {
      const [a, b] = first(t);
      const [d0, d1] = [reach(t, a), reach(t, b)];
      t.ends.set(i, t.off.map((_, k) => (k === 0 ? a : k === cuts ? b : add(on(t, k, d0 + ((d1 - d0) * k) / cuts)))));
    }
  }

  if (tight()) return WIDE;

  // The faces with their new corners. What their sides leave open around each old corner is closed after.
  const open = new Map<number, [number, number][]>([...touched].map((i) => [i, []]));
  const f: Face[] = s.f.map((face, k) => face.map((r) => r.flatMap((i, m) => {
    if (!touched.has(i)) return [i];
    const [a, b] = [r[(m + r.length - 1) % r.length], r[(m + 1) % r.length]];
    const own = corner.get(`${k}:${i}`);
    const base = chains.get(`${k}:${i}`) ?? [own ?? i];
    const past = (to: number) => {
      if (mine.has(edgeKey(i, to)) || chains.has(`${k}:${i}`)) return [];
      const l = marks.get(`${i}>${to}`) ?? [];
      return l.slice(own === undefined ? 0 : l.findIndex((x) => x.p === own) + 1).map((x) => x.p);
    };
    const row = [...past(a).reverse(), ...base, ...past(b)];
    for (let n = 1; n < row.length; n++) open.get(i)!.push([row[n], row[n - 1]]);
    return row;
  })));
  for (const [k, face] of s.f.entries()) for (const [n, r] of face.entries()) {
    for (const [m, i] of r.entries()) {
      const j = r[(m + 1) % r.length];
      if (!mine.has(edgeKey(i, j))) continue;
      const [p, q] = [corner.get(`${k}:${i}`)!, corner.get(`${k}:${j}`)!];
      if (dot(sub(v[q], v[p]), unit(sub(s.v[j], s.v[i]))) < ONE) return WIDE;
    }
    if (f[k][n].length < 3) return WIDE;
  }
  const made: string[] = [];
  const more: Face[] = [];
  for (const t of strips) {
    const [X, Y] = [t.ends.get(t.x)!, t.ends.get(t.y)!];
    for (let k = 0; k < cuts; k++) {
      if (Math.min(dot(sub(v[Y[k]], v[X[k]]), t.e), dot(sub(v[Y[k + 1]], v[X[k + 1]]), t.e)) < ONE) return WIDE;
      const [x, y] = [[X[k], ...t.mid.get(`${t.x}:${k}`) ?? [], X[k + 1]], [Y[k], ...t.mid.get(`${t.y}:${k}`) ?? [], Y[k + 1]]];
      more.push([[...x, ...[...y].reverse()]]);
      for (let n = 1; n < x.length; n++) open.get(t.x)!.push([x[n], x[n - 1]]);
      for (let n = 1; n < y.length; n++) open.get(t.y)!.push([y[n - 1], y[n]]);
    }
    made.push(edgeKey(X[0], Y[0]), edgeKey(X[cuts], Y[cuts]));
  }
  for (const [i, sides] of open) {
    const has = new Set(sides.map(([a, b]) => `${a}>${b}`));
    const left = sides.filter(([a, b]) => a !== b && !has.has(`${b}>${a}`));
    const got = rings(left);
    if (!got || got.some((r) => r.length < 3)) return MANY;
    for (const r of got) {
      const here = strips.filter((t) => t.x === i || t.y === i);
      if (cuts > 1 && here.length === 2) {
        // Two rounds that meet at different angles: rung by rung between them.
        const [X, O] = here.map((t) => t.ends.get(i)!);
        const W = sameSide(i, here[0], here[1]) ? O : [...O].reverse();
        const down = r.some((a, m) => a === X[1] && r[(m + 1) % r.length] === X[0]);
        for (let k = 0; k < cuts; k++) {
          const q = [X[k + 1], X[k], W[k], W[k + 1]].filter((a, m, l) => l.indexOf(a) === m);
          if (q.length > 2) more.push([down ? q : q.reverse()]);
        }
        continue;
      }
      if (cuts === 1 || here.length < 3 || isFlat(v, [r])) { more.push([r]); continue; }
      // Round where three rounds meet: a point on the ball they would make.
      const ns = s.f.filter((face) => face.flat().includes(i)).map((face) => normalOf(s.v, face[0]));
      const [t] = here;
      const out = dot(cross(normalOf(s.v, s.f[t.A][0]), t.e), normalOf(s.v, s.f[t.B][0])) < 0;
      const ball = here.reduce((a, x) => a + x.r, 0) / here.length;
      const c = offset(ns, out ? -ball : ball);
      const mid = middle(r.map((x) => v[x]));
      const top = add(c ? along(along(s.v[i], c, 1), unit([-c[0], -c[1], -c[2]]), ball) : mid);
      r.forEach((a, m) => more.push([[a, r[(m + 1) % r.length], top]]));
    }
  }
  const folds = new Set<string>();
  for (const k of s.folds) {
    if (mine.has(k)) continue;
    const [a, b] = endsOf(k);
    folds.add(edgeKey(marks.get(`${a}>${b}`)?.at(-1)?.p ?? a, marks.get(`${b}>${a}`)?.at(-1)?.p ?? b));
  }
  return { solid: settle(known({ v, f: [...f, ...more], folds })), kind: 'edge', keys: [...new Set(made)] };
}

// --- knife -------------------------------------------------------------------------

/** Nearer than this to an edge, a point is on it (m). */
const ON_EDGE = 1e-3;
/** Is this point on a corner or an edge? Else it can only be a turn of the line. */
export const onBorder = (s: Solid, p: P3): boolean => spot(s, p) !== null;
function spot(s: Solid, p: P3): number | string | null {
  for (const i of new Set(s.f.flat(2))) if (len(sub(s.v[i], p)) < ONE) return i;
  for (const k of edgesOf(s).keys()) {
    const [a, b] = endsOf(k).map((i) => s.v[i]);
    const e = unit(sub(b, a));
    const t = dot(sub(p, a), e);
    if (t > 0 && t < len(sub(b, a)) && len(sub(along(a, e, t), p)) < ON_EDGE) return k;
  }
  return null;
}
/** The face on which a straight line goes from one point to the other; -1: none. */
export function faceOf(s: Solid, p: P3, q: P3): number {
  const mid = middle([p, q]);
  return s.f.findIndex((face) => {
    const n = normalOf(s.v, face[0]);
    const o = s.v[face[0][0]];
    if ([p, q].some((x) => Math.abs(dot(sub(x, o), n)) > 2 * FLAT)) return false;
    const to = plane(n);
    return holds(face.map((r) => r.map((i) => to(s.v[i]))), to(mid));
  });
}
export const ACROSS = 'Le couteau passe d’une face à l’autre par leur arête : cliquez d’abord dessus.';

/** A line drawn on the faces, from edge to edge, or back to its first point. */
export function knife(s: Solid, path: P3[], closed = false): Built | string {
  if (path.length < (closed ? 3 : 2)) return 'Il faut au moins deux points.';
  let now = s;
  const free = new Set<number>();
  const ids = path.map((p) => {
    const at = spot(now, p);
    if (typeof at === 'number') return at;
    const m = now.v.length;
    if (at === null) { now = { ...now, v: [...now.v, p] }; free.add(m); return m; }
    const folds = new Set(now.folds);
    if (folds.delete(at)) for (const e of endsOf(at)) folds.add(edgeKey(e, m));
    const [a, b] = endsOf(at).map((i) => now.v[i]);
    const e = unit(sub(b, a));
    now = { v: [...now.v, along(a, e, dot(sub(p, a), e))], f: now.f.map((face) => face.map((r) => r.flatMap((c, i) => (edgeKey(c, r[(i + 1) % r.length]) === at ? [c, m] : [c])))), folds };
    return m;
  });
  if (!closed && (free.has(ids[0]) || free.has(ids.at(-1)!))) return 'Le trait va d’une arête à une autre, ou revient à son premier point.';
  const lines = new Map<number, [number, number][]>();
  const made: string[] = [];
  const all = edgesOf(now);
  for (let k = closed ? 0 : 1; k < ids.length; k++) {
    const [a, b] = [ids[(k + ids.length - 1) % ids.length], ids[k]];
    if (a === b || len(sub(now.v[a], now.v[b])) < ONE) return 'Deux points sont au même endroit.';
    made.push(edgeKey(a, b));
    if (all.has(edgeKey(a, b))) { if (now.folds.has(edgeKey(a, b))) { const folds = new Set(now.folds); folds.delete(edgeKey(a, b)); now = { ...now, folds }; } continue; }
    const f = faceOf(now, now.v[a], now.v[b]);
    if (f < 0) return ACROSS;
    lines.set(f, [...lines.get(f) ?? [], [a, b]]);
  }
  if (new Set(made).size !== made.length) return 'Le trait repasse sur lui-même.';
  if (!lines.size) return 'Ces points sont déjà reliés.';
  const f = [...now.f];
  const more: Face[] = [];
  for (const [k, mine] of lines) {
    const face = now.f[k];
    const to = plane(normalOf(now.v, face[0]));
    const at = (i: number) => to(now.v[i]);
    const side = (a: number, b: number, c: number) => { const [p, q, x] = [at(a), at(b), at(c)]; return ((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0])) / (Math.hypot(q[0] - p[0], q[1] - p[1]) || 1); };
    /** On one line: do they share more than an end? */
    const over = (a: number, b: number, c: number, d: number) => {
      const e = unit(sub(now.v[b], now.v[a]));
      const [q, x, y] = [b, c, d].map((i) => dot(sub(now.v[i], now.v[a]), e));
      return Math.min(q, Math.max(x, y)) - Math.max(0, Math.min(x, y)) > 1e-6;
    };
    const meets = ([a, b]: [number, number], [c, d]: [number, number]) => [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)].every((x) => Math.abs(x) < 1e-6) ? over(a, b, c, d) : ![c, d].some((i) => i === a || i === b) && side(a, b, c) * side(a, b, d) <= 1e-9 && side(c, d, a) * side(c, d, b) <= 1e-9;
    if (mine.some((l, i) => sidesOf(face).some((o) => meets(l, o)) || mine.some((o, j) => j > i && meets(l, o)))) return 'Le trait croise une arête, ou lui-même : cliquez à chaque croisement.';
    const got = part(now.v, face, mine);
    if (got.some((q) => q.some((r) => new Set(r).size !== r.length))) return closed ? 'Le trait refermé touche le bord en un seul point : écartez-le un peu.' : 'Un seul trait jusqu’à la cour fend le toit sans le couper : utilisez « Couper par un plan ».';
    if (got.length < 2) return 'Ce trait ne coupe pas la face.';
    for (const q of got) { const no = badFace(now.v, q); if (no) return no; }
    f[k] = got[0];
    more.push(...got.slice(1));
  }
  return { solid: { ...now, f: [...f, ...more] }, kind: 'edge', keys: made };
}

// --- cutting and separating ----------------------------------------------------------

export function bisect(s: Solid, at: P3, n: P3): Built | string {
  const got = planeCut(s, at, n);
  return typeof got === 'string' ? got : { solid: got.solid, kind: 'edge', keys: got.edges };
}

/** The faces in parcels, as if these edges were cut. */
function parcels(s: Solid, cut: (key: string, faces: number[]) => boolean): number[][] {
  const next = s.f.map((): number[] => []);
  for (const [k, l] of edgesOf(s)) if (l.length === 2 && !cut(k, l)) { next[l[0]].push(l[1]); next[l[1]].push(l[0]); }
  const seen = new Set<number>();
  return s.f.flatMap((_, k) => {
    if (seen.has(k)) return [];
    const g = [k];
    seen.add(k);
    for (const f of g) for (const o of next[f]) if (!seen.has(o)) { seen.add(o); g.push(o); }
    return [g];
  });
}
/** These faces, closed where they were cut from the rest. Null when a cut does not lie in one plane. */
function closed(s: Solid, faces: number[]): Solid | null {
  const mine = new Set(faces);
  const all = edgesOf(s);
  const border = faces.flatMap((f) => sidesOf(s.f[f])).filter(([a, b]) => all.get(edgeKey(a, b))!.some((f) => !mine.has(f))).map(([a, b]): [number, number] => [b, a]);
  const loops = rings(border);
  if (!loops) return null;
  const caps: Face[] = [];
  const size = (r: number[]) => { const to = plane(normalOf(s.v, r)); return area2(r.map((i) => to(s.v[i]))); };
  let left = loops.map((r) => ({ r, a: size(r) })).sort((a, b) => b.a - a.a).map((x) => x.r);
  while (left.length) {
    // The largest is an outside; those in its plane that turn the other way are openings in it.
    const [first, ...rest] = left;
    if (!isFlat(s.v, [first])) return null;
    const n = normalOf(s.v, first);
    const to = plane(n);
    const flat = first.map((i) => to(s.v[i]));
    const holes = rest.filter((r) => isFlat(s.v, [first, r]) && dot(normalOf(s.v, r), n) < 0 && holds([flat], to(s.v[r[0]])));
    caps.push([first, ...holes]);
    left = rest.filter((r) => !holes.includes(r));
  }
  return known({ v: s.v, f: [...faces.map((f) => s.f[f]), ...caps], folds: s.folds });
}

/** The solid in pieces: along closed lines of edges, or around the faces picked. The lowest first, then the largest. */
export function separate(s: Solid, kind: 'edge' | 'face', keys: string[]): Solid[] | string {
  const mine = new Set(keys);
  const groups = parcels(s, kind === 'edge' ? (k) => mine.has(k) : (_, l) => mine.has(String(l[0])) !== mine.has(String(l[1])));
  if (groups.length < 2) return kind === 'edge' ? 'Ces arêtes ne font pas le tour du volume : coupez-le d’abord par un plan, puis séparez.' : 'Toute la forme est choisie.';
  const out: { s: Solid; z: number; v: number }[] = [];
  for (const g of groups) {
    const got = closed(s, g);
    if (!got) return 'La coupe n’est pas dans un même plan : coupez d’abord par un plan, puis séparez.';
    const used = got.f.flat(2).map((i) => s.v[i][2]);
    const v = volumeOf(got);
    if (v < 0.01) return 'Ces faces n’entourent pas un morceau : coupez d’abord le volume, puis choisissez un côté.';
    const no = wrong({ ...got, v: got.v }, -Infinity);
    if (no) return no;
    out.push({ s: got, z: Math.min(...used), v });
  }
  return out.sort((a, b) => (Math.abs(a.z - b.z) > ONE ? a.z - b.z : b.v - a.v)).map((x) => x.s);
}
