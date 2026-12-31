import { describe, expect, it } from 'vitest';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { extrude, inset, type Built } from './build';
import { bevels, bisect, knife, rails, separate, slide } from './refine';
import { edgeKey, edgesOf, isFlat, loopCut, loopOf, move, normalOf, seenEdges, solidOf, turner, triangles, volumeOf, wrong, type P3, type Solid } from './solid';
import { formOf } from './start';

const block = (outline: Pt[], holes: Pt[][] = [], more: Partial<Block> = {}): Block => ({ id: 1, outline, holes, from: 0, levels: 3, floorH: 3, ...more });
const box = solidOf(block([[0, 0], [18, 0], [18, 12], [0, 12]]));
const ell = solidOf(block([[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]]));
const you = solidOf(block([[0, 0], [20, 0], [20, 16], [14, 16], [14, 6], [6, 6], [6, 16], [0, 16]]));
const court = solidOf(block([[0, 0], [20, 0], [20, 20], [0, 20]], [[[6, 6], [6, 14], [14, 14], [14, 6]]]));
const V = 18 * 12 * 9;
const at = (s: Solid, ...q: P3) => { const i = s.v.findIndex((p, k) => s.f.some((f) => f.flat().includes(k)) && Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6); if (i < 0) throw new Error(`no vertex at ${q}`); return i; };
const edge = (s: Solid, a: P3, b: P3) => edgeKey(at(s, ...a), at(s, ...b));
const ok = <T>(b: T | string): T => { if (typeof b === 'string') throw new Error(b); return b; };
const sound = (s: Solid, tunnels = 0) => {
  expect(wrong(s)).toBeNull();
  const all = edgesOf(s);
  expect(new Set(s.f.flat(2)).size - all.size + s.f.length - s.f.reduce((n, f) => n + f.length - 1, 0)).toBe(2 - 2 * tunnels);
  expect(s.f.every((f) => isFlat(s.v, f))).toBe(true);
  expect([...s.folds].every((k) => all.has(k))).toBe(true);
};
const top = (s: Solid) => s.f.reduce((m, f, i) => (normalOf(s.v, f[0])[2] > 0.99 && (m < 0 || s.v[f[0][0]][2] > s.v[s.f[m][0][0]][2]) ? i : m), -1);
const eaves = (s: Solid) => loopOf(s, edge(s, s.v.find((p) => p[2] === 9)!, s.v.filter((p) => p[2] === 9)[1]));
const turnedBy = (s: Solid, a: number): Solid => ({ ...s, v: s.v.map(turner([3, 2, 0], [0, 0, 1], a)) });

describe('slide', () => {
  const ring = ok(loopCut(box, edge(box, [0, 0, 0], [0, 0, 9]), 0.5));
  it('a loop up and down the walls, level all along', () => {
    const r = rails(ring.solid, 'edge', ring.edges);
    expect(r).toHaveLength(2);
    for (const x of r) {
      const got = ok(slide(ring.solid, 'edge', ring.edges, x, 1.5)).solid;
      sound(got);
      expect(volumeOf(got)).toBeCloseTo(V, 6);
      expect(got.v.filter((p) => Math.abs(p[2] - 4.5 - 1.5 * x.way[2]) < 1e-9)).toHaveLength(4);
    }
    expect(slide(ring.solid, 'edge', ring.edges, r[0], 4.5)).toMatch(/au plus 4,49 m/);
  });
  it('the rim of a roof can only go down', () => {
    const r = rails(box, 'edge', eaves(box));
    expect(r.map((x) => x.way[2])).toEqual([-1]);
    expect(volumeOf(ok(slide(box, 'edge', eaves(box), r[0], 2)).solid)).toBeCloseTo(216 * 7, 6);
  });
  it('one edge stays parallel to itself between sides that lean', () => {
    const s = solidOf(block([[0, 0], [20, 0], [15, 10], [5, 10]]));
    const e = edge(s, [5, 10, 9], [15, 10, 9]);
    const r = rails(s, 'edge', [e]).find((x) => Math.abs(x.way[2]) < 0.1)!;
    const got = ok(slide(s, 'edge', [e], r, 2)).solid;
    sound(got);
    expect(at(got, 4, 8, 9) >= 0 && at(got, 16, 8, 9) >= 0).toBe(true);
  });
  it('a corner along each of its edges, and two together', () => {
    const c = String(at(box, 0, 0, 9));
    const r = rails(box, 'vertex', [c]);
    expect(r).toHaveLength(3);
    for (const x of r) sound(ok(slide(box, 'vertex', [c], x, 2)).solid);
    const two = [c, String(at(box, 18, 0, 9))];
    expect(rails(box, 'vertex', two)).toHaveLength(2);
  });
});

