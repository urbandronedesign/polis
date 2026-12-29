/** « Un par volume » : the table of design/platforms-plan.md §3, line by line. */
import { describe, expect, it } from 'vitest';
import { byId, footings, grounded, remove, resize, settle, topOf, type Block } from '../blocks';
import { moveBy, setGroup, split, unite } from '../edits';
import type { Pt } from '../frame';
import { createGestures } from '../gesture';
import { createModel, type Project } from '../model';
import { createOp, type OpContext, type OpKind } from '../ops';
import type { Ground } from '../site3d';
import { readVariants } from '../variants-part';
import { meanUnder, standing } from './grade';
import { readTerrain } from './part';
import { createFollower, footingOf, gaps, gather, lift, setByHand, spread, stepped, type Staging } from './stages';

const box = (x: number, y = 0, w = 10, d = 10): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const vol = (id: number, x: number, from = 0, more: Partial<Block> = {}): Block => ({ id, outline: box(x), holes: [], from, levels: 2, floorH: 3, ...more });
/** 20 % up towards the east; 100 m at x = 0. */
const slope: Ground = { n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => 100 + 0.2 * (-200 + (i % 161) * 2.5)) };
const on = (z: number, snap = 0): Staging => ({ z, snap, middle: (rings) => meanUnder(slope, rings) });
const froms = (l: Block[]) => l.map((b) => b.from);
const near = (l: Block[], want: number[]) => l.forEach((b, i) => expect(b.from).toBeCloseTo(want[i], 1));
/** Three apart: their middles are at 101, 104 and 107. 4 stands on 2. */
const row = (): Block[] => [vol(1, 0), vol(2, 15), vol(3, 30), vol(4, 15, 6)];
const project = (blocks: Block[], z = 104): Project => ({ blocks, baseZ: z, testRule: false, testSides: [] });
function following(blocks: Block[], s = on(104)) {
  const m = createModel(project(blocks, s.z));
  const follow = createFollower();
  m.follow((l, start, was) => follow(l, was, !!start, s));
  return m;
}

describe('one level or several', () => {
  it('each goes to its middle with what it carries, and all come back to one', () => {
    const l = spread(row(), on(104));
    near(l, [-3, 0, 3, 6]);
    expect(l.map((b) => !!b.ground)).toEqual([true, true, true, false]);
    const back = gather(l);
    expect(back).toEqual(row());
    expect([stepped(l), stepped(back)]).toEqual([true, false]);
  });
  it('volumes of a group, and those that carry the same one, share a level', () => {
    const l = setGroup(row(), [1, 2], true);
    expect(footings(l)).toEqual([[1, 2], [3]]);
    near(spread(l, on(104)), [-1.5, -1.5, 3, 4.5]);
    const table = [vol(1, 0), vol(2, 15), { ...vol(3, 0, 6), outline: box(0, 0, 25, 10) }];
    expect(footings(table)).toEqual([[1, 2]]);
    const up = spread(table, on(104));
    near(up, [-1.5, -1.5, 4.5]);
    // Lifted by one of them, all three go: it cannot stand on two levels.
    near(moveBy(up, [1], 0, 0, 1), [-0.5, -0.5, 5.5]);
  });
  it('brings touching volumes to whole or half storeys', () => {
    const l = [vol(1, 0), vol(2, 10), vol(3, 20), vol(4, 50)];
    const half = spread(l, on(104, 0.5));
    for (const [a, b] of [[0, 1], [1, 2]]) expect(Math.abs((half[a].from - half[b].from) / 1.5) % 1).toBeCloseTo(0, 6);
    for (const [i, z] of [-3, -1, 1].entries()) expect(Math.abs(half[i].from - z)).toBeLessThan(0.76);
    expect(half[3].from).toBeCloseTo(7, 1); // it touches nobody
    const whole = spread(l, on(104, 1));
    expect(((whole[1].from - whole[0].from) / 3) % 1).toBeCloseTo(0, 6);
    // Other storeys cannot be brought together: each at its middle.
    near(spread([vol(1, 0), vol(2, 10, 0, { floorH: 3.5 })], on(104, 0.5)), [-3, -1]);
    expect(gaps(half, half[1]).map((g) => [g.which, Math.abs(g.storeys!) % 0.5])).toEqual([[1, 0], [3, 0]]);
  });
});

