import { describe, expect, it } from 'vitest';
import { readProject, writeProject } from '../library/container';
import type { ProjectFile } from '../project/file';
import { byId, carve, grounded, isolate, pullTop, refusal, remove, resize, settle, topOf, type Block } from './blocks';
import { copyOf, dig, lowering, mirror, moveBy, setBack, split, turn, unite, withCarried } from './edits';
import type { Pt } from './frame';
import { createModel } from './model';
import { solidOf, wrong } from './forme/solid';
import { createOp } from './ops';
import { refsOf } from './refs';
import { readVariants } from './variants-part';

const box = (x: number, y: number, w = 10, d = 10): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const vol = (id: number, x: number, from: number, more: Partial<Block> = {}): Block => ({ id, outline: box(x, 0), holes: [], from, levels: 2, floorH: 3, ...more });
/** Three side by side down a slope: 1 at +3, 2 at 0, 3 at −3; 4 stands on 3. */
const slope = (): Block[] => [vol(1, 0, 3, { ground: true }), vol(2, 10, 0, { ground: true }), vol(3, 20, -3, { ground: true }), vol(4, 20, 3)];
const froms = (l: Block[]) => l.map((b) => b.from);
const marks = (l: Block[]) => l.filter((b) => b.ground).map((b) => b.id);

describe('who stands on the ground', () => {
  it('those at 0, as always, and those marked', () => {
    expect([...grounded([vol(1, 0, 0), vol(2, 10, 3), vol(3, 20, -3, { ground: true })])]).toEqual([1, 3]);
  });
  it('not one that ends up at 0 on the roof of a lower one', () => {
    const l = [vol(1, 0, -6, { ground: true }), vol(2, 0, 0), vol(3, 10, 0)];
    expect([...grounded(l)]).toEqual([1, 3]);
  });
});

describe('a neighbour that happens to be as high as a platform', () => {
  // 2 ends at 6; 5 has its platform at 6 and laps over it by 20 cm.
  const lapped = (): Block[] => [vol(2, 10, 0, { ground: true, roof: { deg: 30, slopes: 2 } as unknown as Block['roof'] }), vol(5, 19.8, 6, { ground: true })];
  it('does not carry it: raised, removed or turned, the other stays', () => {
    expect(byId(resize(lapped(), 2, { levels: 4 })!, 5)!.from).toBe(6);
    expect(byId(remove(lapped(), 2), 5)!.from).toBe(6);
    expect([...withCarried(lapped(), [2])]).toEqual([2]);
  });
  it('keeps its sloped roof, and is not dug when the other is pulled down', () => {
    expect(settle(lapped())[0].roof).toBeTruthy();
    const down = pullTop(lapped(), 5, -9);
    expect(byId(down, 2)).toEqual(lapped()[0]);
    expect(byId(down, 5)!.levels).toBe(1);
  });
});

it('one at 0 is marked as soon as another has a platform: a neighbour lowered beside it does not take it', () => {
  const m = createModel({ blocks: [vol(1, 0, 0), vol(2, 9.8, 6, { ground: true })], baseZ: 80, testRule: false, testSides: [] });
  const now = () => m.project.blocks;
  m.edit({ blocks: moveBy(now(), [2], 0, 5) });
  expect(marks(now())).toEqual([1, 2]);
  m.edit({ blocks: moveBy(now(), [2], 0, 0, -12) }); // its roof is at 0 now
  expect([...grounded(now())]).toEqual([1, 2]);
  expect(byId(resize(now(), 2, { levels: 4 })!, 1)!.from).toBe(0);
  expect(byId(remove(now(), 2), 1)!.from).toBe(0);
  const plain = [vol(1, 0, 0), vol(2, 10, 3)];
  expect(settle(plain)).toBe(plain);
});

it('« Forme » opens a volume under ±0,00', () => {
  const s = solidOf(vol(1, 0, -3, { ground: true }));
  expect(wrong(s, -3)).toBeNull();
  expect(wrong(s)).toMatch(/sous le sol/);
});

