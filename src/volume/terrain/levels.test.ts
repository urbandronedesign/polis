/** Several platforms on one parcel (design/platforms-plan.md §2). */
import { describe, expect, it } from 'vitest';
import type { Block } from '../blocks';
import { oneBlock } from '../model';
import type { Pt } from '../frame';
import type { Ground } from '../site3d';
import { finishedAt, grade, gradeAll, platformsOf, plotOf, type Finished, type Platform } from './grade';
import { STEPS, type Rules } from './part';
import { bankHeights, checks, notChecked, type SiteRisks } from './rules';

const RULES: Rules = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const turned = (r: Pt[], deg: number): Pt[] => { const a = (deg * Math.PI) / 180; return r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]); };
const flat = ground(() => 100);
const wide = [box(-60, -45, 120, 90)];
const at = (level: number, ...rings: Pt[][]): Platform => ({ level, rings });
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gap = (g: Finished) => g.brought - g.dug;

/**
 * The plan's formula written again, plainly, for straight boxes: how far the ground is from it at worst, and the steps that no
 * wall, no building and no bank explains.
 */
function compared(g: Finished, all: Platform[], rules: Rules): { far: number; odd: number } {
  const { nx, ny, step, x0, y1, share, n } = g.plot;
  const w = nx + 1;
  const climb = (e: number, r: number) => { if (!rules.steps) return e / r; const l = rules.steps.high * r + rules.steps.flat; const k = Math.floor(e / l); return k * rules.steps.high + Math.min(rules.steps.high, (e - k * l) / r); };
  const held = new Uint8Array(n.length);
  let [far, odd] = [0, 0];
  for (let i = 0; i < n.length; i++) {
    const [x, y] = [x0 + (i % w) * step, y1 - Math.floor(i / w) * step];
    const near = all.map((p) => {
      const d = Math.min(...p.rings.map((q) => Math.hypot(Math.max(q[0][0] - x, 0, x - q[1][0]), Math.max(q[0][1] - y, 0, y - q[2][1]))));
      const e = Math.max(0, d - rules.margin);
      const g2 = climb(e, Math.max(rules.fill, rules.cut));
      return { d, z: p.level, low: Math.min(p.level - g2, Math.max(n[i], p.level - climb(e, rules.fill))), high: Math.max(p.level + g2, Math.min(n[i], p.level + climb(e, rules.cut))) };
    });
    const a = near.reduce((s, p) => (p.low > s.low ? p : s));
    const b = near.reduce((s, p) => (p.high < s.high ? p : s));
    const c = near.reduce((s, p) => (p.d < s.d ? p : s));
    const inner = near.filter((_, k) => all[k].rings.some((q) => x > q[0][0] && x < q[1][0] && y > q[0][1] && y < q[2][1]));
    const z = inner.length ? Math.min(...inner.map((p) => p.z)) : a.low <= b.high ? Math.min(Math.max(n[i], a.low), b.high) : Math.min(Math.max(a.d <= b.d ? a.low : b.high, c.low), c.high);
    held[i] = Number(a.low > b.high - 1e-6);
    if (g.plot.where[i]) far = Math.max(far, Math.abs(z - g.f[i]));
  }
  const most = step / Math.min(rules.fill, rules.cut) + 0.001;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    if (share[r * nx + c] < 1) continue;
    const i = r * w + c;
    for (const j of [i + 1, i + w]) if (Math.abs(g.f[i] - g.f[j]) > most && !held[i] && !held[j]) odd++;
  }
  return { far, odd };
}

describe('volumes at several levels', () => {
  const [a] = oneBlock(box(0, 0, 10, 10), 2, 3);
  const b = (id: number, x: number, from: number, ground?: true): Block => ({ ...a, id, outline: box(x, 0, 10, 10), from, ...(ground && { ground }) });
  it('are gathered level by level, the lowest first', () => {
    const got = platformsOf([b(1, 0, 0, true), b(2, 20, -1.5, true), b(3, 40, 0, true), b(4, 60, 3)]);
    expect(got.map((p) => [p.level, p.rings.length])).toEqual([[-1.5, 1], [0, 2]]);
  });
  it('keep the rings of a platform that did not move', () => {
    const [p, q] = [b(1, 0, 0, true), b(2, 20, -1.5, true)];
    expect(platformsOf([p, { ...q, outline: box(21, 0, 10, 10) }])[1].rings).toBe(platformsOf([p, q])[1].rings);
    expect(platformsOf([{ ...p, holes: [box(2, 2, 3, 3).reverse()] }])[0].rings).not.toBe(platformsOf([p])[0].rings);
  });
});

