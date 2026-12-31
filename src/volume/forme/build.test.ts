import { describe, expect, it } from 'vitest';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { shapeOf, withShape } from '../shaped';
import { bevel, connect, dissolveEdges, dissolveFaces, dissolveVertices, extrude, inset, merge, pointOn, type Built } from './build';
import { change, edgeKey, edgesOf, endsOf, isFlat, loopCut, middle, move, seenEdges, solidOf, tidy, triangles, turner, volumeOf, wrong, type P3, type Solid } from './solid';
import { formOf } from './start';

const block = (outline: Pt[], holes: Pt[][] = []): Block => ({ id: 1, outline, holes, from: 0, levels: 3, floorH: 3 });
const flat = block([[0, 0], [18, 0], [18, 12], [0, 12]]);
const box = solidOf(flat);
const ell = solidOf(block([[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]]));
const court = solidOf(block([[0, 0], [20, 0], [20, 20], [0, 20]], [[[6, 6], [6, 14], [14, 14], [14, 6]]]));
const V = 18 * 12 * 9;
const at = (s: Solid, ...q: P3) => { const i = s.v.findIndex((p, k) => s.f.some((f) => f.flat().includes(k)) && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6); if (i < 0) throw new Error(`no vertex at ${q}`); return i; };
const edge = (s: Solid, a: P3, b: P3) => edgeKey(at(s, ...a), at(s, ...b));
const roof = (s: Solid) => s.f.length - 2;
const ok = (b: Built | string): Built => { if (typeof b === 'string') throw new Error(b); return b; };
const sound = (s: Solid, tunnels = 0) => {
  expect(wrong(s)).toBeNull();
  const all = edgesOf(s);
  expect(new Set(s.f.flat(2)).size - all.size + s.f.length - s.f.reduce((n, f) => n + f.length - 1, 0)).toBe(2 - 2 * tunnels);
  expect(s.f.every((f) => isFlat(s.v, f))).toBe(true);
  expect([...s.folds].every((k) => all.has(k))).toBe(true);
  const ways = s.f.flatMap((f) => triangles(s.v, f)).flatMap((t) => t.map((a, i) => `${a}>${t[(i + 1) % 3]}`));
  const set = new Set(ways);
  expect(set.size === ways.length && ways.every((w) => set.has(w.split('>').reverse().join('>')))).toBe(true);
};
/** The roof cut across at x = 9. */
const halves = (() => { const c = loopCut(box, edge(box, [0, 0, 9], [18, 0, 9]), 0.5); if (typeof c === 'string') throw new Error(c); return c.solid; })();
const roofAt = (s: Solid, x: number) => s.f.findIndex((f) => f[0].every((i) => s.v[i][2] === 9) && Math.abs(middle(f[0].map((i) => s.v[i]))[0] - x) < 1);

