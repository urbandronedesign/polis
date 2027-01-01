import { describe, expect, it } from 'vitest';
import { addBlock, areaOf, byId, ringsOf, topOf, type Block } from './blocks';
import { align, array, bendWall, copyOf, courtyard, dig, distribute, mirror, moveBy, moveCorner, offset, setBack, setGroup, setHeight, split, stick, stretch, turn, unite } from './edits';
import { ccw, signedArea, type Pt } from './frame';
import { createModel, mendRoofs, floorAreaOf, footprintOf, oneBlock } from './model';
import { COMMANDS, command, readValues, removePicked, type CommandContext, type Values } from './commands';
import { readDrawing } from '../project/file';
import { edge } from './shape';

const box = (x: number, y: number, w = 10, d = 10): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const three = () => addBlock(addBlock(oneBlock(box(0, 0), 3, 3), box(20, 0), 0, 3, 3).blocks, box(0, 0, 5, 5), 9).blocks; // 3 stands on 1
const near = (a: Pt[], b: Pt[]) => { expect(a).toHaveLength(b.length); a.forEach((p, i) => { expect(p[0]).toBeCloseTo(b[i][0], 6); expect(p[1]).toBeCloseTo(b[i][1], 6); }); };
const sound = (l: Block[]) => {
  expect(new Set(l.map((b) => b.id)).size).toBe(l.length);
  for (const b of l) { expect(signedArea(b.outline)).toBeGreaterThan(0); for (const h of b.holes) expect(signedArea(h)).toBeLessThan(0); }
};

describe('volumes moved, copied, turned, stretched', () => {
  it('carries what stands on them, and never goes under the floor', () => {
    const r = moveBy(three(), [1], 1, 2, 3);
    expect(r.map((b) => [b.outline[0], b.from])).toEqual([[[1, 2], 3], [[20, 0], 0], [[1, 2], 12]]);
    expect(moveBy(three(), [1], 0, 0, -5).map((b) => b.from)).toEqual([0, 0, 9]);
  });
  it('copies with new numbers and a group of their own', () => {
    const g = setGroup(three(), [1, 2], true);
    const c = copyOf(g, [1, 2]);
    sound(c.blocks);
    expect(c.ids).toEqual([4, 5]);
    expect(c.all).toEqual([4, 5, 6]);
    expect([4, 5].map((i) => byId(c.blocks, i)!.group)).toEqual([2, 2]);
    expect(byId(c.blocks, 6)!.group).toBeUndefined();
  });
  it('turns about the pivot, areas unchanged', () => {
    const r = turn(three(), [1], [0, 0], 90);
    near(r[0].outline, [[0, 0], [0, 10], [-10, 10], [-10, 0]]);
    near(r[2].outline, [[0, 0], [0, 5], [-5, 5], [-5, 0]]);
    expect(floorAreaOf({ blocks: r } as never)).toBeCloseTo(floorAreaOf({ blocks: three() } as never), 3);
  });
  it('stretches one way from the pivot, and refuses walls too short', () => {
    near(stretch(three(), [2], [20, 0], [1, 0], 1.5, 1)![1].outline, box(20, 0, 15, 10));
    expect(stretch(three(), [2], [20, 0], [1, 0], 0.02, 1)).toBeNull();
  });
  it('mirrors and keeps the turning direction of outlines and courtyards', () => {
    const l = courtyard(oneBlock(ccw([[0, 0], [12, 0], [12, 20], [0, 14]]), 3, 3), 1, 3)!;
    const r = mirror(l, [1], [0, 0], [0, 1], true);
    sound(r.blocks);
    expect(areaOf(r.blocks[1])).toBeCloseTo(areaOf(l[0]), 6);
    expect(Math.min(...r.blocks[1].outline.map((p) => p[0]))).toBeCloseTo(-12, 6);
  });
  it('repeats at a regular step', () => {
    const r = array(three(), [2], 12, 0, 3);
    expect(r.ids).toHaveLength(4);
    expect(r.ids.map((i) => byId(r.blocks, i)!.outline[0][0])).toEqual([20, 32, 44, 56]);
  });
});