describe('« Au milieu », with a platform each', () => {
  it('one slides: its platform follows, live and in one step, the others stay, and one undo brings all back', () => {
    const m = following(spread(row(), on(104)));
    const start = m.project;
    const drag = (d: number) => m.drag({ blocks: moveBy(start.blocks, [2], d, 0) });
    drag(2); drag(3); drag(5);
    near(m.project.blocks, [-3, 1, 3, 7]);
    m.endDrag();
    near(m.project.blocks, [-3, 1, 3, 7]);
    expect(m.project.baseZ).toBe(104);
    for (const i of [1, 3]) expect(byId(m.project.blocks, i)).toBe(byId(start.blocks, i));
    expect(m.undo()).toBe(true);
    expect(m.project).toBe(start);
    expect(m.canUndo()).toBe(false);
  });
  it('one of two that carry the same volume slides: nothing climbs a little more at each step of the hand', () => {
    const table = spread([vol(1, 0), vol(2, 15), { ...vol(3, 0, 6), outline: box(0, 0, 25, 10) }], on(104));
    const m = following(table);
    // As a gesture does: the volumes it does not hold are handed back as they are now.
    for (let k = 1; k <= 20; k++) {
      const next = moveBy(table, [1], 0.1 * k, 0);
      m.drag({ blocks: next.map((b) => (b.id === 2 ? byId(m.project.blocks, 2)! : b)) });
    }
    m.endDrag();
    near(m.project.blocks, [-1.3, -1.3, 4.7]);
  });
  it('is snapped when the hand lets go, not before', () => {
    const m = following(spread([vol(1, 0), vol(2, 20)], on(104, 0.5)), on(104, 0.5));
    const start = m.project.blocks;
    m.drag({ blocks: moveBy(start, [2], -10, 0) });
    expect(byId(m.project.blocks, 2)!.from).toBeCloseTo(-1, 1);
    m.endDrag();
    expect((byId(m.project.blocks, 2)!.from - start[0].from) / 1.5 % 1).toBeCloseTo(0, 6);
    expect(byId(m.project.blocks, 1)).toBe(start[0]);
  });
  it('a height set by hand stays from then on, the others still follow', () => {
    const m = following(spread(row(), on(104)));
    m.edit({ blocks: moveBy(m.project.blocks, [1], 0, 0, 1) });
    const high = byId(m.project.blocks, 1)!;
    expect(high.fixed).toBe(true);
    m.edit({ blocks: moveBy(m.project.blocks, [1], 5, 0) });
    expect(byId(m.project.blocks, 1)!.from).toBe(high.from);
    m.edit({ blocks: moveBy(m.project.blocks, [3], 5, 0) });
    expect(byId(m.project.blocks, 3)!.from).toBeCloseTo(4, 1);
    // Until « Au milieu » is chosen again.
    near(spread(m.project.blocks, on(104)), [-2, 0, 4, 6]);
    expect(spread(m.project.blocks, on(104)).some((b) => b.fixed)).toBe(false);
    const typed = setByHand(spread(row(), on(104)), [2], 1.25);
    expect([typed[1].from, typed[1].fixed]).toEqual([1.25, true]);
    expect(typed[3].from).toBeCloseTo(7.25, 6);
  });
  it('new, copied and cut volumes get their own; more floors or a neighbour removed move nobody', () => {
    const m = following(spread(row(), on(104)));
    m.edit({ blocks: [...m.project.blocks, vol(9, -20)] });
    expect([byId(m.project.blocks, 9)!.ground, byId(m.project.blocks, 9)!.from]).toEqual([true, expect.closeTo(-7, 1)]);
    const before = m.project.blocks;
    m.edit({ blocks: resize(before, 2, { levels: 3 })! });
    near(m.project.blocks, [-3, 0, 3, 9, -7]);
    m.edit({ blocks: remove(m.project.blocks, 1) });
    near(m.project.blocks, [0, 3, 9, -7]);
    const cut = split(m.project.blocks, [3], [35, -5], [35, 15])!;
    m.edit({ blocks: cut.blocks });
    expect(m.project.blocks.filter((b) => cut.ids.includes(b.id)).map((b) => b.from).sort((a, b) => a - b)).toEqual([expect.closeTo(2.5, 1), expect.closeTo(3.5, 1)]);
  });
  it('a removed one lets what it carried come down, which follows its own ground from then on', () => {
    const m = following(spread(row(), on(104)));
    m.edit({ blocks: remove(m.project.blocks, 2) });
    const b = byId(m.project.blocks, 4)!;
    expect([b.ground, b.fixed]).toEqual([true, undefined]);
    expect(b.from).toBeCloseTo(0, 1);
  });
});

