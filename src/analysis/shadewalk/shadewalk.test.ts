import type { Pt } from '../../volume/frame';
import { createNet, type Way } from '../access/network';
import { prismTriangles } from '../../simulation/shapes';
import { lengthOf, part, pathTo, pieces } from './route';
import { bestOf, run, sharesOf, sunHours, type HourShare } from './shade';

const way = (...line: Pt[]): Way => ({ line, nature: 'Route' });

describe('the walk', () => {
  const net = createNet([way([0, 0], [100, 0]), way([100, 0], [100, 100]), way([100, 100], [0, 100]), way([0, 100], [0, 0]), way([200, 100], [100, 100])], [[50, -5], [50, -20]])!;
  it('has the length the network gives', () => {
    for (const p of [[100, 50], [25, 100], [180, 100], [60, 0], [0, 40]] as Pt[]) {
      const w = pathTo(net, p)!;
      expect(w.m).toBeCloseTo(net.to(net.snap(p)!), 5);
      expect(w.pts[0]).toEqual([50, 0]);
      expect(w.pts[w.pts.length - 1]).toEqual(p);
    }
  });
  it('is cut in equal pieces that add up', () => {
    const w = pathTo(net, [180, 100])!;
    expect(pieces(w.pts).reduce((s, p) => s + lengthOf(p.pts), 0)).toBeCloseTo(w.m, 5);
    expect(part([[0, 0], [10, 0]], 8, 2)).toEqual([[8, 0], [2, 0]]);
  });
});

describe('shade', () => {
  const box: Pt[] = [[-20, -10], [20, -10], [20, 0], [-20, 0]];
  const ask = (points: Pt[]) => run({
    around: { lon: 2.38, lat: 48.86, parcel: box, solids: [{ tri: prismTriangles([box], 0, 30), who: 'voisin', walls: false, roof: false, bands: [] }], existing: [], stands: false, ground: null, flatZ: 0, trees: [] },
    drawn: { solids: [], trees: [], treesBefore: [] }, points, day: '2026-12-21',
  });
  it('is found north of a building, and never called sun outside the model or near its edge', () => {
    const a = ask([[0, 5], [0, 900], [0, -190]]);
    expect([...a.today[a.hours.findIndex((h) => h.hour === 13)]]).toEqual([0, 4, 4]);
  });
  it('keeps low sun out', () => { expect(sunHours('2026-12-21', 2.38, 48.86).every((h) => h.alt > 5)).toBe(true); });
});

describe('the hour with most shade', () => {
  const h = (hour: number, wall: number, unknown = 0): HourShare => ({ hour, parts: [wall, 0, 0, 1 - wall - unknown, unknown] });
  it('is sure only when the unknown part cannot change it', () => {
    expect(bestOf([h(10, 0.7), h(12, 0.2, 0.1)])).toMatchObject({ hours: [10], sure: true });
    expect(bestOf([h(10, 0.7), h(12, 0.5, 0.3)])).toMatchObject({ hours: [10], sure: false });
    expect(bestOf([h(10, 0.3), h(12, 0.1, 0.6)])).toBeNull();
  });
  it('shares add up', () => { expect(sharesOf(Uint8Array.from([0, 0, 1, 3, 4]))).toEqual([0.4, 0.2, 0, 0.2, 0.2]); });
});
