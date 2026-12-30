import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import type { Ground } from '../site3d';
import { climb, finishedAt, grade, plotOf } from './grade';
import { propose, type Solution } from './propose';
import { bankHeights, checks, type SiteRisks } from './rules';

const RULES = { margin: 2, fill: 2, cut: 2 };
const STAIR = { ...RULES, steps: { high: 1, flat: 2 } };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const flat = plotOf(ground(() => 100), [box(-40, -40, 80, 80)])!;
const house = [box(-5, -5, 10, 10)];
/** One platform, at ±0,00. */
const alone = (rings: Pt[][]) => [{ level: 0, rings }];
const run = (it: Generator<undefined, Solution[]>): { list: Solution[]; tries: number } => { let tries = 0; for (;;) { const r = it.next(); if (r.done) return { list: r.value, tries }; tries++; } };
const none = { is: 'hors', text: 'rien' } as const;
const quiet: SiteRisks = { clay: none, caves: none, flood: none, water: none };

describe('banks in steps', () => {
  it('go up a bank, along a flat part, and again', () => {
    // 1 m of height over 2 m, then 2 m flat.
    for (const [e, h] of [[0, 0], [1, 0.5], [2, 1], [3, 1], [4, 1], [5, 1.5], [6, 2], [7.9, 2], [8, 2], [10, 3]]) expect(climb(e, 2, STAIR.steps)).toBeCloseTo(h, 9);
    expect(climb(Infinity, 2, STAIR.steps)).toBe(Infinity);
    expect(climb(3, 2)).toBe(1.5);
  });
  it('never come down, whatever the figures', () => {
    for (const s of [{ high: 0.5, flat: 1 }, { high: 0.7, flat: 1.3 }, { high: 3, flat: 10 }]) for (const r of [0.5, 1.7, 5]) {
      for (let e = 0, was = 0; e < 60; e += 0.01) { const h = climb(e, r, s); expect(h).toBeGreaterThanOrEqual(was - 1e-9); was = h; }
    }
  });
  it('shape the ground dug and brought, up to the natural one', () => {
    for (const [level, way] of [[97, 1], [103, -1]]) {
      const g = grade(flat, house, level, STAIR)!;
      // From the wall at x = 5: flat to 7, bank to 9, flat to 11, bank to 13, flat to 15, bank to 17.
      for (const [x, h] of [[6, 0], [8, 0.5], [9, 1], [10, 1], [11, 1], [12, 1.5], [14, 2], [16, 2.5], [17, 3], [25, 3]]) expect(finishedAt(g, [x, 0])).toBeCloseTo(level + way * h, 2);
      expect(g.walls.length).toBe(0);
    }
  });
  it('move more earth than one bank, and end in a wall where the parcel is short', () => {
    expect(grade(flat, house, 97, STAIR)!.dug).toBeGreaterThan(grade(flat, house, 97, RULES)!.dug);
    // 7 m from the wall to the limit: 2 m flat, a bank, 2 m flat, half a bank. 1.5 m are left to hold.
    const near = plotOf(ground(() => 100), [box(-40, -40, 52, 80)])!;
    const g = grade(near, house, 97, STAIR)!;
    expect(g.walls.high).toBeCloseTo(1.5, 1);
    expect(checks(g, STAIR, 'sable', quiet).find((c) => c.id === 'wall')).toMatchObject({ result: 'à justifier', why: expect.stringContaining('la place de finir') });
    // No step before this wall: nothing to say of steps.
    const low = grade(near, house, 99.2, STAIR)!;
    expect(checks(low, STAIR, 'sable', quiet).find((c) => c.id === 'wall')?.why ?? '').not.toContain('paliers');
  });
});

describe('what the list says of them', () => {
  it('counts the whole height, and is never « plausible »', () => {
    const g = grade(flat, house, 97, STAIR)!;
    expect(bankHeights(g, STAIR).cut.high).toBeCloseTo(3, 1);
    const all = checks(g, STAIR, 'gravier', quiet);
    expect(all.find((c) => c.id === 'steps')).toMatchObject({ result: 'à justifier', measure: '3 talus de 1,0 m au plus, 3,0 m en tout' });
    expect(all.some((c) => c.id === 'high')).toBe(false);
    expect(checks(grade(flat, house, 96, STAIR)!, STAIR, 'gravier', quiet).find((c) => c.id === 'steps')!.why).toContain('Plus de 3 m');
  });
  it('one step alone is an ordinary bank', () => {
    const all = checks(grade(flat, house, 99.2, STAIR)!, STAIR, 'gravier', quiet);
    expect(all.some((c) => c.id === 'steps')).toBe(false);
    expect(all.find((c) => c.id === 'high')!.result).toBe('plausible');
  });
  it('steps with natural ground between them still count together', () => {
    // The hill rises almost as fast as the stair: each flat part cuts into it by itself.
    const hill = plotOf(ground((x) => 100 + 0.26 * Math.max(0, x - 7)), [box(-40, -40, 80, 80)])!;
    const g = grade(hill, house, 100, STAIR)!;
    const parts = bankHeights(g, RULES).cut.high;
    const whole = bankHeights(g, STAIR).cut.high;
    expect(whole).toBeGreaterThan(parts + 0.5);
    // On opposite sides of the building, two banks do not weigh on each other.
    const sides = plotOf(ground((x) => (x <= -15 ? 104.5 : x >= 7 ? 101.5 : 100)), [box(-40, -40, 80, 80)])!;
    const west = plotOf(ground((x) => (x <= -15 ? 104.5 : 100)), [box(-40, -40, 80, 80)])!;
    expect(bankHeights(grade(sides, house, 100, STAIR)!, STAIR).cut.high).toBeCloseTo(bankHeights(grade(west, house, 100, STAIR)!, STAIR).cut.high, 1);
    // A terrace far away is still measured by itself.
    const far = plotOf(ground((x) => (x >= 25 ? 108 : 100)), [box(-40, -40, 80, 80)])!;
    expect(bankHeights(grade(far, house, 100, STAIR)!, STAIR).cut.high).toBeLessThan(5);
  });
});

describe('« Proposer »: the card in steps', () => {
  const steep = plotOf(ground((x) => 100 + 0.32 * x), [box(-60, -60, 120, 120)])!;
  it('comes when a bank is higher than 3 m, balanced, last', () => {
    const { list, tries } = run(propose(steep, alone([box(-7, -7, 14, 14)]), RULES));
    const s = list.at(-1)!;
    expect(s.aims).toEqual(['steps']);
    expect(s.rules.steps).toEqual(s.steps);
    const mine = { high: 1.5, flat: 3 };
    expect(run(propose(steep, alone([box(-7, -7, 14, 14)]), RULES, mine)).list.at(-1)!.rules.steps).toEqual(mine);
    expect(Math.abs(s.g.brought - s.g.dug) / s.g.dug).toBeLessThan(0.02);
    expect(list.filter((x) => x.steps)).toHaveLength(1);
    expect(tries).toBeLessThan(170);
  });
  it('does not come when banks are low, nor when steps were asked already', () => {
    const low = plotOf(ground((x) => 100 + 0.1 * x), [box(-40, -40, 80, 80)])!;
    expect(run(propose(low, alone(house), RULES)).list.some((s) => s.steps)).toBe(false);
    const { list } = run(propose(steep, alone([box(-7, -7, 14, 14)]), STAIR));
    expect(list.length).toBeGreaterThan(0);
    expect(list.some((s) => s.steps)).toBe(false);
    expect(list.every((s) => s.rules === STAIR)).toBe(true);
  });
});
