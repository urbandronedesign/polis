/**
 * What adds to a solid or takes away from it, for the « Forme » mode: extrude, inset, bevel, connect, merge, dissolve.
 * Pure, as solid.ts: each takes a solid and gives a new one, or says in words why it cannot. `wrong` judges the result.
 * Faces that remain keep their numbers; new ones come last.
 */

import { area2, badFace, change, cross, dot, edgeKey, edgesOf, endsOf, holds, isFlat, len, middle, normalOf, ONE, part, plane, sub, triangles, unit, type Face, type P3, type Solid } from './solid';

export interface Built { solid: Solid; kind: 'vertex' | 'edge' | 'face'; /** What is picked next. */ keys: string[] }

export const along = (p: P3, d: P3, k: number): P3 => [p[0] + k * d[0], p[1] + k * d[1], p[2] + k * d[2]];
const turned = (r: number[]) => r.map((a, i): [number, number] => [a, r[(i + 1) % r.length]]);
export const sidesOf = (f: Face) => f.flatMap(turned);

/** Sides put end to end, as rings; null when they do not close, or meet twice at a corner. */
export function rings(sides: [number, number][]): number[][] | null {
  const next = new Map<number, number>();
  for (const [a, b] of sides) { if (next.has(a)) return null; next.set(a, b); }
  const out: number[][] = [];
  for (let from = next.keys().next().value; from !== undefined; from = next.keys().next().value) {
    const r: number[] = [];
    let i: number = from;
    while (next.has(i)) { r.push(i); const q: number = next.get(i)!; next.delete(i); i = q; }
    if (i !== from) return null;
    out.push(r);
  }
  return out;
}
/** Every face flat again: those that are not are folded. */
export function settle(s: Solid): Solid {
  const folds = new Set(s.folds);
  const more: Face[] = [];
  const f = s.f.map((face) => {
    if (isFlat(s.v, face)) return face;
    const was = new Set(sidesOf(face).map(([a, b]) => edgeKey(a, b)));
    const [first, ...rest] = triangles(s.v, face).map((t): Face => [[...t]]);
    if (!first) return face;
    for (const q of [first, ...rest]) for (const [a, b] of sidesOf(q)) if (!was.has(edgeKey(a, b))) folds.add(edgeKey(a, b));
    more.push(...rest);
    return first;
  });
  return more.length ? { v: s.v, f: [...f, ...more], folds } : s;
}
/** Folds that still are edges. */
export const known = (s: Solid): Solid => { const all = edgesOf(s); return { ...s, folds: new Set([...s.folds].filter((k) => all.has(k))) }; };

// --- pushing and pulling ---------------------------------------------------------

/** Faces that touch by a side go together. */
function groups(s: Solid, faces: number[]): number[][] {
  const mine = new Set(faces);
  const beside = [...edgesOf(s).values()].filter((l) => l.length === 2 && l.every((f) => mine.has(f)));
  const out: number[][] = [];
  while (mine.size) {
    const [first] = mine;
    const g = [first];
    mine.delete(first);
    for (let i = 0; i < g.length; i++) for (const l of beside) if (l.includes(g[i])) for (const o of l) if (mine.delete(o)) g.push(o);
    out.push(g);
  }
  return out;
}
export const wayOut = (s: Solid, faces: number[]): P3 => unit(faces.reduce((a, f) => along(a, normalOf(s.v, s.f[f][0]), 1), [0, 0, 0] as P3));

const level = (s: Solid, faces: number[]) => { const n = normalOf(s.v, s.f[faces[0]][0]); return faces.every((f) => dot(normalOf(s.v, s.f[f][0]), n) > 1 - 1e-7); };
/** The way faces are pushed: out, straight. A leaning wall that stands on the ground goes flat, and keeps standing on it. */
function wayTo(s: Solid, faces: number[]): P3 {
  const d = wayOut(s, faces);
  if (Math.abs(d[2]) < 1e-3 || Math.abs(d[2]) > 0.7 || !level(s, faces)) return d;
  const low = Math.min(...s.f.flat(2).map((i) => s.v[i][2]));
  return faces.some((f) => s.f[f].flat().some((i) => s.v[i][2] < low + 1e-6)) ? unit([d[0], d[1], 0]) : d;
}

