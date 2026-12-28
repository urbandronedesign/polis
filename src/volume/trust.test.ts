/** What the tools say and accept: labels that agree with the panel, numbers read whole, drawings that open again. */
import { describe, expect, it } from 'vitest';
import { readDrawing } from '../project/file';
import { LIMITS, addBlock, outsideOf, type Block } from './blocks';
import { command } from './commands';
import { dig, split } from './edits';
import type { Pt } from './frame';
import { createGestures, type Live } from './gesture';
import { createModel, type Model, type Pick } from './model';
import { readNumber, readPair, readSizes } from './numbers';
import { createOp, limitText, type OpContext, type OpKind, type Value } from './ops';
import { OUT_M2, catchAngle, catchWall, refsOf } from './refs';
import { isValid, soundRing } from './shape';

const box = (x: number, y: number, w = 10, d = 10): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const block = (id: number, outline: Pt[], more: Partial<Block> = {}): Block => ({ id, outline, holes: [], from: 0, levels: 3, floorH: 3, ...more });
const parcel = box(0, 0, 40, 30);
const none = new Set<number>();
const model = (blocks: Block[]) => createModel({ blocks, baseZ: 0, testRule: false, testSides: [] });
const ctx = (blocks: Block[], pick: Pick, more: Partial<OpContext> = {}): OpContext => ({
  blocks, pick, parcel, refs: refsOf({ parcel, blocks, without: new Set([pick.block, ...(pick.also ?? [])]), baseZ: 0 }), origin: [15, 15], u: [1, 0], v: [0, 1], ...more,
});
const v = (n: number, w = 0): Value => ({ v: n, w });

describe('the limit, in words', () => {
  const notched: Pt[] = [[0, 0], [30, 0], [30, 20], [20, 20], [20, 8], [10, 8], [10, 20], [0, 20]];
  const hole: Pt[] = [...box(10, 10, 6, 6)].reverse();
  it('says « dépasse » by the area outside, before anything else', () => {
    for (const [rings, land] of [
      [[box(0, -5)], [parcel]], // on one limit, over another
      [[box(0, 5, 5, 5), box(60, 5, 5, 5)], [parcel]], // one of two far outside
      [[box(5, 2, 20, 14)], [notched]], // every corner inside, over the notch
      [[box(-3, 0)], [parcel]],
      [[box(8, 8, 12, 12)], [parcel, hole]], // over someone else's land inside the parcel
    ] as [Pt[][], Pt[][]][]) expect(limitText(rings, land)).toBe('dépasse la limite de la parcelle');
  });
  it('counts the other parts of the parcel, and the courtyard of the volume', () => {
    expect(limitText([box(45, 5)], [parcel, box(42, 0, 20, 30)])).toBe('à 3,00 m de la limite');
    // The part between two that touch is no limit.
    expect(limitText([box(35, 10)], [parcel, box(40, 0, 20, 30)])).toBe('à 10,00 m de la limite');
    expect(limitText([box(8, 8, 10, 10), [...box(9, 9, 8, 8)].reverse()], [parcel, hole])).toBe('à 1,00 m de la limite');
  });
  it('measures from the walls, not only from the corners', () => {
    const point: Pt[] = [[0, 0], [40, 0], [40, 30], [22, 30], [20, 16], [18, 30], [0, 30]];
    expect(limitText([box(10, 2, 20, 10)], [point])).toBe('à 2,00 m de la limite');
    expect(limitText([box(10, 5, 20, 10)], [point])).toBe('à 1,00 m de la limite');
  });
  it('never says other than the panel', () => {
    let s = 5;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const land = i % 2 ? [parcel, hole] : [notched];
      const b = [block(1, box(rnd() * 40 - 6, rnd() * 34 - 6, 1 + rnd() * 9, 1 + rnd() * 9))];
      expect(limitText([b[0].outline], land).startsWith('dépasse')).toBe(outsideOf(b, land) > OUT_M2);
    }
  });
  it('counts what the volume carries', () => {
    const blocks = [block(1, box(2, 2)), block(2, box(-2, 4, 8, 4), { from: 9 })];
    const m = model(blocks);
    let said: Live | null = null;
    const g = createGestures(m, (l) => { said = l; });
    m.select({ block: 1 });
    const c = ctx(blocks, { block: 1 });
    g.start(createOp('y', c), c, false);
    g.to(v(1), null, false);
    expect(said!.said.limit).toBe('dépasse la limite de la parcelle');
  });
});

