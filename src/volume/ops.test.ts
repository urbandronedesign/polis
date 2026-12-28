import { describe, expect, it } from 'vitest';
import { addBlock, topOf, type Block } from './blocks';
import type { Pt } from './frame';
import { createGestures, type Live } from './gesture';
import { createModel, oneBlock, type Pick } from './model';
import { createOp, limitText, type OpContext, type OpKind, type Value } from './ops';
import { catchAngle, catchAxis, catchPoint, refsOf } from './refs';
import type { Neighbour } from './site3d';

const box = (x: number, y: number, w = 10, d = 10): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const parcel = box(-20, -20, 40, 40);
const next: Neighbour = { ring: box(20, -20, 12, 40), holes: [], height: 17.4, groundZ: 100, onParcel: false };
const ctx = (pick: Pick = { block: 1 }, blocks: Block[] = oneBlock(box(0, 0), 3, 3)): OpContext => ({
  blocks, pick, parcel, origin: [5, 5], u: [1, 0], v: [0, 1],
  refs: refsOf({ parcel, blocks, without: new Set([pick.block, ...(pick.also ?? [])]), neighbours: [next], baseZ: 100 }),
});
const v = (n: number, w = 0): Value => ({ v: n, w });

describe('what the handles catch', () => {
  it('brings a side flush with the parcel, and says so', () => {
    const a = createOp('x', ctx({ block: 1 }, oneBlock(box(0, 1), 3, 3))).aim(v(9.7), 0.5);
    expect([a.value.v, a.label]).toEqual([10, 'limite de la parcelle']);
    expect(createOp('x', ctx()).aim(v(9.7), null).value.v).toBe(9.7);
    expect(createOp('x', ctx()).aim(v(3.333), 0.1).value.v).toBe(3.35);
  });
  it('slides a corner into the corner of the parcel', () => {
    const a = createOp('free', ctx()).aim(v(-19.8, -20.3), 0.6);
    expect(a.value).toEqual(v(-20, -20));
    expect(a.label).toBe('angle de la parcelle');
  });
  it('makes a wall flush with a neighbour’s, or level with another volume', () => {
    const blocks = addBlock(oneBlock(box(0, 0), 3, 3), box(-15, -12, 4, 14)).blocks;
    const push = createOp('push', ctx({ block: 1, ring: 0, wall: 1 }, blocks));
    expect(push.aim(v(9.9), 0.4)).toMatchObject({ value: { v: 10 } });
    const level = createOp('push', ctx({ block: 1, ring: 0, wall: 0 }, blocks)).aim(v(11.8), 0.4);
    expect([level.value.v, level.label]).toEqual([12, 'aligné : mur du volume 2']);
  });
  it('stops at the neighbour’s height with whole floors of an adjusted height', () => {
    const op = createOp('height', ctx());
    const a = op.aim(v(8.2), 0.4);
    expect(a.value.exact).toBe(true);
    expect(a.label).toContain('hauteur du voisin');
    const b = op.apply(a.value)!.blocks[0];
    expect([topOf(b), b.levels]).toEqual([17.4, 6]);
    expect(op.text(a.value)).toBe('17,40 m · 6 niv. de 2,90 m');
    expect(op.apply(op.aim(v(5.9), 0.1).value)!.blocks[0].levels).toBe(5);
  });
  it('turns parallel to the parcel, whatever the start', () => {
    const c = ctx();
    const start = createOp('turn', c).apply(v(17))!.blocks;
    const a = createOp('turn', { ...ctx({ block: 1 }, start) }).aim(v(-15.9), 1);
    expect(a.value.v).toBeCloseTo(-17, 6);
    expect(a.label).toMatch(/parallèle/);
    expect(catchAngle([[1, 0]], 44.2, { points: [], lines: [], heights: [], dirs: [] }, 2)).toEqual({ deg: 45, label: 'multiple de 15°' });
  });
  it('keeps right angles when a corner is pulled', () => {
    const blocks = oneBlock([[0, 0], [10, 0], [11, 9], [0, 10]], 3, 3);
    const a = createOp('corner', ctx({ block: 1, ring: 0, corner: 2 }, blocks)).aim(v(-0.9, 0.8), 0.4);
    expect(a.label).toBe('angle droit');
    expect(createOp('corner', ctx({ block: 1, ring: 0, corner: 2 }, blocks)).apply(a.value)!.blocks[0].outline[2]).toEqual([10, 10]);
  });
  it('prefers a corner to a line, a line to being level with something far', () => {
    const r = refsOf({ parcel, blocks: oneBlock(box(0, 0), 3, 3), baseZ: 0 });
    expect(catchPoint([-19.9, 0.1], r, 0.5)).toMatchObject({ kind: 'corner', label: 'milieu de la limite' });
    expect(catchPoint([-19.9, 5], r, 0.5)).toMatchObject({ kind: 'edge', label: 'limite de la parcelle' });
    expect(catchAxis([[-10, 3]], [0, 1], 6.9, r, 0.3)).toMatchObject({ d: 7, label: 'aligné : angle du volume 1' });
  });
  it('leaves out what was taken away, and what has no known height', () => {
    const r = refsOf({ parcel, blocks: [], neighbours: [{ ...next, onParcel: true }, { ...next, height: null }], baseZ: 100 });
    expect(r.heights).toEqual([]);
    expect(r.lines.filter((l) => l.label === 'mur du voisin')).toHaveLength(4);
  });
});