describe('in the air', () => {
  it('at 0 too, beside platforms or alone; and it comes back down', () => {
    const l = settle(lift(spread(row(), on(104)), [2]));
    expect([...grounded(l)]).toEqual([1, 3]);
    expect(l[1].from).toBeCloseTo(0, 1);
    expect(footingOf(l, l[1])).toEqual({ on: 'air' });
    expect(footingOf(l, l[3])).toEqual({ on: 'volume', which: 2 });
    const alone = [vol(1, 0, 0, { air: true })];
    expect([grounded(alone).size, standing(alone).length, settle(alone)]).toEqual([0, 0, alone]);
    const m = following(l);
    m.edit({ blocks: moveBy(l, [2], 5, 0) });
    expect(byId(m.project.blocks, 2)!.from).toBe(l[1].from);
  });
  it('is kept in a file and in the other variant, and damaged marks are dropped', () => {
    const back = (b: object) => readVariants({ on: 0, names: ['A', 'B'], other: [{ ...vol(1, 0), ...b }] })!.other[0];
    expect(back({ air: true }).air).toBe(true);
    expect(back({ ground: true, fixed: true })).toMatchObject({ ground: true, fixed: true });
    expect(back({ fixed: true }).fixed).toBeUndefined();
    expect(back({ ground: true, air: true })).not.toHaveProperty('air');
    expect(back({ air: 'x', ground: 1 })).toEqual(vol(1, 0));
  });
  it('the step between storeys is kept with the settings of the ground', () => {
    const s = { way: 'terrasser', level: 'milieu', margin: 2, fill: 2, cut: 2 };
    expect([0, 1, 0.5, 7].map((snap) => readTerrain({ ...s, snap })!.snap)).toEqual([0, 1, undefined, undefined]);
  });
});