describe('exact shapes', () => {
  it('reaches a height with whole floors of an adjusted height; what is above follows', () => {
    const r = setHeight(three(), 1, 17.4)!;
    expect([r[0].levels, topOf(r[0]), r[2].from]).toEqual([6, 17.4, 17.4]);
    expect(setHeight(three(), 1, 1.5)).toBeNull();
    expect(setHeight(three(), 1, 500)).toBeNull();
  });
  it('moves a corner, and refuses a crossed outline', () => {
    near(moveCorner(three(), 2, 0, 2, [32, 12])![1].outline, [[20, 0], [30, 0], [32, 12], [20, 10]]);
    expect(moveCorner(three(), 2, 0, 2, [10, -10])).toBeNull();
  });
  it('turns a wall about its middle: same area, new direction', () => {
    const r = bendWall(three(), 2, 0, 1, 10)!;
    expect(areaOf(r[1])).toBeCloseTo(100, 6);
    const e = edge(r[1].outline, 1);
    expect((Math.atan2(e.dir[1], e.dir[0]) * 180) / Math.PI).toBeCloseTo(100, 6);
    expect(bendWall(three(), 2, 0, 1, 80)).toBeNull();
  });
  it('offsets, opens a courtyard, sets the upper floors back', () => {
    expect(areaOf(offset(three(), 2, 1)![1])).toBeCloseTo(144, 3);
    expect(offset(three(), 2, -6)).toBeNull();
    const c = courtyard(three(), 2, 3)!;
    sound(c);
    expect(areaOf(c[1])).toBeCloseTo(84, 3);
    expect(courtyard(c, 2, 3)).toBeNull();
    const all = setBack(three(), 2, 1, 2)!;
    sound(all.blocks);
    expect([byId(all.blocks, 2)!.levels, byId(all.blocks, all.id)!.from]).toEqual([2, 6]);
    expect(areaOf(byId(all.blocks, all.id)!)).toBeCloseTo(36, 3);
    expect(areaOf(byId(setBack(three(), 2, 1, 2, 0)!.blocks, 4)!)).toBeCloseTo(80, 3);
    expect(setBack(three(), 2, 3, 2)).toBeNull();
  });
});

describe('cut, join, hollow', () => {
  it('cuts along a line: nothing is lost', () => {
    const r = split(three(), [2], [25, -3], [25, 4])!;
    sound(r.blocks);
    expect(r.ids).toHaveLength(2);
    expect(r.ids.map((i) => areaOf(byId(r.blocks, i)!))).toEqual([50, 50]);
    expect(split(three(), [2], [0, 0], [0, 5])).toBeNull();
  });
  it('joins what it cut, and stacks of the same shape', () => {
    const cut = split(three(), [2], [25, -3], [25, 4])!;
    const r = unite(cut.blocks, cut.ids);
    if (typeof r === 'string') throw new Error(r);
    expect(r.blocks).toHaveLength(3);
    expect(areaOf(byId(r.blocks, 2)!)).toBeCloseTo(100, 3);
    const stack = unite(addBlock(oneBlock(box(0, 0), 3, 3), box(0, 0), 9, 3, 2).blocks, [1, 2]);
    expect(typeof stack !== 'string' && stack.blocks.map((b) => b.levels)).toEqual([5]);
  });
  it('joins two heights floor by floor: common floors are one, the higher part goes on', () => {
    const l = addBlock(oneBlock(box(0, 0), 3, 3), box(8, 0), 0, 3, 5).blocks;
    const r = unite(l, [1, 2]);
    if (typeof r === 'string') throw new Error(r);
    sound(r.blocks);
    expect(r.blocks.map((b) => [b.from, b.levels, Math.round(areaOf(b))])).toEqual([[0, 3, 180], [9, 2, 100]]);
  });
  it('says why it cannot join', () => {
    expect(unite(three(), [1, 2])).toMatch(/touchent pas/);
    expect(unite(addBlock(oneBlock(box(0, 0), 3, 3), box(5, 0), 0, 3.5, 3).blocks, [1, 2])).toMatch(/hauteurs/);
  });
  it('hollows by whole floors, and says when it reaches none', () => {
    const l = addBlock(oneBlock(box(0, 0, 20, 20), 4, 3), box(5, 5), 6, 3, 2).blocks;
    const r = dig(l, [2]);
    if (typeof r === 'string') throw new Error(r);
    sound(r);
    expect(r.map((b) => [b.from, b.levels, Math.round(areaOf(b))])).toEqual([[0, 2, 400], [6, 2, 300]]);
    expect(dig(three(), [2])).toMatch(/traverse/);
    expect(dig(addBlock(oneBlock(box(0, 0, 20, 20), 4, 3), box(5, 5), 1, 2, 1).blocks, [2])).toMatch(/étage entier/);
  });
});