describe('typed values', () => {
  it.each<[OpKind, string, Partial<Value>]>([
    ['x', '3,5', { v: 3.5 }], ['x', '−2', { v: -2 }], ['free', '3 ; 1,50', { v: 3, w: 1.5 }], ['turn', '-15', { v: -15 }],
    ['sx', '12', { v: 1.2 }], ['sx', '×2', { v: 2 }], ['sx', '150 %', { v: 1.5 }],
    ['height', '15', { v: 6, exact: true }], ['height', '+3', { v: 3, exact: true }], ['height', 'R+4', { v: 6, exact: true }],
  ])('%s « %s »', (kind, text, value) => { expect(createOp(kind, ctx()).parse(text)).toMatchObject(value); });
  it('says what is expected when it cannot read', () => {
    for (const k of ['x', 'free', 'turn', 'sx', 'height', 'z'] as const) expect(createOp(k, ctx()).parse('abc')).toMatch(/Tapez/);
    expect(createOp('height', ctx()).parse('900')).toMatch(/Impossible/);
  });
});

it('says how far the limit is, without any judgement', () => {
  expect(limitText([box(0, 0)], [parcel])).toBe('à 10,00 m de la limite');
  expect(limitText([box(10, 0)], [parcel])).toBe('touche la limite de la parcelle');
  expect(limitText([box(15, 0)], [parcel])).toBe('dépasse la limite de la parcelle');
});

describe('a gesture', () => {
  const set = (blocks = addBlock(oneBlock(box(0, 0), 3, 3), box(-15, -12, 4, 4)).blocks) => {
    const model = createModel({ blocks, baseZ: 100, testRule: false, testSides: [] });
    let said: Live | null = null;
    const g = createGestures(model, (l) => { said = l; });
    const start = (kind: OpKind, pick: Pick = { block: 1 }) => { model.select(pick); const c = ctx(pick, model.project.blocks); return g.start(createOp(kind, c), c, false); };
    return { model, g, start, said: () => said };
  };
  it('is one step however long, and undo gives back the very same drawing', () => {
    const { model, g, start } = set();
    const before = model.project;
    start('x');
    for (let i = 1; i < 30; i++) g.to(v(i / 10), null, false);
    g.end();
    expect(model.project.blocks[0].outline[0][0]).toBeCloseTo(2.9, 9);
    model.undo();
    expect([model.project === before, model.canUndo()]).toEqual([true, false]);
  });
  it('given up, leaves neither a change nor a step', () => {
    const { model, g, start } = set();
    const before = model.project;
    start('turn');
    g.to(v(30), null, true);
    expect(model.project.blocks).toHaveLength(3);
    g.drop();
    expect([model.project === before, model.canUndo(), model.isHeld(1), model.selected]).toEqual([true, false, false, { block: 1 }]);
  });
  it('given up, keeps what someone else changed meanwhile', () => {
    const { model, g, start } = set();
    start('x');
    g.to(v(3), null, false);
    model.edit({ blocks: model.project.blocks.map((b) => (b.id === 2 ? { ...b, levels: 7 } : b)) });
    g.to(v(4), null, false);
    g.drop();
    expect(model.project.blocks.map((b) => [b.id, b.levels, b.outline[0][0]])).toEqual([[1, 3, 0], [2, 7, -15]]);
  });
  it('copy can be turned on and off on the way; the copy is then what is picked', () => {
    const { model, g, start, said } = set();
    start('x');
    g.to(v(3), null, true);
    g.to(v(3), null, false);
    expect(model.project.blocks).toHaveLength(2);
    g.to(v(4), null, true);
    expect(said()!.said.copy).toBe(true);
    g.end();
    expect(model.project.blocks.map((b) => [b.id, b.outline[0][0]])).toEqual([[1, 0], [2, -15], [3, 4]]);
    expect(model.selected).toEqual({ block: 3 });
    expect(g.correct('×3')).toBeNull();
    expect(model.project.blocks.map((b) => b.outline[0][0])).toEqual([0, -15, 4, 8, 12]);
    model.undo();
    expect([model.project.blocks.length, model.canUndo()]).toEqual([2, false]);
  });
  it('a typed number corrects it, in the direction shown, still one step', () => {
    const { model, g, start } = set();
    start('push', { block: 1, ring: 0, wall: 1 });
    g.to(v(-1.2), null, false);
    g.end();
    expect(g.correct('2')).toBeNull();
    expect(model.project.blocks[0].outline[1][0]).toBe(8);
    expect(g.correct('+3')).toBeNull();
    expect(model.project.blocks[0].outline[1][0]).toBe(13);
    model.undo();
    expect([model.project.blocks[0].outline[1][0], model.canUndo()]).toEqual([10, false]);
    expect(g.last()).toBeNull();
  });
  it('stays at the last possible shape when pulled too far', () => {
    const { model, g, start } = set();
    start('push', { block: 1, ring: 0, wall: 1 });
    g.to(v(-5), null, false);
    g.to(v(-50), null, false);
    g.end();
    expect(model.project.blocks[0].outline[1][0]).toBe(5);
  });
  it('takes nothing that is held', () => {
    const { model, start } = set();
    model.hold(1, true);
    expect(start('x')).toBe(false);
  });
  it('writes nothing in the drawing before it moves', () => {
    const { model, g, start } = set();
    start('height');
    g.end();
    expect(model.canUndo()).toBe(false);
  });
});
