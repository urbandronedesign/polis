import { describe, expect, it } from 'vitest';
import type { Pt } from '../../volume/frame';
import { prismTriangles } from '../../simulation/shapes';
import { createNet, type Way } from '../access/network';
import { ViewEngine } from '../views/engine';
import { routeTo } from './route';
import { seenFrom, type Target } from './seen';
import { floorStations } from './stations';

const long = (l: Pt[]) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);
describe('the way to a park', () => {
  const way = (...line: Pt[]): Way => ({ line, nature: 'Route' });
  const net = createNet([way([0, 0], [100, 0]), way([100, 0], [100, 100]), way([100, 100], [0, 100]), way([0, 100], [0, 0]), way([100, 100], [200, 100])], [[40, -5]])!;
  it('is as long as the distance given', () => {
    for (const p of [[200, 100], [60, 0], [0, 70], [100, 30]] as Pt[]) {
      const x = net.snap(p)!;
      const r = routeTo(net, x);
      expect(long(r)).toBeCloseTo(net.to(x), 3);
      expect(r[0]).toEqual([40, 0]);
    }
  });
});

describe('trees seen', () => {
  const tree = (x: number, y: number): Target => ({ at: [x, y], c: [x, y, 6.4], r: 3, half: 3.6, gone: false });
  const box: Pt[] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
  it('tells a tree in the open from one behind a building, and never one behind the façade', async () => {
    const engine = new ViewEngine();
    const wall = prismTriangles([[[-20, 20], [20, 20], [20, 24], [-20, 24]]], 0, 30);
    engine.setAround({ lon: 2, lat: 48, parcel: box, solids: [{ tri: wall, who: 'voisin', walls: true, roof: false, bands: [] }], existing: [], stands: false, ground: null, flatZ: 0, trees: [] });
    engine.setProject({ solids: [], trees: [], treesBefore: [] });
    const s = { name: 'RDC', eyes: [{ at: [0, 5.1, 1.6] as [number, number, number], n: [0, 1] as [number, number], own: false }] };
    const f = await seenFrom(engine, s, [tree(0, 14), tree(0, 40), tree(0, -20)], true, false, async () => {});
    expect([...f.eye]).toEqual([0, -1, -1]);
    expect(f.from[0]).toBeCloseTo(8.9, 3);
  });
  it('looks outwards from every side of a floor', () => {
    const [f] = floorStations({ site: null, showExisting: false, baseZ: 0, models: [], blocks: [{ id: 1, outline: box, holes: [], from: 0, levels: 1, floorH: 3 }] });
    expect(f.eyes.length).toBeGreaterThanOrEqual(8);
    for (const e of f.eyes) expect(e.at[0] * e.n[0] + e.at[1] * e.n[1]).toBeGreaterThan(5);
  });
});