describe('several volumes', () => {
  it('lines up and spaces out, groups as one', () => {
    const l = [...oneBlock(box(0, 0, 4, 4), 2, 3), { id: 2, outline: box(9, 3, 2, 2), holes: [], from: 0, levels: 1, floorH: 3 }, { id: 3, outline: box(30, 1, 6, 6), holes: [], from: 0, levels: 1, floorH: 3 }];
    expect(align(l, [1, 2, 3], [0, 1], -1)!.map((b) => b.outline[0][1])).toEqual([0, 0, 0]);
    const d = distribute(l, [1, 2, 3], [1, 0])!;
    expect(d.map((b) => b.outline[0][0])).toEqual([0, 16, 30]);
    expect(distribute(setGroup(l, [1, 2], true), [1, 2, 3], [1, 0])).toBeNull();
  });
  it('goes parallel to the nearest side of the parcel, at the distance asked, inside', () => {
    const parcel = box(-40, -30, 80, 60);
    const l = turn(oneBlock(box(0, -25, 10, 8), 2, 3), [1], [5, -21], 12);
    const r = stick(l, [1], parcel, 3)!;
    expect(r.side).toBe(0);
    expect(Math.min(...r.blocks[0].outline.map((p) => p[1]))).toBeCloseTo(-27, 6);
    expect(r.blocks[0].outline.filter((p) => Math.abs(p[1] + 27) < 1e-6)).toHaveLength(2);
  });
});