describe('several bevels', () => {
  const upright = [edge(box, [0, 0, 0], [0, 0, 9]), edge(box, [18, 0, 0], [18, 0, 9]), edge(box, [18, 12, 0], [18, 12, 9]), edge(box, [0, 12, 0], [0, 12, 9])];
  it('four corners of a tower', () => {
    const { solid } = ok(bevels(box, upright, 2));
    sound(solid);
    expect(volumeOf(solid)).toBeCloseTo(V - 4 * 2 * 9, 6);
  });
  it('rounded: between the flat corner and the true round one', () => {
    let was = V - 4 * 2 * 9;
    for (const n of [2, 3, 6]) {
      const { solid } = ok(bevels(box, upright, 2, n));
      sound(solid);
      const v = volumeOf(solid);
      expect(v).toBeGreaterThan(was);
      expect(v).toBeLessThan(V - 4 * (4 - Math.PI) * 9);
      was = v;
      expect(solid.f).toHaveLength(6 + 4 * n);
    }
  });
  it('all around a roof: a box, an L, a U, a courtyard', () => {
    for (const [s, t] of [[box, 0], [ell, 0], [you, 0], [court, 1]] as const) for (const n of [1, 3]) for (const a of [0, 31]) {
      const x = turnedBy(s, a);
      const { solid } = ok(bevels(x, eaves(s), 1.2, n));
      sound(solid, t);
      expect(solid.folds.size).toBe(0);
      expect(volumeOf(solid)).toBeLessThan(volumeOf(s));
    }
  });
  it('a mitre is exact: a hipped rim of a box', () => {
    const got = ok(bevels(box, eaves(box), 2)).solid;
    const [A, B, M] = [216, 14 * 8, 16 * 10];
    expect(volumeOf(got)).toBeCloseTo(216 * 7 + (2 / 6) * (A + B + 4 * M), 6);
  });
  it('every edge of a box, flat and round', () => {
    const all = seenEdges(box);
    for (const n of [1, 2, 4]) { const { solid } = ok(bevels(box, all, 1, n)); sound(solid); expect(volumeOf(solid)).toBeLessThan(V); }
  });
  it('edges that meet the sky and the ground: a gable all around', () => {
    const s = formOf(block([[0, 0], [18, 0], [18, 12], [0, 12]], [], { roof: { slopes: 2, way: 90, by: 'angle', value: 35 } }))!;
    expect(s).toBeTruthy();
    const lo = seenEdges(s).filter((k) => k.split('-').every((i) => s.v[Number(i)][2] > 8.9));
    for (const n of [1, 3]) { sound(ok(bevels(s, lo, 0.6, n)).solid); }
    const [ridge] = lo.filter((k) => k.split('-').every((i) => s.v[Number(i)][2] > 9.1));
    for (const n of [2, 5]) sound(ok(bevels(s, [ridge], 1, n)).solid);
  });
  it('an inside corner is filled', () => {
    const { solid } = ok(bevels(ell, [edge(ell, [8, 8, 0], [8, 8, 9])], 2, 4));
    sound(solid);
    expect(volumeOf(solid)).toBeGreaterThan(volumeOf(ell));
  });
  it('part of an upright edge, over a loop cut', () => {
    const c = ok(loopCut(box, upright[0], 0.5)).solid;
    const { solid } = ok(bevels(c, [edge(c, [0, 0, 0], [0, 0, 4.5]), edge(c, [18, 0, 0], [18, 0, 4.5])], 1, 3));
    sound(solid);
  });
  it('says why when it does not fit', () => {
    expect(bevels(box, eaves(box), 6.5)).toMatch(/Trop large/);
    expect(bevels(box, upright, 6)).toMatch(/Trop large/);
    expect(bevels(ell, [edge(ell, [20, 8, 9], [8, 8, 9]), edge(ell, [0, 0, 9], [20, 0, 9])], 1)).toMatch(/rentrant/);
  });
});