/** Faces pushed out by `by` metres, or in when negative; walls join them to the rest. */
export function extrude(s: Solid, faces: number[], by: number): Built | string {
  if (Math.abs(by) < 1e-6) return { solid: s, kind: 'face', keys: faces.map(String) };
  let now = s;
  let at = new Map(faces.map((f) => [f, f]));
  for (const g of groups(s, faces)) {
    const got = push(now, g.map((f) => at.get(f)!), by);
    if (typeof got === 'string') return got;
    now = got.solid;
    at = new Map([...at].map(([f, k]) => [f, got.at(k)]));
  }
  return { solid: now, kind: 'face', keys: faces.map((f) => String(at.get(f))) };
}
type Pushed = { solid: Solid; /** The new number of a face. */ at: (f: number) => number };
const same = (f: number) => f;
const FAR = 'Trop loin : la face passerait au-delà de ses voisines.';
const SIDES = 'Ces faces regardent de trop de côtés : poussez-les une par une.';

/**
 * Towards the faces beside it, a face slides along them, and they get shorter, whatever their angle. Null when that is not the case at
 * each of its corners. The bottom of a pit that comes back to the top closes it, and goes on from there.
 */
function slide(s: Solid, faces: number[], border: { a: number; b: number; o: number }[], by: number, d: P3): Pushed | string | null {
  if (!level(s, faces)) return null;
  const n = normalOf(s.v, s.f[faces[0]][0]);
  const rise = by * dot(d, n);
  const mine = new Set(faces);
  const out = new Map<number, number[]>(border.map(({ a }) => [a, []]));
  for (const [k, l] of edgesOf(s)) if (!l.some((f) => mine.has(f))) { const [a, b] = endsOf(k); out.get(a)?.push(b); out.get(b)?.push(a); }
  const to = new Map<number, { p: P3; end: number; left: number }>();
  for (const [i, l] of out) {
    if (l.length !== 1) return null;
    const e = sub(s.v[l[0]], s.v[i]);
    const h = dot(e, n);
    if (h * rise <= 0 || Math.abs(h) < 1e-3 * len(e)) return null;
    to.set(i, { p: along(s.v[i], e, rise / h), end: l[0], left: Math.abs(h) - Math.abs(rise) });
  }
  const lefts = [...to.values()].map((x) => x.left);
  const shift = (v: P3[], k: number) => { for (const i of new Set(faces.flatMap((f) => s.f[f].flat()))) if (!to.has(i)) v[i] = along(v[i], n, k); };
  if (Math.min(...lefts) > ONE) {
    const v = [...s.v];
    for (const [i, x] of to) v[i] = x.p;
    shift(v, rise);
    return { solid: { ...s, v }, at: same };
  }
  const walls = new Set(border.map((x) => x.o));
  const pit = rise > 0 && Math.max(...lefts) - Math.min(...lefts) < 1e-4 && border.every(({ a, b, o }) => s.f[o].length === 1 && s.f[o][0].length === 4 && [to.get(a)!.end, to.get(b)!.end].every((x) => s.f[o][0].includes(x)));
  if (!pit) return FAR;
  const v = [...s.v];
  const more = -lefts[0];
  shift(v, rise - more);
  const at = (f: number) => f - [...walls].filter((w) => w < f).length;
  const solid = known({ v, f: s.f.map((face, k) => (mine.has(k) ? face.map((r) => r.map((i) => to.get(i)?.end ?? i)) : face)).filter((_, k) => !walls.has(k)), folds: s.folds });
  if (more < ONE) return { solid, at };
  const got = push(solid, faces.map(at), more);
  return typeof got === 'string' ? got : { solid: got.solid, at: (f) => got.at(at(f)) };
}

/** Where a corner goes so that each of its faces moves by `by`; null when no place does. */
export function offset(ns: P3[], by: number): P3 | null {
  const l = ns.filter((n, i) => ns.findIndex((m) => dot(m, n) > 1 - 1e-7) === i);
  let d: P3 = l[0];
  if (l.length === 2) { const c = 1 + dot(l[0], l[1]); if (c < 0.1) return null; d = along([0, 0, 0], [l[0][0] + l[1][0], l[0][1] + l[1][1], l[0][2] + l[1][2]], 1 / c); }
  if (l.length > 2) {
    const [a, b, c] = l;
    const det = dot(a, cross(b, c));
    if (Math.abs(det) < 0.05) return null;
    const [p, q, r] = [cross(b, c), cross(c, a), cross(a, b)];
    d = [0, 1, 2].map((k) => (p[k] + q[k] + r[k]) / det) as P3;
  }
  return len(d) < 5 && l.every((n) => Math.abs(dot(n, d) - 1) < 1e-4) ? along([0, 0, 0], d, by) : null;
}