describe('the commands', () => {
  const ctx = (blocks: Block[], pick: number[]): CommandContext => {
    const model = createModel({ blocks, baseZ: 0, testRule: false, testSides: [] });
    model.select({ block: pick[0], also: pick.slice(1) });
    return { model, parcel: box(-40, -30, 80, 60), where: null };
  };
  const overlapping = () => addBlock(addBlock(oneBlock(box(0, 0, 20, 20), 4, 3), box(5, 5), 6, 3, 2).blocks, box(30, 0), 0, 3, 2).blocks;
  it('« Tout choisir » picks every volume and changes nothing', () => {
    const c = ctx(overlapping(), [1]);
    const before = c.model.project;
    expect(command('tout').run(c, {})).toBeNull();
    expect([c.model.project === before, c.model.selected]).toEqual([true, { block: 1, also: [2, 3] }]);
  });
  it.each(COMMANDS.map((c) => c.id).filter((id) => id !== 'tout'))('%s is one step, and undo gives the drawing back', (id) => {
    const c = ctx(id === 'degrouper' ? setGroup(overlapping(), [1, 2, 3], true) : id === 'aligner' || id === 'distribuer' ? [box(0, 0), box(15, 3), box(40, 6)].map((outline, i) => ({ ...oneBlock(outline, 2, 3)[0], id: i + 1 })) : overlapping(),
      id === 'creuser' ? [2] : id === 'unir' ? [1, 2] : ['grouper', 'aligner', 'distribuer', 'degrouper'].includes(id) ? [1, 2, 3] : [1]);
    const before = c.model.project;
    const it = command(id);
    expect(it.off(c.model)).toBeNull();
    const v = readValues(it, id === 'aligner' ? { a: 'y' } : {}) as Values;
    expect(it.run(c, v)).toBeNull();
    expect(c.model.project).not.toBe(before);
    sound(c.model.project.blocks);
    expect(c.model.undo()).toBe(true);
    expect(c.model.project).toBe(before);
    expect(c.model.canUndo()).toBe(false);
  });
  it('refuses while a finger holds the volume, and says so', () => {
    const c = ctx(overlapping(), [1]);
    const go = c.model.hold(1, true);
    expect(command('etage-plus').run(c, {})).toMatch(/tient/);
    go();
  });
  it('mirrors against the volume, never on top of it, and leaves no empty step', () => {
    const c = ctx(oneBlock(box(0, 0), 2, 3), [1]);
    const it = command('miroir');
    expect(it.run(c, readValues(it, {}) as Values)).toBeNull();
    const [a, b] = c.model.project.blocks.map((x) => Math.min(...x.outline.map((p) => p[0])));
    expect(Math.abs(b - a)).toBeCloseTo(10, 6);
    const two = ctx([box(0, 0), box(15, 0)].map((outline, i) => ({ ...oneBlock(outline, 2, 3)[0], id: i + 1 })), [1, 2]);
    expect(command('aligner').run(two, readValues(command('aligner'), { a: 'y' }) as Values)).toMatch(/déjà/);
    expect(two.model.canUndo()).toBe(false);
  });
  it('reads values within their limits', () => {
    expect(readValues(command('retrait'), { n: '2', d: '1,5' })).toEqual({ n: 2, d: 1.5 });
    expect(readValues(command('retrait'), { n: '0', d: '1' })).toMatch(/de 1 à/);
    expect(readValues(command('retrait'), { n: '', d: '1' })).toMatch(/nombre/);
  });
  it('removes all that is picked in one step', () => {
    const c = ctx(overlapping(), [1, 3]);
    expect(removePicked(c.model)).toBe(true);
    expect(c.model.project.blocks.map((b) => b.id)).toEqual([2]);
    c.model.undo();
    expect(c.model.project.blocks).toHaveLength(3);
  });
  it('picks a whole group from one of its volumes, but one wall alone', () => {
    const c = ctx(setGroup(overlapping(), [1, 3], true), [3]);
    expect(c.model.selected).toEqual({ block: 3, also: [1] });
    c.model.select({ block: 1, ring: 0, wall: 2 });
    expect(c.model.selected).toEqual({ block: 1, ring: 0, wall: 2 });
  });
});

it('a saved drawing keeps groups; older ones open as before, damaged groups are left out', () => {
  const save = (blocks: unknown) => readDrawing(JSON.parse(JSON.stringify({ corners: '', project: { blocks, baseZ: 0, testRule: false, testSides: [] } }))).project.blocks;
  expect(save(setGroup(three(), [1, 2], true)).map((b) => b.group)).toEqual([1, 1, undefined]);
  expect(save(three())).toEqual(three());
  expect(save(three().map((b) => ({ ...b, group: 'x' })))).toEqual(three());
});
it('a sloped roof that cannot be read is refused, and never stops a saved drawing from opening', () => {
  const [b] = oneBlock(box(0, 0, 10, 8), 2, 3);
  const wrong = { ...b, roof: { slopes: 2, angle: 35, dir: 0 } } as unknown as Block;
  const start = { blocks: [b], baseZ: 0, testRule: false, testSides: [] };
  expect(createModel(start).edit({ blocks: [wrong] })).toBe(false);
  const { project, lost } = mendRoofs({ ...start, blocks: [wrong, { ...b, id: 2, roof: { slopes: 2, way: 0, by: 'angle', value: 30 } }] });
  expect([lost, project.blocks[0].roof, project.blocks[1].roof?.value]).toEqual([1, undefined, 30]);
});
it('counts the ground covered after a cut and a courtyard as before', () => {
  const r = split(courtyard(oneBlock(box(0, 0, 20, 20), 2, 3), 1, 5)!, [1], [10, 0], [10, 20])!;
  expect(footprintOf({ blocks: r.blocks } as never)).toBeCloseTo(300, 1);
  expect(r.blocks.every((b) => ringsOf(b).length === 1)).toBe(true);
});
