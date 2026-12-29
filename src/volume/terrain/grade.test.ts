import { describe, expect, it } from 'vitest';
import { createModel, oneBlock } from '../model';
import type { Pt } from '../frame';
import { groundAt, type Ground } from '../site3d';
import { cubic, finishedAt, grade, meanUnder, plotOf, readGrid, shares, standing } from './grade';

const RULES = { margin: 2, fill: 1.5, cut: 1 };

const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const turned = (r: Pt[], deg: number): Pt[] => { const a = (deg * Math.PI) / 180; return r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]); };
const flat = ground(() => 100);
const slope = ground((x) => 100 + 0.2 * x);
const land = [box(-31.3, -28.7, 63.1, 58.2)];
const near = (a: number, b: number, share = 0.01) => expect(Math.abs(a / b - 1)).toBeLessThan(share);

describe('shares of cells', () => {
  it('is exact for a turned building with a courtyard', () => {
    const [out, court] = [turned(box(-7.3, -5.1, 14, 11), 27), turned(box(-2, -2, 4, 3), 27).reverse()];
    const s = shares([out, court], -20, 20, 0.5, 80, 80);
    near(s.reduce((a, b) => a + b, 0) * 0.25, 14 * 11 - 12, 1e-5);
    expect(Math.max(...s)).toBeLessThanOrEqual(1);
  });
});

describe('finished ground', () => {
  const plot = plotOf(flat, land)!;
  it('lies on the lines of IGN’s ground', () => {
    expect(plot.step).toBe(0.5);
    expect([plot.x0 % 2.5, plot.y1 % 2.5].map(Math.abs)).toEqual([0, 0]);
    near(plot.share.reduce((a, b) => a + b, 0) * 0.25, 63.1 * 58.2, 1e-5);
    near(plot.limit.reduce((s, [a, b]) => s + Math.hypot(b[0] - a[0], b[1] - a[1]), 0), 2 * (63.1 + 58.2), 1e-6);
  });
  it('has the volume of the exact shape, brought and dug', () => {
    const rings = [turned(box(-10, -5, 20, 10), 17)];
    // Flat part, banks along the sides, a part of a cone at each corner.
    const exact = (h: number, b: number) => 200 * h + 60 * 0.5 * h * h * b + (Math.PI / 3) * b * b * h ** 3;
    near(grade(plot, rings, 102, { ...RULES, margin: 0 })!.brought, exact(2, 1.5));
    const down = grade(plot, rings, 97, { ...RULES, margin: 0 })!;
    near(down.dug, exact(3, 1));
    expect(down.brought).toBe(0);
    expect(down.deepest).toBeCloseTo(3, 4);
    expect(down.walls.length).toBe(0);
  });
  it('keeps the banks out of a courtyard too small for them, and fills it', () => {
    const wide = grade(plot, [box(-10, -10, 20, 20), box(-1, -1, 2, 2).reverse()], 103, { ...RULES, margin: 0 })!;
    expect(finishedAt(wide, [0, 0])).toBeCloseTo(103 - 1 / 1.5, 3);
    expect(finishedAt(grade(plot, [box(-10, -10, 20, 20), box(-1, -1, 2, 2).reverse()], 103, { ...RULES, margin: 1.5 })!, [0, 0])).toBeCloseTo(103, 3);
  });
  it('does not tremble while the building slides', () => {
    const at = Array.from({ length: 21 }, (_, i) => grade(plot, [turned(box(-6, -5, 12, 10), 31).map(([x, y]): Pt => [x + i * 0.05, y + i * 0.03])], 101.5, RULES)!.brought);
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.005 * at[0]);
  });
  it('never touches the ground outside the parcel, and makes walls at its limit', () => {
    const p = plotOf(slope, land)!;
    const g = grade(p, [box(20, -8, 11, 16)], 100, RULES)!;
    for (let i = 0; i < 400; i++) {
      const q: Pt = [((i * 37) % 200) - 100, ((i * 71) % 200) - 100];
      const out = q[0] < land[0][0][0] || q[0] > land[0][1][0] || q[1] < land[0][0][1] || q[1] > land[0][2][1];
      if (out) expect(finishedAt(g, q)).toBe(groundAt(slope, q));
    }
    // 6.36 m of difference at the east limit, held by a wall.
    expect(g.walls.high).toBeCloseTo(0.2 * 31.8, 1);
    expect(g.walls.length).toBeGreaterThan(18);
    expect(finishedAt(g, [31.7, 0])).toBeCloseTo(100, 3);
  });
  it('is continuous on the parcel: no step steeper than its banks', () => {
    const p = plotOf(slope, land)!;
    const g = grade(p, [[[-9, -9], [9, -9], [9, 0], [0, 0], [0, 9], [-9, 9]]], 101, RULES)!;
    for (let r = 0; r < p.ny; r++) for (let c = 0; c < p.nx; c++) {
      const i = r * (p.nx + 1) + c;
      expect(Math.abs(g.f[i + 1] - g.f[i])).toBeLessThan(0.5 / RULES.cut + 0.001);
      expect(Math.abs(g.f[i + p.nx + 1] - g.f[i])).toBeLessThan(0.5 / RULES.cut + 0.001);
    }
  });
  it('brings more as the level rises', () => {
    const p = plotOf(slope, land)!;
    const gap = [96, 98, 100, 102, 104].map((z) => { const g = grade(p, [box(-8, -6, 16, 12)], z, RULES)!; return g.brought - g.dug; });
    expect([...gap].sort((a, b) => a - b)).toEqual(gap);
  });
  it('answers nothing without a building on the parcel', () => {
    expect(grade(plot, [], 100, RULES)).toBeNull();
    expect(grade(plot, [box(100, 100, 10, 10)], 100, RULES)).toBeNull();
    expect(plotOf(flat, [box(300, 300, 10, 10)])).toBeNull();
  });
});

