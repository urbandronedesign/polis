import { describe, expect, it } from 'vitest';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { cutLines, edgeKey, edgesOf, endsOf, loopCut, loopOf, move, sameHeight, seenEdges, solidOf, volumeOf, wrong, type Solid } from './solid';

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