describe('ground between platforms', () => {
  const plot = plotOf(flat, wide)!;
  it('is that of one platform when the levels are the same, in one group or two', () => {
    const slope = plotOf(ground((x, y) => 100 + 0.15 * x - 0.05 * y), wide)!;
    const [p, q] = [box(-12, -5, 10, 10), box(4, -7, 9, 12)];
    const one = grade(slope, [p, q], 101, RULES)!;
    const two = gradeAll(slope, [at(101, p), at(101, q)], RULES)!;
    expect(two.f).toEqual(one.f);
    expect([two.dug, two.brought, two.between.length, two.buried.length]).toEqual([one.dug, one.brought, 0, 0]);
  });
  it('finds the earth of the plan: three volumes on a slope of 20 %', () => {
    const slope = plotOf(ground((x) => 100 + 0.2 * x), wide)!;
    const row = (space: number) => [-1, 0, 1].map((k) => at(100 + 0.2 * k * (12 + space), box(-6 + k * (12 + space), -6, 12, 12)));
    const whole = grade(slope, [box(-18, -6, 36, 12)], 100, RULES)!;
    const [touch, apart] = [gradeAll(slope, row(0), RULES)!, gradeAll(slope, row(3), RULES)!];
    for (const g of [touch, apart]) { expect(g.dug).toBeLessThan(whole.dug / 3); expect(g.brought).toBeLessThan(whole.brought / 3); }
    expect(touch.buried.high).toBeCloseTo(2.4, 2);
    // Half a cell at most at each of the four ends.
    expect(Math.abs(touch.buried.length - 24)).toBeLessThan(1.1);
    // The same slope on both sides: as much dug as brought.
    for (const g of [whole, touch, apart]) expect(Math.abs(gap(g))).toBeLessThan(30);
    expect(apart.between.high).toBeCloseTo(3, 1);
    expect(apart.buried.length).toBe(0);
  });
  it('measures a wall by its true length, however it is turned', () => {
    // 3 m apart, 2 m of flat ground each. Worked out apart, along the line at equal distance: 26.99 m are higher than 20 cm.
    const all = [0, 17, 30, 45, 73].map((deg) => gradeAll(plot, [at(100, turned(box(-13.5, -10, 12, 20), deg)), at(102, turned(box(1.5, -10, 12, 20), deg))], RULES)!.between);
    for (const w of all) { expect(w.high).toBeCloseTo(2, 2); expect(Math.abs(w.length - 26.99)).toBeLessThan(0.7); }
    const buried = [0, 17, 45].map((deg) => gradeAll(plot, [at(100, turned(box(-12, -10, 12, 20), deg)), at(102, turned(box(0, -10, 12, 20), deg))], RULES)!.buried.length);
    for (const l of buried) expect(Math.abs(l - 20)).toBeLessThan(0.7);
  });
  it('sees the wall in a gap narrower than its cells', () => {
    const g = gradeAll(plot, [at(100, box(-12.2, -10, 12, 20)), at(102, box(0.1, -10, 12, 20))], RULES)!;
    expect(g.between.length).toBeGreaterThan(19.5);
    expect(g.buried.length).toBeLessThan(0.5);
  });
  it('gives the lower level where two volumes overlap on plan', () => {
    const g = gradeAll(plot, [at(103, box(-10, -5, 12, 10)), at(101, box(-1, -5, 12, 10))], RULES)!;
    expect(finishedAt(g, [0.5, 0])).toBe(101);
    expect(finishedAt(g, [-5, 0])).toBe(103);
    expect(Math.abs(g.buried.length - 10)).toBeLessThan(0.6);
    expect(g.level).toBe(101);
  });
  it('keeps the ground of a volume caught between a high one and a low one', () => {
    const g = gradeAll(plot, [at(105, box(-13, -5, 12, 10)), at(102, box(0, -5, 1, 10)), at(100, box(2, -5, 12, 10))], RULES)!;
    // Beside the middle one, its own ground: neither the 105 of its left nor the 100 of its right.
    expect(finishedAt(g, [-0.2, 0])).toBeGreaterThanOrEqual(102);
    expect(finishedAt(g, [0.5, 0])).toBe(102);
    expect(g.between.high).toBeLessThan(3.01);
  });
  it('is the formula of the plan, makes no step that nothing explains, and brings more as all rise together', () => {
    const next = random(7);
    let [far, odd, fell, layouts] = [0, 0, 0, 0];
    const t = performance.now();
    while (layouts < 150 && (layouts < 30 || performance.now() - t < 12000)) {
      layouts++;
      const slope = plotOf(ground((x) => 100 + (layouts % 5) * 0.07 * x), [box(-30, -22, 60, 44)])!;
      const rules: Rules = { margin: next() * 3, fill: 1 + next() * 2, cut: 1 + next() * 2, ...(next() < 0.4 && { steps: { high: 0.5 + next() * 2, flat: 1 + next() * 3 } }) };
      const all = Array.from({ length: 2 + Math.floor(next() * 3) }, () => at(96 + next() * 8, box(-28 + next() * 40, -20 + next() * 28, 4 + next() * 12, 4 + next() * 8)));
      const g = gradeAll(slope, all, rules)!;
      const c = compared(g, all, rules);
      far = Math.max(far, c.far);
      odd += c.odd;
      if (gap(gradeAll(slope, all.map((p) => ({ ...p, level: p.level + 0.5 })), rules)!) < gap(g) - 0.05) fell++;
    }
    expect(far).toBeLessThan(1e-3);
    expect([odd, fell]).toEqual([0, 0]);
  });
  it('does not tremble while one volume slides beside another', () => {
    const got = Array.from({ length: 41 }, (_, i) => gradeAll(plot, [at(101.5, turned(box(-13, -5, 12, 10), 31)), at(103, turned(box(2, -5, 10, 10), 31).map(([x, y]): Pt => [x + i * 0.05, y + i * 0.03]))], RULES)!);
    const jump = (of: (g: Finished) => number) => Math.max(...got.slice(1).map((g, i) => Math.abs(of(g) - of(got[i]))));
    expect(jump((g) => g.brought)).toBeLessThan(0.02 * got[0].brought);
    // Its end fades under 20 cm: a cell or two at a time.
    expect(jump((g) => g.between.length)).toBeLessThan(1.5);
  });
});

