import { describe, expect, it } from 'vitest';
import type { Pt } from '../../volume/frame';
import { answer, cellAt, doubt, placeOf, prepare, streetBy, toPaths, withoutHoles, type Job } from './site';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Pt[], holes: [] as Pt[][] });
const job = (h: (x: number, y: number) => number, more: Partial<Job> = {}): Job => {
  const [n, half] = [101, 100];
  return { z: Float32Array.from({ length: n * n }, (_, i) => h(...placeOf(i, n, half))), n, half, source: 'LiDAR HD', walls: [], rivers: [], parcel: [box(-11, -11, 11, 11)], streets: [], ...more };
};

describe('water on one parcel', () => {
  it('counts the ground above it, where it comes in and where it goes out', () => {
    const a = answer(prepare(job((x) => 50 - 0.03 * x, { streets: [{ name: 'Rue Haute', line: [[-20, -50], [-20, 50]] }] })));
    // A strip 22 m wide and 89 m long.
    expect(a.catchment.area).toBeCloseTo(22 * 90, -2);
    expect(a.catchment.more).toBe(true);
    expect(a.own.free).toBe(a.own.area);
    expect(a.arrivals.every((c) => c.at[0] < 0 && c.street === 'Rue Haute')).toBe(true);
    expect(a.exits.every((c) => c.at[0] > 0 && c.street === null)).toBe(true);
    const all = (l: typeof a.exits) => l.reduce((s, c) => s + c.area, 0);
    expect(all(a.exits) - all(a.arrivals)).toBeCloseTo(a.own.area, -2);
  });
  it('sends nothing to a parcel that stands on a ridge', () => {
    const a = answer(prepare(job((x) => 50 - 0.05 * Math.abs(x))));
    expect(a.catchment.area).toBe(0);
    expect(a.arrivals).toEqual([]);
  });
  it('a building above turns the water away', () => {
    const [free, kept] = [[], [box(-50, -40, -30, 40)]].map((walls) => answer(prepare(job((x) => 50 - 0.03 * x, { walls }))).catchment.area);
    expect(kept).toBeLessThan(0.45 * free);
  });
  it('tells apart the ground whose water first has to fill a hollow', () => {
    const a = answer(prepare(job((x, y) => 50 - 0.03 * x + 0.004 * y * y - 0.8 * Math.max(0, 1 - Math.hypot(x + 50, y) / 15))));
    expect(a.lows).toHaveLength(1);
    expect(a.lows[0].at[0]).toBeCloseTo(-50, -1);
    expect(a.catchment.behind).toBeGreaterThan(0.3 * a.catchment.area);
    expect(a.above[cellAt([-80, 0], 101, 100)]).toBe(2);
    expect(a.above[cellAt([-14, 0], 101, 100)]).toBe(1);
  });
  it('ends in a deep hollow instead of climbing out of it', () => {
    const p = prepare(job((x, y) => 50 - 0.03 * x + 0.004 * y * y - 3 * Math.max(0, 1 - Math.hypot(x + 50, y) / 15)));
    const a = answer(p);
    expect(a.lows).toHaveLength(1);
    expect(a.stops).toEqual([]);
    expect(a.above[cellAt([-80, 0], 101, 100)]).toBe(0);
  });
  it('stops where a building bars the slope: that is no hollow of the ground', () => {
    // A row of buildings shaped as a U open to the slope.
    const walls = [box(-40, -40, -30, 40), box(-70, 40, -30, 50), box(-70, -50, -30, -40)];
    const a = answer(prepare(job((x) => 50 - 0.05 * x, { walls })));
    expect(a.lows).toEqual([]);
    expect(a.stops.length).toBeGreaterThan(0);
    for (const s of a.stops) { expect(s.at[0]).toBeLessThan(-40); expect(s.at[0]).toBeGreaterThan(-50); }
    const h = ([x]: Pt) => 50 - 0.05 * x;
    for (const w of a.ways) expect(h(w.pts[0]) - h(w.pts[w.pts.length - 1])).toBeGreaterThan(-0.51);
  });
  it('is not swallowed by a narrow hole of the survey, and leaves slopes and sunken lanes as they are', () => {
    const slope = job((x) => 50 - 0.03 * x);
    const holed = { ...slope, z: Float32Array.from(slope.z) };
    for (const p of [[-50, 0], [-48, 0], [-50, 2], [-20, 40]] as Pt[]) holed.z[cellAt(p, 101, 100)] -= 8;
    const z = withoutHoles(holed.z, 101, 2);
    expect(Math.max(...Array.from(z, (v, i) => Math.abs(v - slope.z[i])))).toBeLessThan(0.15);
    expect(answer(prepare(holed)).lows).toEqual([]);
    const lane = job((x, y) => 50 - 0.03 * x - (Math.abs(y) < 3 ? 2 : 0));
    expect(withoutHoles(lane.z, 101, 2)).toEqual(lane.z);
  });
  it('a parcel built all over receives nothing on its ground', () => {
    const a = answer(prepare(job((x) => 50 - 0.03 * x, { walls: [box(-12, -12, 12, 12)] })));
    expect([a.own.free, a.catchment.area]).toEqual([0, 0]);
  });
  it('is sure of a deep valley and not of a flat ground', () => {
    const sure = (h: (x: number, y: number) => number) => {
      const p = prepare(job(h));
      const { ways } = answer(p);
      const d = doubt(p, ways, 12);
      const w = ways.map((x, i) => [x.area * x.pts.length, d.sure[i]]);
      return w.reduce((s, [k, v]) => s + k * v, 0) / w.reduce((s, [k]) => s + k, 0);
    };
    expect(sure((x, y) => 50 + 0.05 * Math.abs(x) + 0.03 * y)).toBeGreaterThan(0.9);
    expect(sure((x) => 50 - 0.0005 * x)).toBeLessThan(0.5);
  });
  it('gives the particles ways that go down, with the ground above as their amount', () => {
    const h = (x: number, y: number) => 50 + 0.05 * Math.abs(x) + 0.03 * y;
    const p = toPaths(answer(prepare(job(h))), 'LiDAR HD', ([x, y]) => h(x, y));
    expect(p.kind).toBe('calcul approché');
    expect(p.paths.length).toBeGreaterThan(0);
    for (const w of p.paths) { expect(w.points[2]).toBeGreaterThan(w.points[w.points.length - 1]); expect(w.amount).toBeGreaterThanOrEqual(150); }
  });
  it('names the nearest street only when it is near', () => {
    const s = [{ name: 'A', line: [[0, 0], [100, 0]] as Pt[] }, { name: 'B', line: [[0, 30], [100, 30]] as Pt[] }];
    expect([streetBy([50, 12], s), streetBy([50, 20], s), streetBy([50, 80], s)]).toEqual(['A', 'B', null]);
  });
});