describe('level at the middle', () => {
  it('is the mean of the ground under what stands on the lowest floor', () => {
    expect(meanUnder(slope, [turned(box(4, -6, 12, 9), 0)])).toBeCloseTo(102, 2);
    expect(meanUnder(slope, [])).toBeNull();
    const [b] = oneBlock(box(0, 0, 10, 10), 2, 3);
    expect(standing([b, { ...b, id: 2, from: 6 }])).toHaveLength(1);
  });
  it('counts what two volumes share once, and follows a slide evenly', () => {
    expect(meanUnder(slope, [box(0, 0, 10, 10), box(5, 0, 10, 10)])).toBeCloseTo(101.5, 2);
    for (let i = 1; i < 40; i++) expect(meanUnder(slope, [box(i * 0.05, 0.02, 7.3, 6.1)])).toBeCloseTo(100 + 0.2 * (i * 0.05 + 3.65), 1);
  });
});

it('reads the grid as IGN’s ground where nothing is done', () => {
  const p = plotOf(slope, land)!;
  expect(readGrid(p, p.n, [3.21, -7.4])).toBeCloseTo(groundAt(slope, [3.21, -7.4]), 3);
});
it('rounds the cubic metres', () => {
  expect([1, 43, 97, 846].map(cubic)).toEqual(['moins de 5 m³', '45 m³', '95 m³', '850 m³']);
});
it('is quick enough to follow a hand', () => {
  const p = plotOf(slope, [box(-58, -58, 116, 116)])!;
  // The quickest of twelve: what else the machine does at that moment is not counted.
  let each = Infinity;
  for (let i = 0; i < 12; i++) {
    const t = performance.now();
    grade(p, [turned(box(-10 + i, -8, 20, 16), 12)], 100, RULES);
    each = Math.min(each, performance.now() - t);
  }
  console.log(`grade ${p.nx} × ${p.ny}: ${each.toFixed(1)} ms`);
  expect(each).toBeLessThan(60);
});

describe('a level that follows the building', () => {
  const start = { blocks: oneBlock(box(0, 0, 10, 10), 2, 3), baseZ: 101, testRule: false, testSides: [] };
  const by = (d: number) => [{ ...start.blocks[0], outline: box(d, 0, 10, 10) }];
  it('moves with it in one step, and goes back in one', () => {
    const m = createModel(start);
    m.follow((b) => meanUnder(slope, standing(b)));
    m.drag({ blocks: by(5) });
    m.drag({ blocks: by(10) });
    expect(m.project.baseZ).toBeCloseTo(103, 2);
    m.endDrag();
    expect(m.undo()).toBe(true);
    expect(m.project).toBe(start);
    expect(m.canUndo()).toBe(false);
  });
  it('stays when a level is given, when nothing stands on it, or without a rule', () => {
    const m = createModel(start);
    m.follow((b) => meanUnder(slope, standing(b)));
    m.edit({ blocks: by(10), baseZ: 90 });
    expect(m.project.baseZ).toBe(90);
    m.edit({ blocks: [{ ...by(10)[0], from: 3 }] });
    expect(m.project.baseZ).toBe(90);
    m.follow(null);
    m.edit({ blocks: by(0) });
    expect(m.project.baseZ).toBe(90);
  });
  it('comes back to where it was when a drag is given up', () => {
    const m = createModel(start);
    m.follow((b) => meanUnder(slope, standing(b)));
    m.drag({ blocks: by(10) });
    m.dropDrag(start.blocks);
    expect(m.project).toBe(start);
  });
});

describe('found by the review', () => {
  it('counts the building’s own walls on the limit apart', () => {
    const own = [box(-6, -12, 12, 24)];
    const g = grade(plotOf(slope, own)!, own, 100, RULES)!;
    expect(g.walls.length).toBe(0);
    expect(g.against.length).toBeGreaterThan(40);
  });
  it('works one piece of the parcel only, when the building stands on that one', () => {
    const two = [box(-20, -10, 20, 20), box(2, -10, 10, 20)];
    const full = plotOf(flat, two)!;
    const rings = [box(-12, -5, 11, 10)];
    const g = grade(full, rings, 102, RULES)!;
    expect(finishedAt(g, [2.5, 0])).toBe(100);
    expect(g.brought).toBeCloseTo(grade(plotOf(flat, [two[0]])!, rings, 102, RULES)!.brought, 3);
    expect(grade(full, [box(-3, -5, 8, 10)], 102, RULES)!.plot).toBe(full);
  });
  it('does not work the parcel for a building beside it', () => {
    expect(grade(plotOf(flat, land)!, [box(33, 0, 8, 8)], 102, RULES)).toBeNull();
  });
  it('waits for the hand to let go before counting other volumes', () => {
    const [a] = oneBlock(box(-15, 0, 10, 10), 2, 3);
    const m = createModel({ blocks: [a, { ...a, id: 2, outline: box(5, 0, 10, 10) }], baseZ: 100, testRule: false, testSides: [] });
    m.follow((b, start) => { const ids = (start ?? b).filter((x) => x.from === 0).map((x) => x.id); return meanUnder(slope, b.filter((x) => ids.includes(x.id)).map((x) => x.outline)); });
    m.drag({ blocks: m.project.blocks.map((b) => (b.id === 2 ? { ...b, from: 0.1 } : b)) });
    expect(m.project.baseZ).toBeCloseTo(100, 2);
    m.endDrag();
    expect(m.project.baseZ).toBeCloseTo(98, 2);
    m.undo();
    expect(m.project.baseZ).toBe(100);
  });
});