describe('near the limit and round the neighbour’s land', () => {
  it('walls on the limit are not counted between platforms, and the other way round', () => {
    const own = [box(-14, -10, 28, 20)];
    const g = gradeAll(plotOf(flat, own)!, [at(102, box(-13, -10, 12, 20)), at(104, box(1.5, -10, 12, 20))], RULES)!;
    // 20 m between the two volumes, from one limit to the other.
    expect(Math.abs(g.between.length - 20)).toBeLessThan(0.3);
    expect(g.between.high).toBeCloseTo(2, 2);
    expect(g.walls.length + g.against.length).toBeGreaterThan(80);
    expect(finishedAt(g, [-15, 0])).toBe(100);
  });
  it('each platform goes round the neighbour by itself', () => {
    // A U: two arms, the neighbour between them. One volume in each arm, far apart by the land.
    const u: Pt[][] = [[[-20, -20], [20, -20], [20, 20], [4, 20], [4, -10], [-4, -10], [-4, 20], [-20, 20]]];
    const p = plotOf(flat, u)!;
    const [l, r] = [box(-12, 8, 7, 8), box(5, 8, 7, 8)];
    const g = gradeAll(p, [at(101, l), at(104, r)], RULES)!;
    const [left, right] = [grade(p, [l], 101, RULES)!, grade(p, [r], 104, RULES)!];
    // In the arms, each as if alone: straight, they would be 10 m from each other.
    for (const [q, alone] of [[[-10, 5], left], [[-4.5, 12], left], [[10, 5], right], [[4.5, 12], right]] as [Pt, Finished][]) expect(finishedAt(g, q)).toBeCloseTo(finishedAt(alone, q), 4);
    expect(g.between.length).toBe(0);
    expect(gap(g)).toBeCloseTo(gap(left) + gap(right), 1);
  });
  it('works the pieces of the parcel that a platform stands on, and those only', () => {
    const p = plotOf(flat, [box(-30, -10, 20, 20), box(-5, -10, 20, 20), box(20, -10, 20, 20)])!;
    const [l, r] = [at(102, box(-22, -4, 8, 8)), at(97, box(2, -4, 8, 8))];
    const g = gradeAll(p, [l, r], RULES)!;
    expect(g.plot.parts).toHaveLength(2);
    expect(finishedAt(g, [21, 0])).toBe(100);
    expect(g.brought).toBeCloseTo(grade(p, l.rings, 102, RULES)!.brought, 2);
    expect(g.dug).toBeCloseTo(grade(p, r.rings, 97, RULES)!.dug, 2);
  });
  it('leaves out a platform beside the parcel', () => {
    const p = plotOf(flat, [box(-20, -20, 40, 40)])!;
    const g = gradeAll(p, [at(102, box(-5, -5, 10, 10)), at(90, box(22, -5, 8, 10))], RULES)!;
    expect(g.platforms.map((x) => x.level)).toEqual([102]);
    expect(g.f).toEqual(grade(p, [box(-5, -5, 10, 10)], 102, RULES)!.f);
    expect(gradeAll(p, [at(90, box(22, -5, 8, 10))], RULES)).toBeNull();
  });
});

