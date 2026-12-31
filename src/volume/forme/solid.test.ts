import { describe, expect, it } from 'vitest';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { change, cutLines, edgeKey, edgesOf, endsOf, loopCut, loopOf, move, sameHeight, scaler, seenEdges, solidOf, tidy, triangles, turnFold, turner, volumeOf, wrong, type P3, type Solid } from './solid';
import { signedArea } from '../frame';
import { cutThrough } from '../shaped';
import { pitchTriangles } from '../pitch-geo';
import { formOf } from './start';

const block = (outline: Pt[], holes: Pt[][] = [], levels = 3): Block => ({ id: 1, outline, holes, from: 0, levels, floorH: 3 });
const box = solidOf(block([[0, 0], [18, 0], [18, 12], [0, 12]]));
const ell = solidOf(block([[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]]));
const court = solidOf(block([[0, 0], [20, 0], [20, 20], [0, 20]], [[[6, 6], [6, 14], [14, 14], [14, 6]]]));
const at = (s: Solid, x: number, y: number, z: number) => { const i = s.v.findIndex((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 1e-6); if (i < 0) throw new Error(`no vertex at ${x} ${y} ${z}`); return i; };
const edge = (s: Solid, a: [number, number, number], b: [number, number, number]) => edgeKey(at(s, ...a), at(s, ...b));
const cut = (s: Solid, key: string, t: number) => { const c = loopCut(s, key, t); if (typeof c === 'string') throw new Error(c); return c; };
/** Closed, and Euler's count: V − E + F = 2 − 2 × tunnels + openings in the faces. */
const sound = (s: Solid, tunnels = 0) => {
  expect([...edgesOf(s).values()].every((l) => l.length === 2)).toBe(true);
  const openings = s.f.reduce((n, f) => n + f.length - 1, 0);
  const used = new Set(s.f.flat(2)).size;
  expect(used - edgesOf(s).size + s.f.length - openings).toBe(2 - 2 * tunnels);
  expect(wrong(s)).toBeNull();
};

describe('a volume as a solid', () => {
  it('is closed and has the volume of its floors', () => {
    sound(box); sound(ell); sound(court, 1);
    expect(volumeOf(box)).toBeCloseTo(18 * 12 * 9, 6);
    expect(volumeOf(ell)).toBeCloseTo((160 + 96) * 9, 6);
    expect(volumeOf(court)).toBeCloseTo((400 - 64) * 9, 6);
  });
});

describe('moving', () => {
  it('one roof corner folds the roof along the line between its neighbours, and nothing else', () => {
    const s = move(box, [at(box, 18, 12, 9)], [0, 0, 2]);
    sound(s);
    expect([...s.folds]).toEqual([edge(s, [18, 0, 9], [0, 12, 9])]);
    expect(s.f).toHaveLength(7);
    // A pyramid on half of the roof.
    expect(volumeOf(s)).toBeCloseTo(18 * 12 * 9 + (108 * 2) / 3, 6);
  });
  it('one top corner sideways folds the roof and leaves flat what stays flat', () => {
    const s = move(box, [at(box, 18, 12, 9)], [1, 1, 0]);
    sound(s);
    expect(s.v.every((p) => p[2] === 0 || p[2] === 9)).toBe(true);
    expect(s.folds.size).toBe(2); // the two walls; the roof is still level
  });
  it('a whole roof, or all of it, folds nothing', () => {
    expect(move(box, [4, 5, 6, 7], [2, 1, 3]).folds.size).toBe(0);
    expect(move(box, box.v.map((_, i) => i), [3, 4, 5]).folds.size).toBe(0);
  });
  it('a corner of a six-sided roof, straight or re-entrant, stays closed', () => {
    for (const c of [[20, 0], [8, 8], [0, 0]] as Pt[]) for (const d of [[0, 0, 2], [0, 0, -2], [1, 0.5, 1]] as const) if (c[0] + c[1] > 0 || d[2] !== 2) {
      const s = move(ell, [at(ell, c[0], c[1], 9)], [...d]);
      sound(s);
    }
  });
  it('a corner of a roof with a courtyard stays closed', () => { sound(move(court, [at(court, 20, 20, 9)], [0, 0, 2]), 1); sound(move(court, [at(court, 14, 14, 9)], [0, 0, 2]), 1); });
  it('back where it was, a fold is no longer seen', () => {
    const up = move(box, [6], [0, 0, 2]);
    const back = move(up, [6], [0, 0, -2]);
    expect(seenEdges(up)).toHaveLength(13);
    expect(seenEdges(back)).toHaveLength(12);
  });
  it('leaves the first solid as it was', () => { const was = JSON.stringify(box); move(box, [6], [0, 0, 2]); expect(JSON.stringify(box)).toBe(was); });
});

describe('refusing', () => {
  it('says why', () => {
    expect(wrong(move(box, [0], [0, 0, -1]))).toMatch(/sous le sol/);
    expect(wrong(move(box, [4, 5, 6, 7], [0, 0, -9]))).toMatch(/même endroit/);
    expect(wrong(move(box, [4, 5, 6, 7], [0, 0, -20]))).toMatch(/sol/);
    const high = solidOf({ ...block([[0, 0], [18, 0], [18, 12], [0, 12]]), from: 9 });
    expect(wrong(move(high, [4, 5, 6, 7], [0, 0, -12]))).toMatch(/retournée/);
    // The short arm of the L pushed through the other wall.
    expect(wrong(move(ell, [at(ell, 8, 8, 0), at(ell, 8, 8, 9)], [-12, 0, 0]))).toMatch(/croiserait/);
  });
});

describe('cutting round', () => {
  it('parts a box in its middle, then lifts the ridge into a pitched roof', () => {
    const c = cut(box, edge(box, [18, 0, 9], [18, 12, 9]), 0.5);
    sound(c.solid);
    expect(c.edges).toHaveLength(4);
    expect(volumeOf(c.solid)).toBeCloseTo(volumeOf(box), 6);
    const ridge = edge(c.solid, [18, 6, 9], [0, 6, 9]);
    expect(c.edges).toContain(ridge);
    const s = move(c.solid, endsOf(ridge), [0, 0, 3]);
    sound(s);
    expect(s.folds.size).toBe(0);
    expect(volumeOf(s)).toBeCloseTo(18 * 12 * 9 + (18 * 12 * 3) / 2, 6);
  });
  it('level round an upright edge, at a floor line', () => {
    const c = cut(box, edge(box, [0, 0, 0], [0, 0, 9]), 1 / 3);
    sound(c.solid);
    expect(c.edges).toHaveLength(4);
    expect(c.edges.every((k) => endsOf(k).every((i) => Math.abs(c.solid.v[i][2] - 3) < 1e-9))).toBe(true);
  });
  it('only one wing of an L', () => {
    const c = cut(ell, edge(ell, [20, 0, 9], [20, 8, 9]), 0.5);
    sound(c.solid);
    const x = c.edges.flatMap(endsOf).map((i) => c.solid.v[i]);
    expect(x.every((p) => Math.abs(p[1] - 4) < 1e-9)).toBe(true);
    const d = cut(ell, edge(ell, [8, 20, 9], [0, 20, 9]), 0.5);
    sound(d.solid);
  });
  it('through a courtyard, on both sides of it', () => {
    const c = cut(court, edge(court, [0, 0, 9], [20, 0, 9]), 0.5);
    sound(c.solid, 1);
    expect(c.edges).toHaveLength(8);
    expect(volumeOf(c.solid)).toBeCloseTo(volumeOf(court), 6);
    const beside = cut(court, edge(court, [0, 0, 9], [20, 0, 9]), 0.1);
    sound(beside.solid, 1);
    expect(beside.edges).toHaveLength(4);
  });
  it('twice, through what was cut and lifted', () => {
    const one = cut(box, edge(box, [18, 0, 9], [18, 12, 9]), 0.5);
    const roof = move(one.solid, endsOf(edge(one.solid, [18, 6, 9], [0, 6, 9])), [0, 0, 3]);
    const two = cut(roof, edge(roof, [0, 0, 9], [18, 0, 9]), 0.25);
    sound(two.solid);
    expect(volumeOf(two.solid)).toBeCloseTo(volumeOf(roof), 6);
  });
  it('shows the same line as it draws', () => {
    expect(cutLines(box, edge(box, [18, 0, 9], [18, 12, 9]), 0.5)).toHaveLength(4);
  });
  it('refuses on top of a corner', () => { expect(loopCut(box, edge(box, [18, 0, 9], [18, 12, 9]), 0.0005)).toMatch(/Trop près/); });
});

describe('choosing', () => {
  it('all that is as high', () => {
    expect(sameHeight(box, 'vertex', ['4'])).toHaveLength(4);
    expect(sameHeight(box, 'edge', [edge(box, [0, 0, 9], [18, 0, 9])])).toHaveLength(4);
  });
  it('the loop: straight on, or round the roof', () => {
    expect(loopOf(box, edge(box, [0, 0, 9], [18, 0, 9]))).toHaveLength(4);
    const c = cut(box, edge(box, [18, 0, 9], [18, 12, 9]), 0.5);
    expect(new Set(loopOf(c.solid, c.edges[0]))).toEqual(new Set(c.edges));
  });
});

describe('at random', () => {
  it('a shape that is kept stays closed, whatever was done', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let kept = 0;
    for (const first of [box, ell, court]) for (let run = 0; run < 25; run++) {
      let s = first;
      for (let k = 0; k < 7; k++) {
        const keys = seenEdges(s);
        const key = keys[Math.floor(rnd() * keys.length)];
        let next: Solid;
        if (rnd() < 0.4) { const c = loopCut(s, key, 0.2 + rnd() * 0.6); if (typeof c === 'string') continue; next = c.solid; expect(Math.abs(volumeOf(next) - volumeOf(s))).toBeLessThan(0.2); /* faces are flat to 1 mm */ }
        else next = move(s, rnd() < 0.5 ? endsOf(key) : [Math.floor(rnd() * s.v.length)], [rnd() * 3 - 1.5, rnd() * 3 - 1.5, rnd() * 3 - 1]);
        expect([...edgesOf(next).values()].every((l) => l.length === 2)).toBe(true);
        if (wrong(next)) continue;
        kept++;
        s = next;
      }
    }
    expect(kept).toBeGreaterThan(150);
  });
});