describe('extrude', () => {
  it('a roof up: storeys more, and a line at the old roof', () => {
    const { solid, keys } = ok(extrude(box, [roof(box)], 3));
    sound(solid);
    expect(volumeOf(solid)).toBeCloseTo(V + 216 * 3, 6);
    expect(seenEdges(solid)).toHaveLength(20);
    expect(solid.f[Number(keys[0])][0].every((i) => solid.v[i][2] === 12)).toBe(true);
  });
  it('a roof down makes the walls shorter, with nothing left over', () => {
    for (const [s, t, a] of [[box, 0, 216], [ell, 0, 256], [court, 1, 336]] as const) {
      const got = ok(extrude(s, [roof(s)], -2)).solid;
      sound(got, t);
      expect(volumeOf(got)).toBeCloseTo(volumeOf(s) - 2 * a, 6);
      expect(got.f).toHaveLength(s.f.length);
      expect(seenEdges(got)).toHaveLength(seenEdges(s).length);
    }
  });
  it('half of a roof, up or down: a step, one new wall only', () => {
    for (const by of [2, -3]) {
      const got = ok(extrude(halves, [roofAt(halves, 13.5)], by)).solid;
      sound(got);
      expect(volumeOf(got)).toBeCloseTo(V + 108 * by, 6);
      expect(got.f).toHaveLength(halves.f.length + (by > 0 ? 4 : 1));
    }
  });
  it('a wall in and out, and one slope of a pitched roof', () => {
    for (const by of [1.5, -1.5]) { const got = ok(extrude(box, [0], by)).solid; sound(got); expect(volumeOf(got)).toBeCloseTo(V + by * 18 * 9, 6); }
    const p = formOf({ ...flat, roof: { slopes: 2, way: 90, by: 'angle', value: 30 } })!;
    const f = p.f.findIndex((x) => x[0].some((i) => p.v[i][2] > 9.1) && x[0].every((i) => p.v[i][2] >= 9) );
    expect(f).toBeGreaterThanOrEqual(0);
    for (const by of [0.5, -0.5]) sound(ok(extrude(p, [f], by)).solid);
  });
  it('through to the other side is refused, never kept', () => {
    for (const by of [-9, -9.005, -12]) { const got = extrude(box, [roof(box)], by); expect(typeof got === 'string' || wrong(got.solid)).toBeTruthy(); }
    // An arm of the L pulled until it lies on the other one.
    const inner = ell.f.findIndex((f) => f[0].every((i) => ell.v[i][1] === 8));
    expect(inner).toBeGreaterThanOrEqual(0);
    sound(ok(extrude(ell, [inner], 5)).solid);
  });
  it('two faces apart go each their own way; two that touch go together', () => {
    const got = ok(extrude(box, [0, 2], 1)).solid;
    sound(got);
    expect(volumeOf(got)).toBeCloseTo(V + 2 * 18 * 9, 6);
    sound(ok(extrude(halves, [roofAt(halves, 4.5), roofAt(halves, 13.5)], 3)).solid);
  });
});

describe('inset', () => {
  it('then pushed in: a terrace with its parapet', () => {
    for (const [s, t] of [[box, 0], [ell, 0], [court, 1]] as const) {
      const a = ok(inset(s, [roof(s)], 0.5));
      sound(a.solid, t);
      expect(volumeOf(a.solid)).toBeCloseTo(volumeOf(s), 6);
      sound(ok(extrude(a.solid, a.keys.map(Number), -1)).solid, t);
      sound(ok(extrude(a.solid, a.keys.map(Number), 3)).solid, t);
    }
    const a = ok(inset(box, [roof(box)], 0.5));
    expect(volumeOf(ok(extrude(a.solid, a.keys.map(Number), -1)).solid)).toBeCloseTo(V - 17 * 11, 6);
  });
  it('too wide is refused', () => { expect(typeof inset(box, [roof(box)], 6)).toBe('string'); const c = inset(court, [roof(court)], 3); expect(typeof c === 'string' || wrong(c.solid)).toBeTruthy(); });
});

describe('bevel', () => {
  it('a wall corner, a roof edge, both at once', () => {
    const post = ok(bevel(box, edge(box, [18, 12, 0], [18, 12, 9]), 2));
    sound(post.solid);
    expect(volumeOf(post.solid)).toBeCloseTo(V - 2 * 9, 6);
    const eave = ok(bevel(box, edge(box, [0, 0, 9], [18, 0, 9]), 1)).solid;
    sound(eave);
    expect(volumeOf(eave)).toBeCloseTo(V - 0.5 * 18, 6);
    for (const k of seenEdges(post.solid)) { const b = bevel(post.solid, k, 0.4); if (typeof b !== 'string') sound(b.solid); }
  });
  it('where four edges meet, a small triangle closes it', () => {
    let done = 0;
    for (const k of seenEdges(halves)) { const b = bevel(halves, k, 0.5); if (typeof b !== 'string') { sound(b.solid); done++; } }
    expect(done).toBe(seenEdges(halves).length);
  });
  it('a re-entrant edge is filled; too wide is refused', () => {
    const got = ok(bevel(ell, edge(ell, [8, 8, 0], [8, 8, 9]), 1)).solid;
    sound(got);
    expect(volumeOf(got)).toBeCloseTo(256 * 9 + 0.5 * 9, 6);
    expect(typeof bevel(box, edge(box, [0, 0, 9], [18, 0, 9]), 9.5)).toBe('string');
  });
});