function push(s: Solid, faces: number[], by: number): Pushed | string {
  const mine = new Set(faces);
  const d = wayTo(s, faces);
  const all = edgesOf(s);
  const border = faces.flatMap((f) => sidesOf(s.f[f])).flatMap(([a, b]) => { const o = all.get(edgeKey(a, b))!.find((x) => !mine.has(x)); return o === undefined ? [] : [{ a, b, o }]; });
  if (!border.length) return 'Toute la forme est choisie : déplacez-la.';
  const slid = slide(s, faces, border, by, d);
  if (slid) return slid;
  // One plane, or slopes of a roof: all go the same way. Walls that turn a corner: each goes by the whole distance.
  const ns = new Map<number, P3[]>();
  for (const f of faces) { const n = normalOf(s.v, s.f[f][0]); for (const i of s.f[f].flat()) ns.set(i, [...ns.get(i) ?? [], n]); }
  const one = level(s, faces) || (len(d) > 0.5 && faces.every((f) => normalOf(s.v, s.f[f][0])[2] > 0.3));
  const goes = new Map<number, P3>();
  for (const [i, l] of ns) { const g = one ? along([0, 0, 0], d, by) : offset(l, by); if (!g) return SIDES; goes.set(i, g); }
  const v = [...s.v];
  const copy = new Map<number, number>();
  for (const { a, b } of border) for (const i of [a, b]) if (!copy.has(i)) { copy.set(i, v.length); v.push(along(s.v[i], goes.get(i)!, 1)); }
  for (const i of new Set(faces.flatMap((f) => s.f[f].flat()))) if (!copy.has(i)) v[i] = along(s.v[i], goes.get(i)!, 1);
  const to = (i: number) => copy.get(i) ?? i;
  const folds = new Set(s.folds);
  const f = s.f.map((face, k) => (mine.has(k) ? face.map((r) => r.map(to)) : face));
  for (const k of new Set(faces.flatMap((f) => sidesOf(s.f[f]).map(([a, b]) => edgeKey(a, b))))) {
    const [a, b] = endsOf(k);
    if (folds.has(k) && all.get(k)!.every((x) => mine.has(x))) { folds.delete(k); folds.add(edgeKey(to(a), to(b))); }
  }
  const walls: Face[] = [];
  const cutBack = new Set<number>();
  for (const { a, b, o } of border) {
    const n = normalOf(s.v, s.f[o][0]);
    const [ga, gb] = [goes.get(a)!, goes.get(b)!];
    const w = cross(sub(s.v[b], s.v[a]), along(ga, gb, 1));
    if (Math.max(Math.abs(dot(n, ga)), Math.abs(dot(n, gb))) < 1e-5 * Math.abs(by) && dot(w, n) < 0) {
      // The wall would lie on the face beside it, turned over: that face gets shorter instead.
      f[o] = f[o].map((r) => { const i = r.findIndex((x, k) => x === b && r[(k + 1) % r.length] === a); return i < 0 ? r : [...r.slice(0, i + 1), to(b), to(a), ...r.slice(i + 1)]; });
      cutBack.add(o);
    } else walls.push([[a, b, to(b), to(a)]]);
  }
  // There and back along one line: the corner between is no longer one.
  const splits: [number, number, number][] = [];
  for (const o of cutBack) {
    const done: number[][] = [];
    for (let r of f[o]) {
      for (let i = 0; i < r.length && r.length > 2;) {
        const [p, q, x] = [r[(i + r.length - 1) % r.length], r[i], r[(i + 1) % r.length]];
        const [e, g] = [sub(v[p], v[q]), sub(v[x], v[q])];
        // Two walls beside each other were pushed in: their old corner has nothing left here.
        if (p === x && x >= s.v.length && r.length > 4) { const k = (i + 1) % r.length; r = r.filter((_, j) => j !== i && j !== k); i = 0; continue; }
        if (p !== x && (dot(e, g) <= 0 || len(cross(e, g)) > 1e-6 * len(e) * len(g))) { i++; continue; }
        // One of the two is the new corner: it must stay between the others.
        const [old, now] = x >= s.v.length ? [p, x] : [x, p];
        if (p === x || len(sub(v[now], v[q])) > len(sub(v[old], v[q])) - ONE) return FAR;
        splits.push([old, q, now]);
        r = r.filter((_, k) => k !== i);
        i = 0;
      }
      done.push(r);
    }
    f[o] = done;
  }
  for (const [p, q, x] of splits) {
    f.forEach((face, k) => { f[k] = face.map((r) => r.flatMap((a, i) => (edgeKey(a, r[(i + 1) % r.length]) === edgeKey(p, q) ? [a, x] : [a]))); });
    if (folds.delete(edgeKey(p, q))) folds.add(edgeKey(p, x)).add(edgeKey(x, q));
  }
  if (by < 0 && [...cutBack].some((o) => badFace(v, f[o]))) return 'Cette face ne peut pas reculer ainsi : déplacez-la (G), ou supprimez d’abord les arêtes qui partent de ses coins.';
  const got = known({ v, f: [...f, ...walls], folds });
  return { solid: one ? got : settle(got), at: same };
}