/** Every side of every triangle has its opposite: nothing leaks, for the sun and the sections. */
const tight = (s: Solid) => {
  const ways = s.f.flatMap((f) => triangles(s.v, f)).flatMap((t) => t.map((a, i) => `${a}>${t[(i + 1) % 3]}`));
  const all = new Set(ways);
  return all.size === ways.length && ways.every((w) => all.has(w.split('>').reverse().join('>')));
};

describe('turning and scaling', () => {
  const top = [4, 5, 6, 7];
  const mid: P3 = [9, 6, 9];
  it('turns counter-clockwise seen from the axis, and stretches along one', () => {
    const q = turner([0, 0, 0], [0, 0, 1], 90)([1, 0, 5]);
    expect(q[0]).toBeCloseTo(0, 9); expect(q[1]).toBeCloseTo(1, 9); expect(q[2]).toBeCloseTo(5, 9);
    expect(scaler([1, 1, 1], [1, 0, 0], 3)([2, 2, 2])).toEqual([4, 2, 2]);
    expect(scaler([1, 1, 1], null, 0.5)([3, 3, 3])).toEqual([2, 2, 2]);
  });
  it('a tilted roof is one sloped face: a single pitch', () => {
    const s = change(box, top, turner(mid, [1, 0, 0], 10));
    expect(tidy(s).solid.f.filter((f) => f[0].every((i) => i > 3))).toHaveLength(1);
    expect(wrong(s)).toBeNull();
    // Turned as a whole, it covers a little less seen from above: the two walls lean.
    expect(volumeOf(s)).toBeCloseTo(18 * 54 * (1 + Math.cos(Math.PI / 18)), 6);
  });
  it('a smaller roof leans the four walls and folds none', () => {
    const s = change(box, top, scaler(mid, null, 0.5));
    sound(s);
    expect(s.folds.size).toBe(0);
    expect(volumeOf(s)).toBeCloseTo((9 / 3) * (216 + 54 + Math.sqrt(216 * 54)), 6);
  });
  it('a roof turned on its walls folds each wall', () => { const s = change(box, top, turner(mid, [0, 0, 1], 20)); sound(s); expect(s.folds.size).toBe(4); });
  it('all of it turned folds nothing', () => { const s = change(ell, ell.v.map((_, i) => i), turner([1, 2, 3], [0, 0, 1], 33)); expect(s.folds.size).toBe(0); expect(volumeOf(s)).toBeCloseTo(256 * 9, 6); });
  it('scaled to nothing is refused', () => expect(wrong(change(box, top, scaler(mid, null, 0)))).toBeTruthy());
});