describe('what was caught, in words', () => {
  const tilted: Pt[] = [[0, 0], [100, 1.7], [100, 60], [0, 60]];
  it('says « limite » only when the whole wall is on it', () => {
    for (const d of [4.2, 4.6, 4.8, 4.9]) {
      const got = catchWall([5, 5], [15, 5], [0, -1], d, refsOf({ parcel: tilted, blocks: [], without: none, baseZ: 0 }), 0.3);
      expect(got?.label).not.toBe('limite de la parcelle');
      if (got?.label.startsWith('un angle')) expect(limitText([[[5, 5 - got.d], [15, 5 - got.d], [15, 20], [5, 20]]], [tilted])).toMatch(/dépasse|touche/);
    }
    const flush = catchWall([5, 5], [15, 5], [0, -1], 4.8, refsOf({ parcel, blocks: [], without: none, baseZ: 0 }), 0.3)!;
    expect([flush.d, flush.label]).toEqual([5, 'limite de la parcelle']);
  });
  it('names a square angle as such', () => {
    const refs = refsOf({ parcel, blocks: [], without: none, baseZ: 0 });
    expect(catchAngle([[1, 0]], 89, { ...refs, dirs: [{ dir: [1, 0], label: 'parallèle à la rue' }] }, 2)).toEqual({ deg: 90, label: 'perpendiculaire à la rue' });
    expect(catchAngle([[1, 0]], 1, { ...refs, dirs: [{ dir: [0, 1], label: 'plein nord' }] }, 2)).toEqual({ deg: 0, label: 'plein est-ouest' });
    expect(catchAngle([[1, 0]], 89, { ...refs, dirs: [{ dir: [0, 1], label: 'plein nord' }] }, 2)).toEqual({ deg: 90, label: 'plein nord' });
  });
  it('lets a copy catch what it leaves behind, and nothing else', () => {
    const blocks = [block(1, box(11, 11))];
    const op = createOp('x', ctx(blocks, { block: 1 }, { refsCopy: () => refsOf({ parcel, blocks, without: none, baseZ: 0 }) }));
    expect(op.aim(v(9.8), 0.3, true)).toMatchObject({ value: { v: 10 } });
    expect(op.aim(v(9.8), 0.3, false).label).toBeUndefined();
  });
});

describe('typed numbers', () => {
  it('are read whole, or not at all', () => {
    for (const [t, n] of [[',5', 0.5], ['.5', 0.5], ['- 3', -3], ['− 3', -3], ['-,5', -0.5], ['3 m', 3], ['1 000', 1000], ['1 000,25', 1000.25], ['+ 2', 2]] as const) expect(readNumber(t)?.v).toBe(n);
    for (const t of ['2+1', '3,1,5', '3 4', '3 cm', 'abc', '', '-', ',', '1e3', '--3', '3-']) expect(readNumber(t)).toBeNull();
    expect(readPair('- 3 ; 2')?.map((x) => x.v)).toEqual([-3, 2]);
    expect(readPair('3,1,5')).toBeNull();
    expect(readSizes('12,50 × 8')).toEqual([12.5, 8]);
    for (const t of ['-12 × 8', '12', '12 × 8 × 3', '12 ×']) expect(readSizes(t)).toBeNull();
  });
  const c = () => ctx([block(1, box(10, 10))], { block: 1 });
  it.each<[OpKind, string, Partial<Value>]>([
    ['x', '- 3', { v: -3 }], ['x', ',5', { v: 0.5 }], ['height', '- 3', { v: -3 }], ['height', 'R + 4', { v: 6 }],
    ['sx', '×1,2', { v: 1.2 }], ['sx', '1,2×', { v: 1.2 }], ['sx', '120 %', { v: 1.2 }], ['turn', '90°', { v: 90 }], ['turn', '- 15', { v: -15 }],
  ])('%s « %s »', (kind, text, value) => { expect(createOp(kind, c()).parse(text)).toMatchObject(value); });
  it.each<[OpKind, string]>([['x', '2+1'], ['sx', '+2'], ['sx', '-2'], ['sx', '×-2'], ['sx', '1,2×3'], ['free', '3,1,5'], ['height', 'R+4 m'], ['turn', '3 m']])('refuses %s « %s »', (kind, text) => {
    expect(typeof createOp(kind, c()).parse(text)).toBe('string');
  });
});