/** A smaller face inside each face, `by` metres from its sides: a parapet, a terrace, a window. */
export function inset(s: Solid, faces: number[], by: number): Built | string {
  const keys = faces.map(String);
  if (by < 1e-6) return { solid: s, kind: 'face', keys };
  const v = [...s.v];
  const f = [...s.f];
  const more: Face[] = [];
  for (const k of faces) {
    const n = normalOf(s.v, s.f[k][0]);
    const inner: number[][] = [];
    for (const r of s.f[k]) {
      const m = r.length;
      const e = r.map((a, i) => unit(sub(s.v[r[(i + 1) % m]], s.v[a])));
      const at = v.length;
      for (let i = 0; i < m; i++) {
        const [p, q] = [cross(n, e[(i + m - 1) % m]), cross(n, e[i])];
        const c = 1 + dot(p, q);
        if (c < 0.02) return 'Un angle de cette face est trop aigu.';
        v.push(along(s.v[r[i]], [p[0] + q[0], p[1] + q[1], p[2] + q[2]], by / c));
      }
      const ring = r.map((_, i) => at + i);
      // A side that turned back: the two opposite ones have met.
      if (ring.some((a, i) => dot(sub(v[ring[(i + 1) % m]], v[a]), e[i]) < ONE)) return 'Trop large pour cette face.';
      turned(r).forEach(([a, b], i) => more.push([[a, b, ring[(i + 1) % m], ring[i]]]));
      inner.push(ring);
    }
    f[k] = inner;
  }
  return { solid: { v, f: [...f, ...more], folds: s.folds }, kind: 'face', keys };
}