describe('folds', () => {
  it('go when the roof is level again, and the numbers of the faces follow', () => {
    for (const [s, c] of [[box, [18, 12]], [ell, [8, 8]], [court, [20, 20]], [court, [14, 14]]] as [Solid, Pt][]) {
      const up = move(s, [at(s, c[0], c[1], 9)], [0, 0, 1.5]);
      const back = tidy(move(up, [at(up, c[0], c[1], 10.5)], [0, 0, -1.5]));
      sound(back.solid, s === court ? 1 : 0);
      expect(back.solid.f).toHaveLength(s.f.length);
      expect(back.solid.folds.size).toBe(0);
      const roof = back.solid.f.findIndex((f) => f[0].every((i) => back.solid.v[i][2] === 9));
      expect(up.f.flatMap((f, k) => (f.flat().every((i) => up.v[i][2] >= 9) ? [back.face(k)] : [])).every((k) => k === roof)).toBe(true);
    }
  });
  it('stay while they fold, and drawn edges always stay', () => {
    const up = move(box, [6], [0, 0, 2]);
    expect(tidy(up).solid).toBe(up);
    const c = cut(box, edge(box, [0, 0, 9], [18, 0, 9]), 0.5).solid;
    expect(tidy(c).solid).toBe(c);
  });
  it('take the other diagonal, and come back', () => {
    const up = move(box, [6], [0, 0, 2]);
    const [k] = up.folds;
    const other = turnFold(up, k);
    if (typeof other === 'string') throw new Error(other);
    sound(other.solid);
    // Half of the roof rose in one pyramid; now both halves lean on the raised corner.
    expect(volumeOf(other.solid) - volumeOf(box)).toBeCloseTo((216 * 2) / 3, 6);
    const back = turnFold(other.solid, other.edge);
    expect(typeof back !== 'string' && back.edge).toBe(k);
    expect(typeof turnFold(box, edge(box, [0, 0, 9], [18, 0, 9]))).toBe('string');
  });
});