describe('knife', () => {
  it('from edge to edge, with a turn in between', () => {
    const { solid, keys } = ok(knife(box, [[6, 0, 9], [6, 5, 9], [18, 5, 9]]));
    sound(solid);
    expect(keys).toHaveLength(2);
    expect(volumeOf(solid)).toBeCloseTo(V, 6);
    sound(ok(extrude(solid, [top(solid)], 3)).solid);
  });
  it('over an edge, from face to face', () => {
    const { solid } = ok(knife(box, [[6, 0, 0], [8, 0, 9], [8, 12, 9], [8, 12, 0]]));
    sound(solid);
    expect(solid.f).toHaveLength(9);
    expect(knife(box, [[6, 0, 0], [8, 12, 9]])).toMatch(/par leur arête/);
  });
  it('a window: a closed line inside a face, then pushed in', () => {
    const { solid } = ok(knife(box, [[4, 0, 3], [8, 0, 3], [8, 0, 6], [4, 0, 6]], true));
    sound(solid);
    const w = solid.f.findIndex((f) => f.length === 1 && f[0].every((i) => solid.v[i][1] === 0 && solid.v[i][0] >= 4 && solid.v[i][0] <= 8));
    const got = ok(extrude(solid, [w], -1)).solid;
    sound(got);
    expect(volumeOf(got)).toBeCloseTo(V - 12, 6);
  });
  it('around a courtyard: one line slits, two part', () => {
    expect(knife(court, [[0, 10, 9], [6, 10, 9]])).toMatch(/Couper par un plan/);
    expect(knife(court, [[0, 10, 9], [20, 10, 9]])).toMatch(/croise|par leur/);
  });
  it('refuses what leads nowhere', () => {
    expect(knife(box, [[6, 0, 9], [6, 5, 9]])).toMatch(/revient à son premier point/);
    expect(knife(box, [[4, 0, 9], [10, 6, 9], [10, 3, 9], [4, 6, 9], [0, 6, 9]])).toMatch(/croise/);
    expect(knife(box, [[0, 0, 9], [18, 0, 9]])).toMatch(/déjà reliés/);
  });
});

describe('plane and separate', () => {
  it('cuts both wings of a U, then makes three volumes of it', () => {
    const cut = ok(bisect(you, [0, 10, 0], [0, 1, 0]));
    sound(cut.solid);
    expect(volumeOf(cut.solid)).toBeCloseTo(volumeOf(you), 6);
    const parts = ok(separate(cut.solid, 'edge', cut.keys));
    expect(parts.map((p) => Math.round(volumeOf(p)))).toEqual([(20 * 6 + 2 * 6 * 4) * 9, 6 * 6 * 9, 6 * 6 * 9]);
    parts.forEach((p) => sound(p));
  });
  it('a courtyard, level and leaning', () => {
    for (const n of [[0, 0, 1], [0.3, 0, Math.sqrt(0.91)]] as P3[]) {
      const cut = ok(bisect(court, [10, 10, 5], n));
      const parts = ok(separate(cut.solid, 'edge', cut.keys));
      expect(parts).toHaveLength(2);
      parts.forEach((p) => sound(p, 1));
      expect(volumeOf(parts[0]) + volumeOf(parts[1])).toBeCloseTo(volumeOf(court), 5);
    }
  });
  it('through corners and edges that are there already', () => {
    const n = [0, 9, -12].map((x) => x / 15) as P3;
    const cut = ok(bisect(box, [0, 0, 0], n));
    expect(cut.keys).toHaveLength(4);
    const parts = ok(separate(cut.solid, 'edge', cut.keys));
    expect(parts.map((p) => Math.round(volumeOf(p)))).toEqual([V / 2, V / 2]);
  });
  it('by faces, and says when there is no piece', () => {
    const cut = ok(bisect(box, [9, 0, 0], [1, 0, 0]));
    const right = cut.solid.f.flatMap((f, i) => (f.flat().every((k) => cut.solid.v[k][0] >= 9 - 1e-9) ? [String(i)] : []));
    expect(ok(separate(cut.solid, 'face', right))).toHaveLength(2);
    expect(separate(box, 'face', [String(top(box))])).toMatch(/entourent pas/);
    expect(separate(box, 'edge', [seenEdges(box)[0]])).toMatch(/pas le tour/);
    expect(bisect(box, [40, 0, 0], [1, 0, 0])).toMatch(/ne coupe rien/);
  });
});