/** One edge cut off by a flat strip, `by` metres from it on both faces. */
export function bevel(s: Solid, key: string, by: number): Built | string {
  if (by < 1e-6) return { solid: s, kind: 'edge', keys: [key] };
  const all = edgesOf(s);
  const [i, j] = all.get(key) ?? [];
  if (i === undefined || j === undefined) return 'Choisissez une arête.';
  const v = [...s.v];
  const f = [...s.f];
  const folds = new Set(s.folds);
  const [x, y] = endsOf(key);
  const [a, b] = sidesOf(f[i]).some(([p, q]) => p === x && q === y) ? [x, y] : [y, x];
  const HARD = 'Le chanfrein ne passe pas ici : un bout de l’arête est dans un angle rentrant.';
  /** On face `k`, the new corner on the side that leaves from `c`, the edge going on to `o`. */
  const corner = (k: number, c: number, o: number): { p: number; to: number } | string => {
    const r = f[k].find((q) => q.includes(c))!;
    const m = r.length;
    const n = r.indexOf(c);
    const [prev, next] = [r[(n + m - 1) % m], r[(n + 1) % m]];
    const to = next === o ? prev : next;
    const e = unit(sub(s.v[o], s.v[c]));
    const inward = cross(normalOf(s.v, f[k][0]), next === o ? e : [-e[0], -e[1], -e[2]]);
    const side = sub(s.v[to], s.v[c]);
    const sin = dot(unit(side), inward);
    if (sin < 0.02) return HARD;
    if (by / sin > len(side) - ONE) return 'Trop large pour cette arête.';
    v.push(along(s.v[c], unit(side), by / sin));
    return { p: v.length - 1, to };
  };
  const got = [corner(i, a, b), corner(i, b, a), corner(j, b, a), corner(j, a, b)];
  const no = got.find((g) => typeof g === 'string');
  if (typeof no === 'string') return no;
  const [ai, bi, bj, aj] = got as { p: number; to: number }[];
  if (ai.to === aj.to || bi.to === bj.to) return HARD;
  const put = (k: number, c: number, p: number) => { f[k] = f[k].map((r) => r.map((q) => (q === c ? p : q))); };
  const caps: Face[] = [];
  /** In the strip's own side: the corners between its two ends. */
  const between = new Map<number, number[]>();
  /** Out of the strip. */
  const n = unit(cross(sub(v[aj.p], v[ai.p]), sub(v[bi.p], v[ai.p])));
  const MANY = 'Trop d’arêtes se rejoignent à un bout de celle-ci : supprimez-en une, ou chanfreinez moins large.';
  /** The faces met at one end: `from` and `then` in the order of the strip's own side. */
  const end = (c: number, one: { p: number; to: number }, two: { p: number; to: number }, cap: number[]): string | null => {
    // Edges that go through the strip are cut there, and with them the faces around the corner.
    const deep = dot(sub(v[ai.p], v[c]), n);
    const more = [...all.keys()].filter((k) => k !== key && endsOf(k).includes(c)).map((k) => endsOf(k).find((q) => q !== c)!).filter((q) => q !== one.to && q !== two.to);
    const through = more.filter((q) => dot(unit(sub(v[q], v[c])), n) * deep > 1e-6);
    if (Math.abs(deep) > 1e-6 && through.length === more.length) {
      const at = new Map([[one.to, one.p], [two.to, two.p]]);
      for (const q of more) {
        const e = sub(v[q], v[c]);
        const t = deep / dot(e, n);
        if (t * len(e) > len(e) - ONE) return MANY;
        at.set(q, v.push(along(v[c], e, t)) - 1);
      }
      const next = new Map<number, number>();
      f.forEach((face, k) => {
        if (k === i || k === j || !face.some((r) => r.includes(c))) return;
        f[k] = face.map((r) => r.flatMap((x, m) => {
          if (x !== c) return [x];
          const [p, q] = [at.get(r[(m + r.length - 1) % r.length])!, at.get(r[(m + 1) % r.length])!];
          next.set(q, p);
          return [p, q];
        }));
      });
      for (const [q, p] of at) if (folds.delete(edgeKey(c, q))) folds.add(edgeKey(p, q));
      const [from, to] = [cap[1], cap[0]];
      const chain: number[] = [];
      for (let x = next.get(from); x !== undefined && x !== to && chain.length <= more.length; x = next.get(x)) chain.push(x);
      if (chain.length !== more.length) return MANY;
      between.set(c, chain);
      return null;
    }
    if (through.length && Math.abs(deep) > 1e-6) return MANY;
    const [g, h] = [[one, i], [two, j]].map(([q, k]) => all.get(edgeKey(c, (q as typeof one).to))!.find((n) => n !== k)!);
    // The others keep the corner, and a small triangle closes.
    const plain = g === h && f[g].some((r) => { const n = r.indexOf(c); const m = r.length; return n >= 0 && [r[(n + m - 1) % m], r[(n + 1) % m]].sort().join() === [one.to, two.to].sort().join(); });
    const fold = [one, two].map((q) => folds.delete(edgeKey(c, q.to)));
    [one, two].forEach((q, n) => { if (fold[n]) { folds.add(edgeKey(q.p, q.to)); if (!plain) folds.add(edgeKey(c, q.p)); } });
    if (plain) {
      f[g] = f[g].map((r) => { const n = r.indexOf(c); return n < 0 ? r : [...r.slice(0, n), ...(r[(n + r.length - 1) % r.length] === one.to ? [one.p, two.p] : [two.p, one.p]), ...r.slice(n + 1)]; });
      return null;
    }
    for (const [q, k] of [[one, g], [two, h]] as const) f[k] = f[k].map((r) => r.flatMap((p, n) => (edgeKey(p, r[(n + 1) % r.length]) === edgeKey(c, q.to) ? [p, q.p] : [p])));
    if (len(cross(sub(v[cap[0]], v[c]), sub(v[cap[1]], v[c]))) < 1e-6) between.set(c, [c]); else caps.push([cap]);
    return null;
  };
  const stuck = end(a, ai, aj, [aj.p, ai.p, a]) ?? end(b, bi, bj, [bi.p, bj.p, b]);
  if (stuck) return stuck;
  put(i, a, ai.p); put(i, b, bi.p); put(j, b, bj.p); put(j, a, aj.p);
  return { solid: known({ v, f: [...f, [[bi.p, ai.p, ...(between.get(a) ?? []), aj.p, bj.p, ...(between.get(b) ?? [])]], ...caps], folds }), kind: 'edge', keys: [edgeKey(ai.p, bi.p), edgeKey(aj.p, bj.p)] };
}