describe('connect, point, merge', () => {
  it('the diagonal of a roof, lifted at one end, does not fold elsewhere', () => {
    const got = ok(connect(box, at(box, 0, 0, 9), at(box, 18, 12, 9)));
    sound(got.solid);
    const up = move(got.solid, [at(got.solid, 18, 0, 9)], [0, 0, 2]);
    expect(up.folds.size).toBe(0);
    sound(up);
  });
  it('says why not', () => {
    for (const [a, b] of [[[0, 0, 9], [18, 0, 9]], [[0, 0, 0], [18, 12, 9]]] as [P3, P3][]) expect(typeof connect(box, at(box, ...a), at(box, ...b))).toBe('string');
    expect(typeof connect(ell, at(ell, 20, 8, 9), at(ell, 8, 20, 9))).toBe('string'); // outside the L
    expect(typeof connect(court, at(court, 0, 0, 9), at(court, 6, 6, 9))).toBe('string');
  });
  it('a point in the middle, then lifted: a gable', () => {
    const p = ok(pointOn(box, edge(box, [0, 0, 9], [0, 12, 9])));
    sound(p.solid);
    sound(move(p.solid, p.keys.map(Number), [0, 0, 3]));
    sound(ok(dissolveVertices(p.solid, p.keys.map(Number))).solid);
    expect(ok(dissolveVertices(p.solid, p.keys.map(Number))).solid.f).toHaveLength(6);
  });
  it('two roof corners merged: the roof comes to a point', () => {
    const [a, b] = [at(box, 18, 0, 9), at(box, 18, 12, 9)];
    const got = ok(merge(box, [a, b], b)).solid;
    sound(got);
    expect(got.f.every((f) => f[0].length < 5)).toBe(true);
    expect(typeof merge(box, [at(box, 0, 0, 9), b], b)).toBe('string');
    // All four: a pyramid.
    const all = [4, 5, 6, 7];
    const tip = ok(merge(box, all, 6)).solid;
    sound(tip);
    expect(volumeOf(tip)).toBeCloseTo(V / 3, 6);
  });
});

describe('dissolve', () => {
  it('a loop cut goes without a trace', () => {
    const c = loopCut(box, edge(box, [0, 0, 9], [18, 0, 9]), 0.5) as { solid: Solid; edges: string[] };
    const got = ok(dissolveEdges(c.solid, c.edges)).solid;
    sound(got);
    expect([got.f.length, seenEdges(got).length]).toEqual([6, 12]);
  });
  it('the ridge goes: the roof is flat again', () => {
    const p = formOf({ ...flat, roof: { slopes: 2, way: 90, by: 'angle', value: 30 } })!;
    const top = Math.max(...p.v.map((q) => q[2]));
    const ridge = seenEdges(p).find((k) => endsOf(k).every((i) => top - p.v[i][2] < 1e-6))!;
    const got = ok(dissolveEdges(p, [ridge])).solid;
    sound(got);
    expect(volumeOf(got)).toBeCloseTo(V, 6);
    expect(got.f).toHaveLength(6);
  });
  it('a bevel goes when its strip and the faces beside it become one, and a corner is cut across', () => {
    const got = ok(dissolveVertices(box, [at(box, 18, 12, 9)])).solid;
    sound(got);
    expect(volumeOf(got)).toBeCloseTo(V - (18 * 12 * 9) / 6, 6);
    expect(got.f).toHaveLength(7);
    sound(ok(dissolveEdges(box, [edge(box, [18, 12, 0], [18, 12, 9])])).solid);
    expect(typeof dissolveFaces(box, [roof(box)])).toBe('string');
    expect(ok(dissolveFaces(halves, [roofAt(halves, 4.5), roofAt(halves, 13.5)])).solid.f).toHaveLength(halves.f.length - 1);
  });
});

it('two faces one upon the other are refused', () => {
  // A U whose arms are pulled together until they touch.
  const u = solidOf(block([[0, 0], [20, 0], [20, 20], [14, 20], [14, 6], [6, 6], [6, 20], [0, 20]]));
  const arm = u.f.findIndex((f) => f[0].every((i) => u.v[i][0] === 14));
  expect(arm).toBeGreaterThanOrEqual(0);
  const by = (d: number) => { const g = extrude(u, [arm], d); return typeof g === 'string' ? g : wrong(g.solid); };
  expect(by(7)).toBeNull();
  expect(by(8)).toBeTruthy();
  expect(by(9)).toBeTruthy();
});