describe('found by the review', () => {
  const ctx = (blocks: Block[], block: number): OpContext => ({ blocks, pick: { block }, origin: [5, 5], u: [1, 0], v: [0, 1], refs: { points: [], lines: [] }, parcel: box(-90, -90, 180, 180) } as unknown as OpContext);
  const op = (kind: OpKind, blocks: Block[], block: number) => createOp(kind, ctx(blocks, block));
  it('a volume never comes loose from its base, whatever the height of the storeys', () => {
    for (const floorH of [2.75, 2.85, 3.333]) for (const snap of [0, 0.5, 1]) {
      const s = on(104, snap);
      const m = following(spread([vol(1, 0, 0, { floorH }), vol(2, 10, 0, { floorH }), vol(3, 10, 2 * floorH, { floorH })], s), s);
      for (let k = 0; k < 40; k++) {
        m.edit({ blocks: moveBy(m.project.blocks, [2], 0, k % 2 ? -3 : 3) });
        m.edit({ blocks: moveBy(m.project.blocks, [1], k % 2 ? 6 : -6, 0) });
        expect(Math.abs(byId(m.project.blocks, 3)!.from - topOf(byId(m.project.blocks, 2)!))).toBeLessThan(0.002);
      }
    }
  });
  it('a copy lifted onto its original stays there', () => {
    const l = spread(row().slice(0, 3), on(104));
    const m = following(l);
    const got = op('z', l, 2).apply({ v: 6, w: 0 }, true)!;
    m.edit({ blocks: got.blocks });
    const made = m.project.blocks[3];
    expect([made.from, made.ground, footingOf(m.project.blocks, made)]).toEqual([byId(l, 2)!.from + 6, undefined, { on: 'volume', which: 2 }]);
  });
  it('joined volumes keep a height set by hand, and stay in the air', () => {
    const l = spread([vol(1, 0), vol(2, 10), vol(3, 40)], on(104));
    const m = following(setByHand(l, [1, 2], 1.25));
    const got = unite(m.project.blocks, [1, 2]);
    m.edit({ blocks: (got as { blocks: Block[] }).blocks });
    expect(byId(m.project.blocks, 1)).toMatchObject({ from: 1.25, ground: true, fixed: true });
    const air = [vol(1, 0, 0, { air: true }), vol(2, 10, 0, { air: true }), { ...vol(3, 40), ground: true as const }];
    const up = following(air);
    up.edit({ blocks: (unite(air, [1, 2]) as { blocks: Block[] }).blocks });
    expect(byId(up.project.blocks, 1)).toMatchObject({ from: 0, air: true });
    expect(byId(up.project.blocks, 1)!.ground).toBeUndefined();
  });
  it('a new group stands on one level at once, and follows; that of one set by hand wins', () => {
    const m = following(spread(row(), on(104)));
    m.edit({ blocks: setGroup(m.project.blocks, [1, 3], true) });
    near(m.project.blocks, [0, 0, 0, 6]);
    expect(m.project.blocks.some((b) => b.fixed)).toBe(false);
    const by = setGroup(setByHand(spread(row(), on(104)), [3], 4), [1, 3], true);
    expect([by[0].from, by[2].from, by[0].fixed]).toEqual([4, 4, true]);
    expect(setGroup(row(), [1, 3], true).map((b) => b.from)).toEqual(froms(row()));
  });
  it('the distance can be corrected after a slide that also moved a partner', () => {
    const table = spread([vol(1, 0), vol(2, 15), { ...vol(3, 0, 6), outline: box(0, 0, 25, 10) }], on(104));
    const m = following(table);
    const g = createGestures(m, () => {});
    m.select({ block: 1 });
    g.start(op('x', m.project.blocks, 1), ctx(m.project.blocks, 1), false);
    for (const v of [1, 2, 3]) g.to({ v, w: 0 }, null, false);
    g.end();
    expect(g.correct('4')).toBeNull();
    expect(byId(m.project.blocks, 1)!.outline[0][0]).toBeCloseTo(4, 6);
    near(m.project.blocks, [-1.1, -1.1, 4.9]);
    m.undo();
    expect(m.project.blocks).toBe(table);
  });
});

it('500 series of movements: only what was touched moves, and stacks hold together', () => {
  let seed = 5;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 500; k++) {
    const s = on(104, [0, 0.5, 1][k % 3]);
    const m = following(spread([vol(1, -40 + r() * 20), vol(2, -10 + r() * 10), vol(3, 20 + r() * 10), vol(4, 45)], s), s);
    const a = m.project.blocks[0];
    m.edit({ blocks: [...m.project.blocks, { ...vol(5, 0, topOf(a)), outline: a.outline }] });
    for (let i = 0; i < 4; i++) {
      const was = m.project.blocks;
      const id = 1 + Math.floor(r() * 4);
      const d = [r() * 8 - 4, r() * 8 - 4];
      if (r() < 0.5) m.edit({ blocks: moveBy(was, [id], d[0], d[1]) });
      else { for (const t of [0.3, 0.7, 1]) m.drag({ blocks: moveBy(was, [id], d[0] * t, d[1] * t) }); m.endDrag(); }
      const now = m.project.blocks;
      for (const b of now) if (b.id !== id && !(id === 1 && b.id === 5)) expect(b).toBe(byId(was, b.id));
      expect(byId(now, 5)!.from).toBeCloseTo(topOf(byId(now, 1)!), 3);
      const b = byId(now, id)!;
      expect(Math.abs(b.from + 104 - meanUnder(slope, [b.outline])!)).toBeLessThan((s.snap * 3) / 2 + 0.02);
    }
  }
});