// --- joining ----------------------------------------------------------------------

/** An edge between two corners of one face. On a fold, the fold becomes an edge to keep. */
export function connect(s: Solid, a: number, b: number): Built | string {
  const key = edgeKey(a, b);
  const done = (solid: Solid): Built => ({ solid, kind: 'edge', keys: [key] });
  if (edgesOf(s).has(key)) {
    if (!s.folds.has(key)) return 'Ces deux sommets sont déjà reliés.';
    const folds = new Set(s.folds);
    folds.delete(key);
    return done({ ...s, folds });
  }
  const shared = s.f.flatMap((face, k) => (face.flat().includes(a) && face.flat().includes(b) ? [k] : []));
  if (!shared.length) return 'Ces deux sommets ne sont pas sur une même face.';
  for (const k of shared) {
    const face = s.f[k];
    if (!face.some((r) => r.includes(a) && r.includes(b))) continue; // across an opening: the face would be slit, not parted
    const to = plane(normalOf(s.v, face[0]));
    const [p, q] = [to(s.v[a]), to(s.v[b])];
    const side = (c: number[], d: number[], x: number[]) => ((d[0] - c[0]) * (x[1] - c[1]) - (d[1] - c[1]) * (x[0] - c[0])) / (Math.hypot(d[0] - c[0], d[1] - c[1]) || 1);
    const hit = sidesOf(face).some(([c, d]) => {
      if ([c, d].some((i) => i === a || i === b)) return false;
      const [x, y] = [to(s.v[c]), to(s.v[d])];
      return side(p, q, x) * side(p, q, y) <= 1e-9 && side(x, y, p) * side(x, y, q) <= 1e-9;
    });
    if (hit || !holds(face.map((r) => r.map((i) => to(s.v[i]))), [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2])) continue;
    const got = part(s.v, face, [[a, b]]);
    if (got.length !== 2) continue;
    const f = [...s.f];
    f[k] = got[0];
    return done({ ...s, f: [...f, got[1]] });
  }
  return 'La ligne sortirait de la face, ou passerait par un autre sommet.';
}

/** Corners brought to one of them. They must be joined by edges, or the solid would pinch. */
export function merge(s: Solid, on: number[], to: number): Built | string {
  const mine = new Set(on);
  const near = new Map<number, number[]>();
  for (const k of edgesOf(s).keys()) { const [a, b] = endsOf(k); if (mine.has(a) && mine.has(b)) { near.set(a, [...near.get(a) ?? [], b]); near.set(b, [...near.get(b) ?? [], a]); } }
  const seen = new Set([to]);
  for (const i of seen) for (const o of near.get(i) ?? []) seen.add(o);
  if (seen.size !== mine.size) return 'Choisissez des sommets reliés entre eux par des arêtes.';
  const now = change(s, on, () => s.v[to]);
  const as = (i: number) => (mine.has(i) ? to : i);
  const f = now.f.flatMap((face): Face[] => {
    const r = face.map((q) => q.map(as).filter((a, i, l) => a !== l[(i + 1) % l.length]));
    return r[0].length < 3 ? [] : [r.filter((q) => q.length > 2)];
  });
  if (f.length < 4) return 'Il ne resterait pas de volume.';
  const folds = new Set([...now.folds].flatMap((k) => { const [a, b] = endsOf(k).map(as); return a === b ? [] : [edgeKey(a, b)]; }));
  // An edge drawn by the person that falls on a fold stays an edge.
  for (const k of edgesOf(now).keys()) if (!now.folds.has(k)) { const [a, b] = endsOf(k).map(as); if (a !== b) folds.delete(edgeKey(a, b)); }
  return { solid: known({ v: now.v, f, folds }), kind: 'vertex', keys: [String(to)] };
}