it('any order of everything stays closed, flat and as it was written', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
  const count: Record<string, number> = {};
  for (let run = 0; run < 90; run++) {
    let s = [box, ell, court][run % 3];
    for (let step = 0; step < 7; step++) {
      const seen = seenEdges(s);
      const key = pick(seen);
      const f = Math.floor(rnd() * s.f.length);
      const on = s.f[f].flat();
      const c = middle(on.map((i) => s.v[i]));
      const what = pick(['extrude', 'extrude', 'inset', 'bevel', 'connect', 'merge', 'point', 'edge', 'vertex', 'cut', 'move', 'turn']);
      const got: Built | string | Solid = what === 'extrude' ? extrude(s, [f], Math.round(rnd() * 12 - 5) / 2 || 1) : what === 'inset' ? inset(s, [f], 0.2 + rnd() * 1.5) : what === 'bevel' ? bevel(s, key, 0.2 + rnd() * 2)
        : what === 'connect' ? connect(s, pick(on), pick(on)) : what === 'merge' ? merge(s, endsOf(key), endsOf(key)[0]) : what === 'point' ? pointOn(s, key, 0.3 + rnd() * 0.4) : what === 'edge' ? dissolveEdges(s, [key])
          : what === 'vertex' ? dissolveVertices(s, [endsOf(key)[0]]) : what === 'cut' ? (() => { const g = loopCut(s, key, 0.3 + rnd() * 0.4); return typeof g === 'string' ? g : g.solid; })()
            : what === 'move' ? move(s, endsOf(key), [0, 0, Math.round(rnd() * 4 - 1) / 2]) : change(s, on, turner(c, [0, 0, 1], Math.round(rnd() * 8 - 4) * 5));
      if (typeof got === 'string') continue;
      const next = tidy('solid' in got ? got.solid : got).solid;
      if (wrong(next, -20)) continue;
      const kept = shapeOf(withShape(flat, next))!;
      if (wrong(kept, -20)) continue;
      const all = edgesOf(kept);
      expect(kept.f.every((x) => isFlat(kept.v, x)), what).toBe(true);
      expect([...all.values()].every((l) => l.length === 2), what).toBe(true);
      const ways = kept.f.flatMap((x) => triangles(kept.v, x)).flatMap((t) => t.map((a, i) => `${a}>${t[(i + 1) % 3]}`));
      const set = new Set(ways);
      expect(set.size === ways.length && ways.every((w) => set.has(w.split('>').reverse().join('>'))), `${what} leaks, run ${run}`).toBe(true);
      count[what] = (count[what] ?? 0) + 1;
      s = kept;
    }
  }
  expect(Object.keys(count).sort()).toHaveLength(11);
  expect(Object.values(count).reduce((a, b) => a + b, 0)).toBeGreaterThan(200);
});