describe('a volume with a sloped roof', () => {
  const rect: Pt[] = [[0, 0], [18, 0], [18, 12], [0, 12]];
  it('opens with its ridge as a real edge', () => {
    for (const angle of [20, 35, 45]) {
      const s = formOf({ ...block(rect), roof: { slopes: 2, way: 90, by: 'angle', value: angle } })!;
      sound(s);
      expect(s.folds.size).toBe(0);
      expect(s.f).toHaveLength(7);
      const high = Math.max(...s.v.map((p) => p[2]));
      expect(s.v.filter((p) => Math.abs(p[2] - high) < 1e-6)).toHaveLength(2);
      expect(volumeOf(s)).toBeCloseTo(216 * 9 + 18 * 6 * 6 * Math.tan((angle * Math.PI) / 180), 4);
    }
  });
  it('is the same volume as the one drawn, on an L and round a courtyard too', () => {
    const shapes: [Pt[], Pt[][]][] = [[rect, []], [[[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]], []], [[[0, 0], [20, 0], [20, 20], [0, 20]], [[[6, 6], [6, 14], [14, 14], [14, 6]]]]];
    for (const [outline, holes] of shapes) for (const slopes of [1, 2] as const) for (const way of [0, 90, 200, 317]) {
      const b: Block = { ...block(outline, holes), roof: { slopes, way, by: 'angle', value: 30 } };
      const s = formOf(b)!;
      sound(s, holes.length);
      const t = pitchTriangles(b, 0, 0, true);
      let v = 0;
      for (let i = 0; i < t.length; i += 9) v += (t[i] * (t[i + 4] * t[i + 8] - t[i + 5] * t[i + 7]) + t[i + 1] * (t[i + 5] * t[i + 6] - t[i + 3] * t[i + 8]) + t[i + 2] * (t[i + 3] * t[i + 7] - t[i + 4] * t[i + 6])) / 6;
      expect(Math.abs(v - volumeOf(s))).toBeLessThan(0.5);
    }
  });
});