describe('lifted and lowered', () => {
  it('takes its platform along, under ±0,00 too, with what it carries and nothing else', () => {
    expect(froms(moveBy(slope(), [2], 0, 0, -1.5))).toEqual([3, -1.5, -3, 3]);
    const l = moveBy(slope(), [3], 0, 0, -2);
    expect(froms(l)).toEqual([3, 0, -5, 1]);
    expect(marks(l)).toEqual([1, 2, 3]);
    expect(froms(moveBy(slope(), [3], 0, 0, -400))[2]).toBe(-50);
  });
  it('one at 0 gets the mark when the drawing has platforms, and leaves the ground when it has none', () => {
    const l = moveBy([vol(1, 0, 0), vol(2, 10, 3, { ground: true })], [1], 0, 0, 2);
    expect(marks(l)).toEqual([1, 2]);
    const old = moveBy([vol(1, 0, 0), vol(2, 10, 0)], [1], 0, 0, 2);
    expect([froms(old), marks(old)]).toEqual([[2, 0], []]);
    expect(froms(moveBy(old, [1], 0, 0, -9))).toEqual([0, 0]);
  });
  it('one in the air stops at the lowest platform; one already lower stays where it is', () => {
    const l = [...slope(), vol(5, 40, 9)];
    expect(byId(moveBy(l, [5], 0, 0, -90), 5)!.from).toBe(-3);
    // Its ground floor was dug away: nothing under it, and no platform left. It does not hold the others back.
    const lone = [vol(1, 0, -6), vol(2, 10, 0)];
    expect(froms(moveBy(lone, [1], 5, 0))).toEqual([-6, 0]);
    expect(froms(moveBy(lone, [1, 2], 0, 0, -9))).toEqual([-6, 0]);
    expect(froms(moveBy(lone, [2], 0, 0, -9))).toEqual([-6, -6]);
  });
  it('the vertical arrow says the same as what is done', () => {
    expect(lowering(slope(), [2])).toBe(-50);
    const blocks = slope();
    const t = createOp('z', { blocks, pick: { block: 2 }, parcel: box(0, 0, 40, 40), origin: [15, 5], u: [1, 0], v: [0, 1], refs: refsOf({ parcel: box(0, 0, 40, 40), blocks, without: new Set([2]), neighbours: [], baseZ: 80 }) });
    expect(t.text({ v: -1.5, w: 0 })).toMatch(/bas à .1,50 m/);
    expect(froms(t.apply({ v: -1.5, w: 0 }, false)!.blocks)).toEqual([3, -1.5, -3, 3]);
  });
});

describe('cut, joined, copied', () => {
  it('the piece at the bottom keeps the platform, those above lose it', () => {
    expect(marks(isolate(slope(), 3, 1))).toEqual([1, 2, 5]);
    expect(marks(isolate(slope(), 3, 0))).toEqual([1, 2, 3]);
    const back = setBack(slope(), 1, 1, 1)!;
    expect(marks(back.blocks)).toEqual([1, 2, 3]);
    const top = carve(slope(), [box(0, 0, 4, 4)], 6, 9);
    expect(top.filter((b) => b.ground).map((b) => b.from)).toEqual([3, 0, -3]);
    const low = carve(slope(), [box(20, 0, 4, 4)], -3, 0);
    expect(low.filter((b) => b.ground).map((b) => b.from)).toEqual([3, 0, -3]);
    expect([...grounded(low)]).toHaveLength(3); // the piece above starts at 0, on the one below
  });
  it('cut by a line, copied, mirrored and turned: every piece keeps it', () => {
    expect(marks(split(slope(), [1], [5, -5], [5, 15])!.blocks)).toHaveLength(4);
    expect(marks(copyOf(slope(), [3]).blocks)).toEqual([1, 2, 3, 5]);
    expect(marks(mirror(slope(), [3], [0, 0], [0, 1], true).blocks)).toHaveLength(4);
    expect(marks(turn(slope(), [1], [0, 0], 20))).toEqual([1, 2, 3]);
  });
  it('joined on one platform only', () => {
    expect(unite(slope(), [1, 2])).toMatch(/même niveau/);
    const same = unite([vol(1, 0, 3, { ground: true }), vol(2, 10, 3, { ground: true }), vol(3, 30, 0)], [1, 2]);
    expect(typeof same !== 'string' && marks(same.blocks)).toHaveLength(1);
    // With what stands on it; not with one in the air at the same height, half of which would come to the ground.
    const stack = unite(slope(), [3, 4]);
    expect(typeof stack !== 'string' && stack.blocks.filter((b) => b.ground).map((b) => b.from)).toEqual([3, 0, -3]);
    expect(unite([vol(1, 0, 3, { ground: true }), vol(2, 10, 3)], [1, 2])).toMatch(/même niveau/);
    // No platform at all: as before.
    expect(typeof unite([vol(1, 0, 0), vol(2, 10, 3)], [1, 2])).toBe('object');
  });
  it('what stood on a removed one comes down onto its platform', () => {
    const l = remove(slope(), 3);
    expect([froms(l), marks(l)]).toEqual([[3, 0, -3], [1, 2, 4]]);
  });
});