/** A corner in the middle of an edge, or elsewhere on it. */
export function pointOn(s: Solid, key: string, t = 0.5): Built | string {
  const [a, b] = endsOf(key);
  const long = len(sub(s.v[a], s.v[b]));
  if (long * Math.min(t, 1 - t) < ONE) return 'Trop près d’un sommet.';
  const m = s.v.length;
  const folds = new Set(s.folds);
  if (folds.delete(key)) folds.add(edgeKey(a, m)).add(edgeKey(m, b));
  return {
    solid: { v: [...s.v, along(s.v[a], sub(s.v[b], s.v[a]), t)], f: s.f.map((face) => face.map((r) => r.flatMap((c, i) => (edgeKey(c, r[(i + 1) % r.length]) === key ? [c, m] : [c])))), folds },
    kind: 'vertex', keys: [String(m)],
  };
}

// --- taking away --------------------------------------------------------------------

/** Two faces as one, without the sides they share. */
function united(s: Solid, a: Face, b: Face): { face: Face; gone: string[] } | null {
  const [sa, sb] = [sidesOf(a), sidesOf(b)];
  const has = new Set(sa.map(([p, q]) => edgeKey(p, q)));
  const gone = sb.map(([p, q]) => edgeKey(p, q)).filter((k) => has.has(k));
  const got = rings([...sa, ...sb].filter(([p, q]) => !gone.includes(edgeKey(p, q))));
  if (!got?.length) return null;
  const size = (f: Face) => { const n = normalOf(s.v, f[0]); const to = plane(n); return along([0, 0, 0], n, area2(f[0].map((i) => to(s.v[i])))); };
  const n = unit(along(size(a), size(b), 1));
  const to = plane(n);
  const outer = got.filter((r) => area2(r.map((i) => to(s.v[i]))) > 0);
  return outer.length === 1 ? { face: [outer[0], ...got.filter((r) => r !== outer[0])], gone } : null;
}
/** Corners where only two edges are left, out of every face. */
function without(s: Solid, i: number): Solid | null {
  const ends = [...edgesOf(s).keys()].filter((k) => endsOf(k).includes(i));
  if (ends.length !== 2) return s;
  const [a, b] = ends.map((k) => endsOf(k).find((x) => x !== i)!);
  if (s.f.some((face) => face.some((r) => r.length < 4 && r.includes(i)))) return null;
  const folds = new Set(s.folds);
  const both = ends.map((k) => folds.delete(k));
  if (both.every(Boolean)) folds.add(edgeKey(a, b));
  return { v: s.v, f: s.f.map((face) => face.map((r) => r.filter((x) => x !== i))), folds };
}
const STUCK = 'Impossible de refermer la forme ici.';

/** Edges taken away: the faces beside them become one, and corners that hold nothing go with them. */
export function dissolveEdges(s: Solid, keys: string[]): Built | string {
  const real = keys.filter((k) => !s.folds.has(k));
  if (!real.length) return 'Un pli ne se supprime pas : mettez la face à plat, il disparaît.';
  let now: Solid = { ...s, f: [...s.f], folds: new Set(s.folds) };
  for (const key of real) {
    const [a, b] = edgesOf(now).get(key) ?? [];
    if (a === undefined || b === undefined || a === b) continue; // gone with another one
    const got = united(now, now.f[a], now.f[b]);
    if (!got) return STUCK;
    const f = [...now.f];
    f[a] = got.face;
    const folds = new Set(now.folds);
    got.gone.forEach((k) => folds.delete(k));
    now = { v: now.v, f: f.filter((_, k) => k !== b), folds };
  }
  for (const i of new Set(real.flatMap(endsOf))) { const next = without(now, i); if (!next) return STUCK; now = next; }
  return now.f.length < 4 ? 'Il ne resterait pas de volume.' : { solid: settle(known(now)), kind: 'edge', keys: [] };
}