describe('a typed number belongs to what is picked', () => {
  const set = () => {
    const m = model([block(1, box(10, 10)), block(2, box(25, 10, 5, 5))]);
    const g = createGestures(m, () => {});
    const at = (kind: OpKind, more: Partial<OpContext> = {}): [ReturnType<typeof createOp>, OpContext] => { const c = ctx(m.project.blocks, { block: 1 }, more); return [createOp(kind, c), c]; };
    m.select({ block: 1 });
    return { m, g, at };
  };
  it('and not to the last gesture on another one', () => {
    const { m, g, at } = set();
    g.start(...at('x'), false);
    g.to(v(2), null, false);
    g.end();
    expect(g.last()).not.toBeNull();
    m.select({ block: 1, also: [2] });
    m.select({ block: 1 });
    expect(g.last()).toBeNull();
    expect(g.correct('7')).toBe('Rien à corriger.');
    expect(m.project.blocks[0].outline[0][0]).toBe(12);
  });
  it('3 after a typed -3 is 3; after a pull to the left it stays to the left', () => {
    const { m, g, at } = set();
    expect(g.typed(...at('x'), '-3')).toBeNull();
    expect(g.correct('3')).toBeNull();
    expect(m.project.blocks[0].outline[0][0]).toBe(13);
    m.undo();
    g.start(...at('x'), false);
    g.to(v(-2), null, false);
    g.end();
    g.correct('4');
    expect(m.project.blocks[0].outline[0][0]).toBe(6);
    g.correct('+4');
    expect(m.project.blocks[0].outline[0][0]).toBe(14);
  });
  it('keeps the proportions of a stretch it corrects', () => {
    const { m, g, at } = set();
    g.start(...at('sx'), false);
    g.to({ v: 2, w: 1 }, null, false);
    g.end();
    expect(g.correct('20')).toBeNull();
    const [a, , c] = m.project.blocks[0].outline;
    expect([c[0] - a[0], c[1] - a[1]].map((x) => +x.toFixed(6))).toEqual([20, 20]);
  });
  it('loses nothing when the correction is refused', () => {
    const { m, g, at } = set();
    g.start(...at('x'), false);
    g.to(v(2), null, true);
    g.end();
    const after = m.project;
    expect(g.correct('9000')).toMatch(/Trop loin/);
    expect(m.project).toBe(after);
    expect(g.last()).not.toBeNull();
  });
});

it('stretches as far as the hand goes, wherever the pivot is', () => {
  const blocks = [block(1, box(10, 10))];
  for (const x of [10, 15, 20]) {
    // The handle is 8 m from the pivot; 4 m further it is half as far again.
    const op = createOp('sx', ctx(blocks, { block: 1 }, { origin: [x, 15], grip: 8 }));
    const o = op.apply(op.aim(v(4), null).value)!.blocks[0].outline;
    expect(o[1][0] - o[0][0]).toBeCloseTo(15, 6);
  }
});

