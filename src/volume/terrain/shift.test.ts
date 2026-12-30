import { describe, expect, it } from 'vitest';
import { allRings, type Block } from '../blocks';
import type { Pt } from '../frame';
import { areaOutsideAll, overlapArea } from '../shape';
import type { Ground } from '../site3d';
import { grade, platformsOf, plotOf, standing } from './grade';
import { moved, propose, type Solution } from './propose';
import { around, pivotOf, ROOM, shifted, told, type Around } from './shift';

const rules = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const block = (outline: Pt[], id = 1, from = 0): Block => ({ id, outline, holes: [], from, levels: 2, floorH: 3 });
const end = <T,>(it: Generator<undefined, T>): { r: T; tries: number } => { let tries = 0; for (;;) { const n = it.next(); if (n.done) return { r: n.value, tries }; tries++; } };
const run = (plot: Around['plot'], blocks: Block[], more: Partial<Around> = {}) => {
  const even = end(propose(plot, platformsOf(blocks), rules)).r.find((s) => s.aims.includes('balanced'))!;
  const here = even.g;
  return { here, ...end(around({ plot, blocks, rules, room: ROOM, here: { z: even.level, g: even.g }, kept: [], ...more })) };
};
const by = (l: Solution[], aim: Solution['aims'][number]) => l.find((s) => s.aims.includes(aim));

describe('the building slides and turns', () => {
  // Flat to the west of x = 0, then a slope.
  const edge = plotOf(ground((x) => 100 + 0.3 * Math.max(0, x)), [box(-40, -40, 80, 80)])!;
  it('slides off the slope, 3 m at most, as much dug as brought', () => {
    const blocks = [block(box(-7, -5, 10, 10))];
    const { r, here, tries } = run(edge, blocks, { room: { slide: 3, turn: 0 } });
    const s = by(r, 'moved')!;
    expect(s.move!.dx).toBeLessThan(-2);
    expect(Math.hypot(s.move!.dx, s.move!.dy)).toBeLessThanOrEqual(3.001);
    expect(s.move!.deg).toBe(0);
    expect(moved(s.g)).toBeLessThan(moved(here) * 0.7);
    expect(Math.abs(s.g.brought - s.g.dug)).toBeLessThan(2.5);
    // What the card says is what will be drawn.
    const again = grade(edge, standing(s.blocks!), s.level, rules)!;
    expect(again.dug).toBeCloseTo(s.g.dug, 6);
    expect(tries).toBeLessThan(260);
  });
  it('turns a long building along the slope', () => {
    // 10° away from the level lines, which run along y.
    const hill = plotOf(ground((x) => 100 + 0.2 * x), [box(-40, -40, 80, 80)])!;
    const straight = [block(box(-4, -15, 8, 30))];
    const { r } = run(hill, shifted(straight, [0, 0], { dx: 0, dy: 0, deg: 10 }), { room: { slide: 0, turn: 15 } });
    const s = by(r, 'moved')!;
    expect(Math.abs(s.move!.deg + 10)).toBeLessThanOrEqual(2);
    expect([s.move!.dx, s.move!.dy]).toEqual([0, 0]);
  });
  it('goes away from the limit to need less wall', () => {
    const plot = plotOf(ground((x) => 100 + 0.12 * x), [box(-20, -20, 40, 40)])!;
    const { r, here } = run(plot, [block(box(10.5, -5, 8, 10))]);
    expect(here.walls.length).toBeGreaterThan(0.5);
    const s = by(r, 'cleared')!;
    expect(s.move!.dx).toBeLessThan(0);
    expect(s.g.walls.high).toBeLessThan(here.walls.high);
  });
  it('never leaves the parcel, nor covers more of a building that stays', () => {
    const blocks = [block(box(-7, -5, 10, 10)), block(box(-6, -4, 5, 5), 2, 6)];
    const tight = plotOf(edge.ground, [box(-8, -6, 40, 12)])!;
    for (const s of run(tight, blocks).r) expect(areaOutsideAll(allRings(s.blocks!), tight.land)).toBeLessThan(0.06);
    const barn = box(-12, -10, 4, 20);
    for (const s of run(edge, blocks, { kept: [barn] }).r) {
      expect(overlapArea(allRings(s.blocks!), [barn])).toBeLessThan(0.06);
      // All of it moves as one.
      expect(s.blocks!).toHaveLength(2);
      const d = (b: Block[]) => Math.hypot(b[0].outline[0][0] - b[1].outline[0][0], b[0].outline[0][1] - b[1].outline[0][1]);
      expect(d(s.blocks!)).toBeCloseTo(d(blocks), 9);
      expect(s.blocks![1].from).toBe(6);
    }
  });
  it('a building partly outside never goes onto another neighbour’s land', () => {
    const corner = plotOf(ground((x, y) => 100 + 0.3 * Math.max(0, x) + 0.2 * Math.max(0, y)), [box(-8, -8, 40, 40)])!;
    // 1 m over the south side.
    const first = box(-7, -9, 10, 10);
    for (const s of run(corner, [block(first)]).r) expect(areaOutsideAll(allRings(s.blocks!), [...corner.land, first])).toBeLessThan(0.06);
  });
  it('does not offer to move for a smaller wall when a level goes without any', () => {
    const plot = plotOf(ground((x) => 100 + 0.12 * x), [box(-20, -20, 40, 40)])!;
    for (const s of run(plot, [block(box(10.5, -5, 8, 10))], { freeHere: true }).r) if (s.aims.includes('cleared')) expect(s.g.walls.length + s.g.against.length).toBeLessThan(0.5);
  });
  it('says nothing when moving gains nothing', () => {
    const even = plotOf(ground((x) => 100 + 0.1 * x), [box(-60, -60, 120, 120)])!;
    expect(run(even, [block(box(-5, -5, 10, 10))], { room: { slide: 3, turn: 0 } }).r).toEqual([]);
    expect(run(edge, [block(box(-7, -5, 10, 10))], { room: { slide: 0, turn: 0 } }).r).toEqual([]);
  });
  it('can be stopped, and gives what it has', () => {
    let asked = 0;
    const { tries } = run(edge, [block(box(-7, -5, 10, 10))], { enough: () => ++asked > 3 });
    expect(tries).toBeLessThan(45);
  });
  it('keeps the drawing as it was', () => {
    const blocks = [block(box(-7, -5, 10, 10))];
    const was = JSON.stringify(blocks);
    run(edge, blocks);
    expect(JSON.stringify(blocks)).toBe(was);
    expect(pivotOf(blocks)).toEqual([-2, 0]);
  });
});

it('says a move in words', () => {
  expect(told({ dx: 1.6, dy: 0, deg: 0 })).toBe('glisse de 1,6 m vers l’est');
  expect(told({ dx: -1, dy: -1, deg: -4 })).toBe('glisse de 1,4 m vers le sud-ouest et tourne de 4° dans le sens des aiguilles d’une montre');
  expect(told({ dx: 0, dy: 0, deg: 2.5 })).toBe('tourne de 2,5° dans le sens inverse des aiguilles d’une montre');
});