/** Corners taken away: the edges between level faces go first, then what is left is closed by a face across. */
export function dissolveVertices(s: Solid, on: number[]): Built | string {
  let now = s;
  for (const i of on) {
    // A point on an edge: only the point goes.
    if ([...edgesOf(now).keys()].filter((k) => endsOf(k).includes(i)).length === 2) { const next = without(now, i); if (!next) return STUCK; now = settle(known(next)); continue; }
    const at = (x: Solid) => [...edgesOf(x)].filter(([k]) => endsOf(k).includes(i));
    const level = at(now).filter(([k, [a, b]]) => !now.folds.has(k) && b !== undefined && dot(normalOf(now.v, now.f[a][0]), normalOf(now.v, now.f[b][0])) > 1 - 1e-7).map(([k]) => k);
    if (level.length) { const got = dissolveEdges(now, level); if (typeof got === 'string') return got; now = got.solid; }
    const left = at(now).length;
    if (!left) continue;
    if (left === 2) { const next = without(now, i); if (!next) return STUCK; now = settle(known(next)); continue; }
    const across: [number, number][] = [];
    const f = now.f.flatMap((face): Face[] => {
      const r = face.map((q) => {
        const k = q.indexOf(i);
        if (k < 0) return q;
        across.push([q[(k + 1) % q.length], q[(k + q.length - 1) % q.length]]);
        return q.filter((x) => x !== i);
      });
      return r[0].length < 3 ? [] : [r.filter((q) => q.length > 2)];
    });
    const cap = rings(across);
    if (cap?.length !== 1 || cap[0].length < 3) return STUCK;
    if (f.length < 3) return 'Il ne resterait pas de volume.';
    now = settle(known({ v: now.v, f: [...f, cap], folds: now.folds }));
  }
  return { solid: now, kind: 'vertex', keys: [] };
}

/** Faces taken away: together, they become one. */
export function dissolveFaces(s: Solid, faces: number[]): Built | string {
  const mine = new Set(faces);
  const between = [...edgesOf(s)].filter(([, l]) => l.length === 2 && l.every((f) => mine.has(f))).map(([k]) => k);
  if (!between.length) return 'Une face seule laisserait un trou : poussez-la (E), ou supprimez une de ses arêtes.';
  const real = between.filter((k) => !s.folds.has(k));
  return real.length ? dissolveEdges(s, real) : 'Un pli ne se supprime pas : mettez la face à plat, il disparaît.';
}

/** Where a tool with one arrow is held, and which way it goes: out of a face, into it, or into the face beside an edge. */
export function hold(s: Solid, tool: 'extrude' | 'inset' | 'bevel', keys: string[], eye: P3): { at: P3; way: P3 } | null {
  if (tool === 'extrude') {
    const [g] = groups(s, keys.map(Number));
    if (!g) return null;
    const way = wayTo(s, g);
    // Walls all around have no way in common: the arrow stands on the first.
    return len(way) > 0.5 ? { at: middle(g.flatMap((f) => s.f[f][0]).map((i) => s.v[i])), way } : { at: middle(s.f[g[0]][0].map((i) => s.v[i])), way: normalOf(s.v, s.f[g[0]][0]) };
  }
  if (tool === 'bevel') {
    const ends = endsOf(keys[0]);
    const at = middle(ends.map((i) => s.v[i]));
    const sides = (edgesOf(s).get(keys[0]) ?? []).map((f) => ({ f, n: normalOf(s.v, s.f[f][0]) })).sort((a, b) => dot(b.n, unit(sub(eye, at))) - dot(a.n, unit(sub(eye, at))));
    if (!sides.length) return null;
    const [{ f, n }] = sides;
    const [a, b] = sidesOf(s.f[f]).find(([p, q]) => edgeKey(p, q) === keys[0])!;
    return { at, way: cross(n, unit(sub(s.v[b], s.v[a]))) };
  }
  const face = s.f[Number(keys[0])];
  const [a, b] = turned(face[0]).sort((p, q) => len(sub(s.v[q[0]], s.v[q[1]])) - len(sub(s.v[p[0]], s.v[p[1]])))[0];
  return { at: middle([s.v[a], s.v[b]]), way: cross(normalOf(s.v, face[0]), unit(sub(s.v[b], s.v[a]))) };
}
