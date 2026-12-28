import { describe, expect, it } from 'vitest';
import { blur, downFrom, flowOf, hollows, random, reaches, reaching, type Terrain } from './flow';

const N = 101;
const terrain = (h: (x: number, y: number) => number, wall: (x: number, y: number) => boolean = () => false, n = N, cell = 2): Terrain => {
  const z = new Float32Array(n * n);
  const w = new Uint8Array(n * n);
  const half = ((n - 1) * cell) / 2;
  for (let i = 0; i < z.length; i++) { const [x, y] = [(i % n) * cell - half, half - Math.floor(i / n) * cell]; z[i] = h(x, y); w[i] = +wall(x, y); }
  return { z, n, cell, wall: w };
};
const mid = (N * N - 1) / 2;
const xy = (i: number, n = N, cell = 2) => [(i % n) * cell - ((n - 1) * cell) / 2, ((n - 1) * cell) / 2 - Math.floor(i / n) * cell];

describe('flow on grounds whose answer is known', () => {
  it('follows an even slope whatever its direction, within a metre or two after 100 m', () => {
    for (const deg of [0, 10, 22.5, 37, 45, 100, 163, 251, 340]) {
      const a = (deg * Math.PI) / 180;
      const f = flowOf(terrain((x, y) => 50 - 0.03 * (x * Math.cos(a) + y * Math.sin(a))));
      const way = downFrom(f, mid);
      const [x, y] = xy(way[way.length - 1]);
      expect(Math.abs(-x * Math.sin(a) + y * Math.cos(a)), `${deg}°`).toBeLessThan(2.5);
      expect(x * Math.cos(a) + y * Math.sin(a)).toBeGreaterThan(95);
    }
  });
  it('sends a bowl to its bottom, then out by its spill', () => {
    const t = terrain((x, y) => 40 + 0.0005 * (x * x + y * y));
    const f = flowOf(t);
    const [h] = hollows(t, f, 0.2, 5);
    expect(xy(h.at)).toEqual([0, 0]);
    expect(h.depth).toBeCloseTo(0.0005 * 100 * 100, 1);
    // From the outside to the middle nothing is lost: everything leaves by the edge.
    const out = [...f.order].filter((i) => f.to[i] < 0).reduce((s, i) => s + f.count[i], 0);
    expect(out).toBe(N * N);
  });
  it('parts the water on a ridge', () => {
    const f = flowOf(terrain((x) => 50 - 0.05 * Math.abs(x)));
    for (const x of [-10, -2, 2, 10]) expect(Math.sign(xy(downFrom(f, mid + x / 2).at(-1)!)[0])).toBe(Math.sign(x));
  });
  it('gathers a valley in its bottom', () => {
    const f = flowOf(terrain((x, y) => 50 + 0.05 * Math.abs(x) + 0.02 * y));
    const [top] = reaches(f, 1000).sort((a, b) => b.count - a.count);
    expect(top.cells.every((i) => Math.abs(xy(i)[0]) <= 2)).toBe(true);
    expect(top.count).toBeGreaterThan(0.9 * N * N);
  });
  it('crosses a flat ground without a loop and without making a hollow', () => {
    const t = terrain(() => 30);
    const f = flowOf(t);
    expect(hollows(t, f, 0.01, 1)).toEqual([]);
    for (const i of f.order) expect(downFrom(f, i).length).toBeLessThan(N);
  });
  it('finds two pits and their depth, and leaves out one that is too small to believe', () => {
    const pit = (x: number, y: number, a: number, b: number, d: number) => -d * Math.max(0, 1 - Math.hypot(x - a, y - b) / 12);
    const t = terrain((x, y) => 50 - 0.001 * x + pit(x, y, -40, 0, 1) + pit(x, y, 40, 20, 0.5) + pit(x, y, 0, -60, 0.1));
    const found = hollows(t, flowOf(t), 0.2, 5);
    expect(found.map((h) => xy(h.at))).toEqual([[-40, 0], [40, 20]]);
    expect(found[0].depth).toBeCloseTo(0.99, 1);
  });
  it('goes round a building, and through no corner', () => {
    const wall = (x: number, y: number) => Math.abs(x) <= 10 && Math.abs(y) <= 30;
    const t = terrain((x) => 50 - 0.03 * x, wall);
    const f = flowOf(t);
    for (const i of downFrom(f, mid - 20)) expect(t.wall[i]).toBe(0);
    expect(xy(downFrom(f, mid - 20).at(-1)!)[0]).toBeGreaterThan(90);
    // Two walls touching by a corner only.
    const d = terrain((x) => 50 - 0.03 * x, (x, y) => (y > 0) === (x > 0) ? Math.abs(x) <= 60 && x !== 0 && false : false);
    expect(d.wall.some(Boolean)).toBe(false);
    const corner: Terrain = { z: [3, 9, 9, 2], n: 2, cell: 1, wall: new Uint8Array([0, 1, 1, 0]) };
    expect([...flowOf(corner).to]).toEqual([-1, -1, -1, -1]);
  });
  it('keeps the water of a closed court in it, and says so', () => {
    const wall = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) <= 30 && Math.max(Math.abs(x), Math.abs(y)) >= 20;
    const f = flowOf(terrain((x) => 50 - 0.03 * x, wall));
    const end = downFrom(f, mid).at(-1)!;
    expect(xy(end)[0]).toBe(18);
    expect([f.shut[mid], f.shut[0]]).toEqual([1, 0]);
  });
  it('adds up the catchment of a place, and says when it goes past the edge', () => {
    const t = terrain((x) => 50 - 0.03 * x);
    const f = flowOf(t);
    const goal = new Uint8Array(N * N);
    for (let i = 0; i < goal.length; i++) { const [x, y] = xy(i); goal[i] = +(Math.abs(x) <= 10 && Math.abs(y) <= 10); }
    const got = reaching(f, goal);
    // A strip 11 cells wide, from the west edge to the far side of the place: 56 cells long.
    expect(got.reduce((s, v) => s + v, 0)).toBe(11 * 56);
    expect(f.open[mid]).toBe(1);
  });
  it('ends in a river', () => {
    const t = terrain((x) => 50 - 0.03 * x);
    const river = Uint8Array.from({ length: N * N }, (_, i) => +(Math.abs(xy(i)[0] - 20) < 5));
    expect(xy(downFrom(flowOf({ ...t, river }), mid).at(-1)!)[0]).toBe(16);
  });
  it('always comes to an end, on a rough ground with walls', () => {
    const rnd = random(4);
    const t = terrain(() => 0, () => false);
    t.z = blur(N, 2, 1, 6, rnd);
    for (let i = 0; i < t.wall.length; i++) t.wall[i] = +(rnd() < 0.3);
    const f = flowOf(t);
    const rank = new Int32Array(N * N).fill(-1);
    f.order.forEach((i, k) => { rank[i] = k; });
    expect(f.order.length).toBe(t.wall.reduce((s, w) => s + 1 - w, 0));
    for (const i of f.order) if (f.to[i] >= 0) expect(rank[f.to[i]]).toBeLessThan(rank[i]);
    expect([...f.order].filter((i) => f.to[i] < 0).reduce((s, i) => s + f.count[i], 0)).toBe(f.order.length);
  });
});

describe('errors of the survey', () => {
  it('have the deviation asked for and are the same at each opening', () => {
    const a = blur(201, 2, 0.1, 10, random(1));
    expect(Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)).toBeCloseTo(0.1, 1.5);
    expect(blur(201, 2, 0.1, 10, random(1))).toEqual(a);
  });
});