describe('kept', () => {
  const file = (blocks: Block[], baseZ = 87.4): ProjectFile => ({ format: 'polis', version: 1, savedAt: '', parcel: { id: '75111 BL 0012', at: [2.3, 48.8] }, drawing: { corners: 'c', project: { blocks, baseZ, testRule: false, testSides: [] } }, brief: null, streetWidthM: null });
  it('a file gives back the same heights, and older Polis finds each volume at its altitude', () => {
    const f = file(slope());
    const text = writeProject({ project: f, models: [], assets: [] });
    const { project } = JSON.parse(text).drawing as { project: { baseZ: number; blocks: Block[] } };
    expect(Math.min(...froms(project.blocks))).toBe(0);
    expect(project.blocks.map((b) => Math.round((b.from + project.baseZ) * 100) / 100)).toEqual([90.4, 87.4, 84.4, 90.4]);
    expect(readProject(text).project.drawing).toEqual(f.drawing);
    expect(writeProject({ project: readProject(text).project, models: [], assets: [] })).toBe(text);
  });
  it('a file without platforms under 0 is written as it always was', () => {
    const f = file([vol(1, 0, 0), vol(2, 10, 3)]);
    expect(writeProject({ project: f, models: [], assets: [] })).toBe(JSON.stringify(f));
  });
  it('refuses a level that cannot be, in a file and in the drawing', () => {
    const bad = JSON.parse(writeProject({ project: file(slope()), models: [], assets: [] }));
    for (const zero of [-1, 51, 'x', null]) expect(() => readProject(JSON.stringify({ ...bad, drawing: { ...bad.drawing, project: { ...bad.drawing.project, zero } } }))).toThrow(/niveau/);
    expect(refusal([vol(1, 0, -51, { ground: true })])).toMatch(/Trop bas/);
    expect(refusal([vol(1, 0, NaN)])).toBeTruthy();
    const m = createModel({ blocks: slope(), baseZ: 80, testRule: false, testSides: [] });
    expect(m.edit({ blocks: moveBy(slope(), [2], 0, 0, -4) })).toBe(true);
    m.undo();
    expect(froms(m.project.blocks)).toEqual([3, 0, -3, 3]);
  });
  it('the other variant keeps its platforms', () => {
    const v = { on: 0, names: ['A', 'B'], other: slope(), z: 80 };
    expect(readVariants(JSON.parse(JSON.stringify(v)))!.other).toEqual(slope());
  });
});

it('1,000 series of edits: nothing moves that was not asked to, and every drawing can be saved', () => {
  let seed = 11;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const one = <T>(l: T[]): T => l[Math.floor(r() * l.length)];
  let done = 0;
  for (let k = 0; k < 1000; k++) {
    let l: Block[] = Array.from({ length: 4 }, (_, i) => vol(i + 1, r() * 25, Math.round(r() * 8 - 4) * 1.5, { ground: true }));
    // One on a roof, and two at 0 that nobody marked, whatever is beside them.
    l.push(vol(5, l[0].outline[0][0], topOf(l[0])), vol(6, r() * 25, 0), vol(7, 40, 0));
    l = settle(l);
    const held = grounded(l);
    for (let step = 0; step < 6 && l.length; step++) {
      const { id } = one(l);
      const mine = withCarried(l, [id]);
      const place = (b: Block) => JSON.stringify([b.from, b.outline, b.levels, b.ground]);
      // Named without the code under test: what is on the ground is carried by nobody.
      for (const b of l) if (held.has(b.id) && b.id !== id) expect(mine.has(b.id)).toBe(false);
      const others = new Map(l.filter((b) => !mine.has(b.id)).map((b) => [b.id, place(b)]));
      const next = one<() => Block[] | string | null>([
        () => moveBy(l, [id], r() * 6 - 3, r() * 6 - 3, Math.round(r() * 12 - 6) / 2), () => remove(l, id), () => resize(l, id, { levels: 1 + Math.floor(r() * 4) }),
        () => turn(l, [id], [0, 0], r() * 40), () => isolate(l, id, 1), () => setBack(l, id, 1, 1)?.blocks ?? null, () => split(l, [id], [r() * 30, 0], [r() * 30, 10])?.blocks ?? null,
      ])();
      if (!next || typeof next === 'string') continue;
      for (const [i, was] of others) expect(place(byId(next, i)!)).toBe(was);
      expect(refusal(next)).toBeNull();
      // Nobody that stood on the ground is left in the air, unless it was removed.
      for (const i of marks(l)) if (byId(next, i) && !mine.has(i)) expect(byId(next, i)!.ground).toBe(true);
      l = settle(next);
      held.clear();
      grounded(l).forEach((i) => held.add(i));
      done++;
    }
    const cut = dig(l, l.length > 1 ? [l[0].id] : []);
    if (typeof cut !== 'string') expect(cut.filter((b) => b.ground).every((b) => l.some((o) => o.ground && Math.abs(o.from - b.from) < 0.02))).toBe(true);
  }
  expect(done).toBeGreaterThan(4000);
});
