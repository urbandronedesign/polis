import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import type { Ground } from '../site3d';
import { grade, plotOf } from './grade';
import { moved, propose, type Solution } from './propose';

const RULES = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
/** One platform, at ±0,00. */
const flat = (rings: Pt[][]) => [{ level: 0, rings }];
const run = (it: Generator<undefined, Solution[]>): { list: Solution[]; tries: number } => { let tries = 0; for (;;) { const r = it.next(); if (r.done) return { list: r.value, tries }; tries++; } };
const slope = ground((x) => 100 + 0.1 * x);
const wide = plotOf(slope, [box(-40, -40, 80, 80)])!;
const by = (l: Solution[], aim: Solution['aims'][number]) => l.find((s) => s.aims.includes(aim));

describe('« Proposer »', () => {
  it('finds the middle of an even slope: as much dug as brought, without a wall, in one card', () => {
    const { list, tries } = run(propose(wide, flat([box(5, -5, 10, 10)]), RULES));
    expect(list).toHaveLength(1);
    expect(list[0].aims).toEqual(['balanced', 'free', 'least']);
    expect(list[0].level).toBeCloseTo(101, 1);
    expect(tries).toBeLessThan(130);
  });
  it('balances where the soil asks for gentler banks on one side', () => {
    const r = { margin: 0, fill: 3, cut: 1 };
    const s = by(run(propose(wide, flat([box(-5, -5, 10, 10)]), r)).list, 'balanced')!;
    expect(Math.abs(s.g.brought - s.g.dug)).toBeLessThan(2.5);
    expect(s.level).toBeLessThan(100);
  });
  it('takes away the wall at the limit when a level can, with the least earth that does', () => {
    // The high side of the building is 1 m from the limit: its natural ground there is 104 m.
    const plot = plotOf(slope, [box(-40, -40, 80, 80)])!;
    const rings = [box(29, -5, 10, 10)];
    const { list } = run(propose(plot, flat(rings), RULES));
    const [open, least] = [by(list, 'free')!, by(list, 'least')!];
    expect(open.g.walls.length + open.g.against.length).toBeLessThan(0.5);
    expect(open.level).toBeCloseTo(103.8, 1);
    expect(least.level).toBeLessThan(open.level - 0.1);
    // Nothing nearer to the least earth goes without a wall.
    expect(grade(plot, rings, open.level - 0.05, RULES)!.walls.length).toBeGreaterThan(0.5);
  });
  it('says when no level goes without a wall, and gives the lowest', () => {
    // From one limit to the other: 1 m of slope to hold on 10 m.
    const plot = plotOf(slope, [box(-5, -5, 10, 10)])!;
    const { list } = run(propose(plot, flat([box(-4, -4, 8, 8)]), RULES));
    expect(by(list, 'free')).toBeUndefined();
    const s = by(list, 'lowest')!;
    expect(s.level).toBeCloseTo(100, 1);
    expect(s.g.walls.high).toBeCloseTo(0.5, 1);
  });
  it('gives the least earth of all the levels', () => {
    const rings = [box(20, -10, 12, 25)];
    const plot = plotOf(ground((x, y) => 100 + 0.15 * x + 2 * Math.sin(y / 9)), [box(-30, -35, 70, 70)])!;
    const s = by(run(propose(plot, flat(rings), RULES)).list, 'least')!;
    for (let z = plot.low; z < plot.high; z += 0.07) expect(moved(s.g)).toBeLessThanOrEqual(moved(grade(plot, rings, z, RULES)!) + 0.01);
  });
  it('looks beyond the ground of the building when the least earth is there', () => {
    const [r, rings] = [{ margin: 0, fill: 3, cut: 1 }, [box(30, -5, 10, 10)]];
    const plot = plotOf(ground((x) => 100 + 0.42 * x), [box(-40, -40, 80, 80)])!;
    const s = by(run(propose(plot, flat(rings), r)).list, 'least')!;
    for (let z = 105; z < 117; z += 0.1) expect(moved(s.g)).toBeLessThanOrEqual(moved(grade(plot, rings, z, r)!) * 1.005);
  });
  it('proposes nothing on flat ground, nor for a building that is not there', () => {
    expect(run(propose(plotOf(ground(() => 100), [box(-40, -40, 80, 80)])!, flat([box(-5, -5, 10, 10)]), RULES)).list).toEqual([]);
    expect(run(propose(wide, [], RULES)).list).toEqual([]);
    expect(run(propose(wide, flat([box(100, 100, 5, 5)]), RULES)).list).toEqual([]);
  });
});