describe('a drawing that is accepted opens again', () => {
  const opens = (m: Model) => { expect(readDrawing(JSON.parse(JSON.stringify({ corners: '', project: m.project })))).toBeTruthy(); };
  it('too high, too far, too many: refused in words, and nothing is lost', () => {
    const m = model([block(1, box(10, 10))]);
    const g = createGestures(m, () => {});
    m.select({ block: 1 });
    for (const [kind, text] of [['z', '600'], ['x', '6000'], ['sx', '×2000']] as [OpKind, string][]) {
      const c = ctx(m.project.blocks, { block: 1 });
      expect(g.typed(createOp(kind, c), c, text)).toMatch(/\d/);
      expect(m.canUndo()).toBe(false);
      opens(m);
    }
    let said: string | null = null;
    for (let i = 0; i < 12 && !said; i++) {
      m.select({ block: 1, also: m.project.blocks.slice(1).map((b) => b.id) });
      said = command('dupliquer').run({ model: m, parcel, where: null }, {});
    }
    expect(said).toMatch(/500/);
    expect(m.project.blocks.length).toBeLessThanOrEqual(LIMITS.volumes);
    opens(m);
  });
  it('whatever is done to it', () => {
    let s = 11;
    const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const far = (n: number) => (rnd() - 0.5) * 10 ** (rnd() * n);
    let accepted = 0;
    const m = model([block(1, box(10, 10))]);
    for (let i = 0; i < 600; i++) {
      const list = m.project.blocks;
      const k = Math.floor(rnd() * list.length);
      const [dx, dy] = [far(5), far(5)];
      const next = i % 3 ? list.map((b, j) => (j === k ? { ...b, from: Math.max(0, b.from + far(4)), levels: 1 + Math.floor(rnd() * 80), floorH: 2 + rnd() * 6, outline: b.outline.map(([x, y]): Pt => [x + dx, y + dy]) } : b))
        : addBlock(list, box(dx, dy, 1 + rnd() * 20, 1 + rnd() * 20)).blocks;
      const ok = i % 2 ? m.edit({ blocks: next }) : m.drag({ blocks: next });
      if (i % 2 === 0) m.endDrag();
      if (ok) { accepted++; opens(m); } else expect(m.why()).toMatch(/\S/);
    }
    expect(accepted).toBeGreaterThan(20);
  });
});

it('refuses an outline that touches itself, and one saved so before can still be edited', () => {
  const pinched: Pt[] = [[0, 0], [10, 0], [10, 10], [5, 0], [0, 10]];
  expect(isValid(pinched)).toBe(false);
  // 5 cm away, or a real L: nothing touches.
  expect(isValid([[0, 0], [10, 0], [10, 10], [5, 0.05], [0, 10]])).toBe(true);
  expect(isValid([[0, 0], [10, 0], [10, 5], [5, 5], [5, 10], [0, 10]])).toBe(true);
  expect(soundRing(pinched, [[0, 0], [10, 0], [10, 10], [5, 5], [0, 10]])).toBe(false);
  expect(soundRing([[0, 0], [10, 0], [10, 12], [5, 0], [0, 10]], pinched)).toBe(true);
});

it('keeps groups through « Creuser » and « Scinder »', () => {
  const b = [block(1, box(0, 0, 20, 20), { group: 1 }), block(2, box(30, 0, 5, 5), { group: 1 }), block(3, box(5, 5, 5, 5))];
  const dug = dig(b, [3]) as Block[];
  expect(dug.every((x) => x.group === 1)).toBe(true);
  expect(split([b[0], b[1]], [1], [10, -1], [10, 21])!.blocks.every((x) => x.group === 1)).toBe(true);
});

it('forgets who listened once they leave', () => {
  const m = model([block(1, box(0, 0))]);
  let n = 0;
  const off = m.subscribe(() => { n++; });
  m.select({ block: 1 });
  off();
  m.select(null);
  expect(n).toBe(1);
});