describe('what the review of step 3 found', () => {
  const two = block([[0, 0], [30, 0], [30, 10], [0, 10]], [[[3, 3], [3, 7], [8, 7], [8, 3]], [[15, 3], [15, 7], [25, 7], [25, 3]]]);
  it('two courtyards in line leave no leak, and the sections are whole', () => {
    const s = solidOf(two);
    expect(tight(s)).toBe(true);
    const up = move(s, s.f[s.f.length - 2].flat(), [0, 0, 1]);
    expect(tight(up)).toBe(true);
    const area = (x: number) => cutThrough(up, [x, 0, 0], [1, 0, 0], (p) => [p[1], p[2]]).reduce((a, r) => a + signedArea(r), 0);
    expect(area(10)).toBeCloseTo(100, 6);
    expect(area(5)).toBeCloseTo(60, 6);
  });
  it('sides on one line, apart, do not cross: an H and a cross open and turn at any angle', () => {
    const h: Pt[] = [[0, 0], [6, 0], [6, 6], [13, 6], [13, 0], [19, 0], [19, 16], [13, 16], [13, 10], [6, 10], [6, 16], [0, 16]];
    for (let value = 5; value <= 60; value++) for (const slopes of [1, 2] as const) expect(wrong(formOf({ ...block(h), roof: { slopes, way: 0, by: 'angle', value } })!)).toBeNull();
    const plus = solidOf(block([[5, 0], [10, 0], [10, 5], [15, 5], [15, 10], [10, 10], [10, 15], [5, 15], [5, 10], [0, 10], [0, 5], [5, 5]]));
    for (let a = 5; a < 360; a += 5) for (const s of [plus, solidOf(two)]) { const t = change(s, s.v.map((_, i) => i), turner([7, 7, 4], [0, 0, 1], a)); expect(wrong(t)).toBeNull(); expect(tight(t)).toBe(true); }
  });
  it('a scale along nothing gives the same solid', () => expect(change(box, [4, 5, 6, 7], scaler([9, 6, 9], [0, 0, 1], 3))).toBe(box));
});

describe('any order of moves, turns, scales and cuts', () => {
  it('stays closed, and tidying changes neither the volume nor what is allowed', () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let kept = 0, tidied = 0, leaks = 0;
    for (let run = 0; run < 60; run++) {
      let s = [box, ell, court][run % 3];
      for (let step = 0; step < 6; step++) {
        const seen = seenEdges(s);
        const key = seen[Math.floor(rnd() * seen.length)];
        const f = s.f[Math.floor(rnd() * s.f.length)].flat();
        const on = rnd() < 0.5 ? endsOf(key) : f;
        const c = on.map((i) => s.v[i]).reduce((a, p): P3 => [a[0] + p[0] / on.length, a[1] + p[1] / on.length, a[2] + p[2] / on.length], [0, 0, 0]);
        const u = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as P3[])[Math.floor(rnd() * 3)];
        const way = Math.floor(rnd() * 5);
        const got = way === 0 ? loopCut(s, key, 0.3 + rnd() * 0.4)
          : { solid: way === 1 ? change(s, on, turner(c, u, Math.round(rnd() * 12 - 6) * 5)) : way === 2 ? change(s, on, scaler(c, rnd() < 0.5 ? null : u, 0.5 + rnd()))
            : way === 3 ? change(s, on, (p) => [p[0], p[1], c[2]]) : move(s, on, [0, 0, Math.round(rnd() * 6 - 2) / 2]) };
        if (typeof got === 'string' || wrong(got.solid)) continue;
        const t = tidy(got.solid).solid;
        expect(wrong(t)).toBeNull();
        expect(Math.abs(volumeOf(t) - volumeOf(got.solid))).toBeLessThan(0.5);
        if (t !== got.solid) tidied++;
        if (!tight(t)) leaks++;
        s = t;
        kept++;
      }
    }
    expect(kept).toBeGreaterThan(150);
    expect(tidied).toBeGreaterThan(0);
    expect(leaks).toBe(0);
  });
});