describe('what the review found', () => {
  const tee = solidOf(block([[0, 0], [20, 0], [20, 7], [13, 7], [13, 18], [7, 18], [7, 7], [0, 7]]));
  it('a plane at an inner corner goes all the way round', () => {
    const X: P3 = [1, 0, 0]; const Y: P3 = [0, 1, 0];
    for (const [s, k, n] of [[ell, 8, X], [ell, 8, Y], [you, 6, X], [you, 6, Y], [tee, 7, X], [tee, 7, Y], [court, 6, X]] as const) {
      const cut = ok(bisect(s, n.map((c) => c * k) as P3, n));
      const parts = ok(separate(cut.solid, 'edge', cut.keys));
      parts.forEach((p) => expect(wrong(p)).toBeNull());
      expect(parts.reduce((a, p) => a + volumeOf(p), 0)).toBeCloseTo(volumeOf(s), 5);
    }
  });
  it('windows in a row, and one above another', () => {
    let s = box;
    for (const [x, z] of [[2, 1], [7, 1], [12, 1], [2, 5], [7, 5]]) s = ok(knife(s, [[x, 0, z], [x + 3, 0, z], [x + 3, 0, z + 2], [x, 0, z + 2]], true)).solid;
    sound(s);
    expect(s.f).toHaveLength(11);
    sound(ok(knife(ok(knife(you, [[0, 10, 9], [6, 10, 9]])).solid, [[14, 10, 9], [20, 10, 9]])).solid);
    sound(ok(knife(box, [[0, 6, 9], [5, 6, 9], [9, 6, 9], [18, 6, 9]])).solid);
  });
  it('rounds an edge that is in two parts', () => {
    const c = ok(loopCut(box, edge(box, [0, 0, 0], [0, 0, 9]), 1 / 3)).solid;
    const all = [[0, 0], [18, 0], [18, 12], [0, 12]].flatMap(([x, y]) => [edge(c, [x, y, 0], [x, y, 3]), edge(c, [x, y, 3], [x, y, 9])]);
    for (const n of [2, 3, 6]) { sound(ok(bevels(c, all.slice(0, 2), 1, n)).solid); sound(ok(bevels(c, all, 1, n)).solid); }
  });
  it('rounds a corner under a setback or a sunken terrace, and one rim', () => {
    for (const [i, up] of [[2, 3], [1.2, -1]]) {
      const a = ok(inset(box, [top(box)], i)).solid;
      const s = ok(extrude(a, [top(a)], up)).solid;
      for (const n of [2, 3, 4, 8]) {
        sound(ok(bevels(s, [edge(s, [0, 0, 0], [0, 0, 9])], 0.4, n)).solid);
        sound(ok(bevels(s, [[0, 0], [18, 0], [18, 12], [0, 12]].map(([x, y]) => edge(s, [x, y, 0], [x, y, 9])), 0.4, n)).solid);
        sound(ok(bevels(s, [edge(s, [0, 0, 9], [18, 0, 9])], 0.4, n)).solid);
      }
    }
  });
  it('an edge of an L never turns while it slides', () => {
    expect(rails(ell, 'edge', [edge(ell, [8, 8, 9], [20, 8, 9])]).map((r) => r.way.map((c) => Math.round(c)))).toEqual([[0, 0, -1]]);
  });
  it('a corner that is not quite square', () => {
    for (const d of [0.2, 0.5, 1, 2]) for (const w of [0.5, 1, 2]) {
      const s = solidOf(block([[0, 0], [18, 0], [18 + d, 12], [0, 12]]));
      const got = bevels(s, [edge(s, [18, 0, 0], [18, 0, 9]), edge(s, [0, 0, 9], [18, 0, 9])], w);
      expect([d, w, typeof got === 'string' ? got : wrong(got.solid)]).toEqual([d, w, null]);
    }
  });
});

describe('by chance', () => {
  it('what is kept is always closed and flat', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const any = <T>(l: T[]) => l[Math.floor(rnd() * l.length)];
    let kept = 0;
    const no: Record<string, number> = {};
    for (let n = 0; n < 220; n++) {
      let s = turnedBy(any([box, ell, court, you]), any([0, 0, 17]));
      for (let k = 0; k < 4; k++) {
        const e = seenEdges(s);
        const some = any([[any(e)], [any(e), any(e)], loopOf(s, any(e))]).filter((x, i, l) => l.indexOf(x) === i);
        const pt = (key: string): P3 => { const [a, b] = key.split('-').map((i) => s.v[Number(i)]); const t = 0.2 + 0.6 * rnd(); return [0, 1, 2].map((i) => a[i] + t * (b[i] - a[i])) as P3; };
        const what = Math.floor(rnd() * 5);
        const r = what === 0 ? any(rails(s, 'edge', some)) : null;
        const got: Built | string = what === 0 ? (r ? slide(s, 'edge', some, r, rnd() * 3) : 'none')
          : what === 1 ? bevels(s, some, 0.2 + rnd() * 1.5, any([1, 2, 3]))
            : what === 2 ? knife(s, [pt(any(e)), pt(any(e))])
              : what === 3 ? bisect(s, pt(any(e)), any([[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.6, 0, 0.8]] as P3[]))
                : { solid: move(s, [Number(any(e).split('-')[0])], [0, 0, rnd() * 2]), kind: 'edge', keys: [] };
        if (typeof got === 'string') { no[got] = (no[got] ?? 0) + 1; continue; }
        const bad = wrong(got.solid);
        if (bad) { const m = `[${what}] ${bad}`; no[m] = (no[m] ?? 0) + 1; continue; }
        expect(got.solid.f.every((f) => isFlat(got.solid.v, f))).toBe(true);
        expect(got.solid.f.every((f) => triangles(got.solid.v, f).length > 0)).toBe(true);
        s = got.solid;
        kept++;
      }
    }
    if (process.env.SHOW) console.log(kept, no);
    expect(kept).toBeGreaterThan(300);
  }, 60000);
});