describe('found by the review of 31 December', () => {
  const written = (s: Solid) => shapeOf(withShape({ ...flat, id: 1 }, tidy(s).solid))!;
  const spun = (s: Solid, deg: number): Solid => ({ ...s, v: s.v.map(turner([9, 6, 0], [0, 0, 1], deg)) });
  const pitched = formOf({ ...flat, roof: { slopes: 2, way: 90, by: 'angle', value: 30 } })!;
  const terrace = ok(inset(box, [roof(box)], 1));
  const corner = (s: Solid) => edge(s, [18, 12, 0], [18, 12, 9]);

  it('a point on a straight side stays right on a building that is not square to the map', () => {
    let refused = 0;
    let all = 0;
    for (let deg = 3; deg < 180; deg += 16.1) for (const s of [box, ell, court]) for (const k of seenEdges(s)) {
      const p = ok(pointOn(spun(s, deg), k));
      expect(wrong(written(p.solid)), `${k} at ${deg}°`).toBeNull();
      const [a, b] = endsOf(k).map((i) => s.v[i][2]);
      if (a !== 9 || b !== 9) continue;
      all++;
      if (wrong(written(move(p.solid, p.keys.map(Number), [0, 0, 1.5])))) refused++;
    }
    expect([refused, all > 100]).toEqual([0, true]);
  });
  it('the corner of the building is cut after a terrace, a diagonal, and on a hipped roof', () => {
    const cut = ok(bevel(terrace.solid, corner(terrace.solid), 0.8)).solid;
    sound(cut);
    expect(volumeOf(cut)).toBeCloseTo(V - 0.32 * 9, 6);
    const dug = ok(extrude(terrace.solid, terrace.keys.map(Number), -1)).solid;
    sound(ok(bevel(dug, corner(dug), 0.8)).solid);
    expect(bevel(dug, corner(dug), 4)).toMatch(/Trop d’arêtes/);
    const line = ok(connect(box, at(box, 0, 0, 9), at(box, 18, 12, 9))).solid;
    sound(ok(bevel(line, corner(line), 2)).solid);
    const top = Math.max(...pitched.v.map((p) => p[2]));
    const hip = change(pitched, pitched.v.flatMap((p, i) => (top - p[2] < 1e-6 ? [i] : [])), (p) => [9 + (p[0] - 9) * 0.5, 6 + (p[1] - 6) * 0.5, p[2]]);
    expect(wrong(hip)).toBeNull();
    const got = ok(bevel(hip, corner(hip), 2)).solid;
    sound(got);
    expect(got.v.some((p, i) => got.f.some((f) => f.flat().includes(i)) && p[0] === 18 && p[1] === 12)).toBe(false);
    expect(got.f).toHaveLength(hip.f.length + 1);
  });
  it('a wall goes in along its neighbours, whatever their angle', () => {
    for (const o of [[[0, 0], [18, 0], [20, 12], [2, 12]], [[0, 0], [20, 0], [15, 10], [3, 10]]] as Pt[][]) {
      const s = solidOf(block(o));
      for (let f = 0; f < 4; f++) { const got = ok(extrude(s, [f], -0.5)).solid; sound(got); expect(got.f).toHaveLength(6); expect(volumeOf(got)).toBeLessThan(volumeOf(s)); }
    }
    for (let f = 0; f < pitched.f.length; f++) { const got = extrude(pitched, [f], -0.3); if (typeof got !== 'string') expect(wrong(got.solid) === null || /sous le sol/.test(wrong(got.solid)!), `face ${f}: ${wrong(got.solid)}`).toBe(true); }
  });
  it('a leaning façade goes in and out flat, and stays on the ground', () => {
    const lean = move(box, [at(box, 0, 0, 9), at(box, 18, 0, 9)], [0, 1, 0]);
    for (const by of [1, -1]) {
      const got = ok(extrude(lean, [0], by)).solid;
      sound(got);
      expect(volumeOf(got)).toBeCloseTo(volumeOf(lean) + by * 18 * 9, 6);
      expect(Math.min(...got.v.map((p) => p[2]))).toBe(0);
    }
  });
  it('two walls that turn a corner each go by the whole distance, out and in', () => {
    for (const by of [1, -1]) {
      const got = ok(extrude(box, [0, 1], by)).solid;
      sound(got);
      expect(volumeOf(got)).toBeCloseTo((18 + by) * (12 + by) * 9, 6);
    }
    const three = ok(extrude(box, [0, 1, 2], 1)).solid;
    sound(three);
    expect(volumeOf(three)).toBeCloseTo(19 * 14 * 9, 6);
    const ring = ok(extrude(box, [0, 1, 2, 3], 1)).solid;
    sound(ring);
    expect(volumeOf(ring)).toBeCloseTo(20 * 14 * 9, 6);
  });
  it('the bottom of a terrace comes back level, or goes on up', () => {
    const dug = ok(extrude(terrace.solid, terrace.keys.map(Number), -1));
    const up = (by: number) => { const got = ok(extrude(dug.solid, dug.keys.map(Number), by)); sound(got.solid); const f = got.solid.f[Number(got.keys[0])]; return [volumeOf(got.solid) - V, got.solid.v[f[0][0]][2]].map((x) => Math.round(x * 1e6) / 1e6); };
    expect([up(0.4), up(1), up(4)]).toEqual([[-96, 8.4], [0, 9], [160 * 3, 12]]);
  });
  it('a point put on an edge inside a level roof goes alone', () => {
    const key = seenEdges(terrace.solid).find((k) => { const [a, b] = endsOf(k).map((i) => terrace.solid.v[i]); return a[0] !== b[0] && a[1] !== b[1]; })!;
    const p = ok(pointOn(terrace.solid, key));
    const got = ok(dissolveVertices(p.solid, p.keys.map(Number))).solid;
    sound(got);
    expect([got.f.length, seenEdges(got).length]).toEqual([terrace.solid.f.length, seenEdges(terrace.solid).length]);
  });
});