describe('found by the review of several platforms', () => {
  const turn = (deg: number, parcel: Pt[], ...all: Platform[]) => gradeAll(plotOf(flat, [turned(parcel, deg)])!, all.map((p) => ({ ...p, rings: p.rings.map((r) => turned(r, deg)) })), RULES)!;
  it('a wall that meets a turned limit is no high bank', () => {
    for (const deg of [0, 30, 45, 60]) {
      const h = bankHeights(turn(deg, box(-20, -11, 40, 22), at(98, box(-16, -10, 12, 20)), at(103, box(4, -10, 12, 20))), RULES);
      expect(Math.max(h.cut.high, h.fill.high)).toBeLessThan(1.4);
    }
  });
  it('brought earth never stands at the slope of dug ground, nor the other way round', () => {
    const plot = plotOf(flat, wide)!;
    const two = (a: number, b: number, rules: Rules) => gradeAll(plot, [at(a, box(-15, -6, 12, 12)), at(b, box(3, -6, 12, 12))], rules)!;
    const steepest = (g: Finished) => { let s = 0; const w = g.plot.nx + 1; const r = Math.round(g.plot.y1 / 0.5) * w; for (let c = 0; c < g.plot.nx; c++) { const d = Math.abs(g.f[r + c] - g.f[r + c + 1]); if (d < 0.8) s = Math.max(s, d / 0.5); } return s; };
    const rock = { margin: 2, fill: 1.5, cut: 1 };
    const up = two(102, 105, rock);
    expect(up.dug).toBe(0);
    expect(bankHeights(up, rock).cut.high).toBe(0);
    expect(steepest(up)).toBeLessThanOrEqual(1 / 1.5 + 0.001);
    const other = { margin: 2, fill: 1, cut: 2 };
    const down = two(95, 98, other);
    expect(down.brought).toBe(0);
    expect(bankHeights(down, other).fill.high).toBe(0);
    expect(steepest(down)).toBeLessThanOrEqual(0.501);
  });
  it('measures a wall along the limit, less than a cell away', () => {
    const long = [0.3, 0.4, 0.5, 0.8, 3].map((y) => gradeAll(plotOf(flat, [[[-30, -20], [30, -20], [30, y], [-30, y]]])!, [at(98, box(-10, -8.2, 20, 8)), at(101, box(-10, 0.2, 20, 8))], RULES)!.between.length);
    for (const l of long) expect(Math.abs(l - 29.59)).toBeLessThan(0.7);
  });
  it('makes no wall across a strip of the neighbour’s land', () => {
    for (const w of [0.3, 0.6, 0.8, 1.2]) for (const x of [0, 0.13, 0.31]) {
      const land: Pt[] = [[-20, -12], [20, -12], [20, 12], [x + w / 2, 12], [x + w / 2, -10], [x - w / 2, -10], [x - w / 2, 12], [-20, 12]];
      const g = gradeAll(plotOf(flat, [land])!, [at(98, box(-14, -10, 12, 20)), at(103, box(2, -10, 12, 20))], RULES)!;
      expect(Math.abs(g.between.length - 2)).toBeLessThan(0.6);
      // Farther from the passage, the banks have the room to meet: nothing is left between them.
      const far = gradeAll(plotOf(flat, [land])!, [at(98, box(-14, -1, 12, 11)), at(103, box(2, -1, 12, 11))], RULES)!;
      expect([far.between.length, far.between.high]).toEqual([0, 0]);
    }
  });
  it('is under a volume, even at the very edge of another', () => {
    const g = gradeAll(plotOf(flat, wide)!, [at(98, box(-10, 0, 10, 10)), at(100, box(0, 0, 4, 10)), at(104, box(5, 0, 10, 10))], RULES)!;
    const two = gradeAll(plotOf(flat, wide)!, [at(98, box(-10, 0, 10, 10)), at(100, box(0, 0, 4, 10))], RULES)!;
    expect(finishedAt(g, [0, 5])).toBe(finishedAt(two, [0, 5]));
  });
});

describe('what the list says of several platforms', () => {
  const plot = plotOf(flat, wide)!;
  const none = { is: 'hors' as const, text: '' };
  const quiet: SiteRisks = { clay: none, caves: none, flood: none, water: none };
  const g = gradeAll(plot, [at(98, box(-20, -6, 12, 12)), at(103, box(-4, -6, 12, 12))], RULES)!;
  it('measures each bank from its own platform', () => {
    const h = bankHeights(g, RULES);
    expect(h.cut.high).toBeGreaterThan(1.7);
    expect(h.cut.high).toBeLessThan(2.1);
    expect(h.fill.high).toBeGreaterThan(2.7);
    expect(h.fill.high).toBeLessThan(4);
  });
  it('is never « plausible »', () => {
    const list = checks(g, RULES, 'gravier', quiet);
    expect(list.some((c) => c.result === 'plausible')).toBe(false);
    expect(list.find((c) => c.id === 'between')!.title).toBe('Murs entre plateformes');
    expect(checks(gradeAll(plot, [at(100, box(-12, -6, 12, 12)), at(102, box(0, -6, 12, 12))], RULES)!, RULES, 'gravier', quiet).some((c) => c.id === 'buried')).toBe(true);
    expect(notChecked(g)).toContain('entre les niveaux');
    expect(notChecked(grade(plot, [box(0, 0, 5, 5)], 101, RULES)!)).not.toContain('entre les niveaux');
  });
});

it('is quick enough to follow a hand, with four platforms', () => {
  const p = plotOf(ground((x) => 100 + 0.2 * x), [box(-58, -58, 116, 116)])!;
  // An inward corner: distances go round it, the slowest case.
  const l = plotOf(ground((x) => 100 + 0.2 * x), [[[-58, -58], [58, -58], [58, 58], [10, 58], [10, 30], [-58, 30]]])!;
  const best = (run: (i: number) => void) => { let t = Infinity; for (let i = 0; i < 12; i++) { const s = performance.now(); run(i); t = Math.min(t, performance.now() - s); } return t; };
  const four = (i: number) => [-2, -1, 0].map((k) => at(100 + 3 * k, turned(box(-8 + k * 15, -8, 12, 16), 5))).concat(at(103, turned(box(8 + i * 0.1, -8, 12, 16), 5)));
  const kept = four(0);
  const times = [p, l].map((q) => [best((i) => grade(q, [turned(box(-10 + i, -8, 20, 16), 12)], 100, RULES)), best((i) => gradeAll(q, [...kept.slice(0, 3), four(i)[3]], RULES)), best((i) => gradeAll(q, four(i), RULES)), best((i) => gradeAll(q, kept.map((x) => ({ ...x, level: x.level + i * 0.1 })), { ...RULES, steps: STEPS }))]);
  console.log(times.map((t) => `one ${t[0].toFixed(1)} · one of four slides ${t[1].toFixed(1)} · all four ${t[2].toFixed(1)} · all rise ${t[3].toFixed(1)} ms`).join('\n'));
  // Far above what it takes alone (some 20 ms): the whole suite runs at the same time.
  for (const t of times) expect(Math.max(...t)).toBeLessThan(150);
});
