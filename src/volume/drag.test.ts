import { describe, expect, it } from 'vitest';
import { byId, ownChange, pullTop, pushWall, remove, resize, shift, addBlock, type Block } from './blocks';
import { createModel, oneBlock } from './model';
import type { Pt } from './frame';

const sq = (x: number): Pt[] => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
const two = (): Block[] => addBlock(oneBlock(sq(0), 3, 3), sq(20), 0, 3, 3).blocks;
const model = (blocks = two()) => createModel({ blocks, baseZ: 0, testRule: false, testSides: [] });
const seen = (m: ReturnType<typeof model>) => m.project.blocks.map((b) => [b.id, b.levels, b.outline[0][0]]);

describe('a drag changes its own volume only', () => {
  it('keeps what the assistant changed meanwhile on another volume, before and during the drag', () => {
    const m = model();
    const start = m.project.blocks;
    const mine = ownChange(start);
    const live = (dx: number) => m.drag({ blocks: mine(m.project.blocks, shift(start, 1, dx, 0)).blocks });
    m.edit({ blocks: resize(m.project.blocks, 2, { levels: 6 })! }); // the finger is down, still
    live(1);
    expect(seen(m)).toEqual([[1, 3, 1], [2, 6, 20]]);
    m.edit({ blocks: resize(m.project.blocks, 2, { levels: 7 })! });
    live(2);
    live(0); // back where it began: volume 1 too
    m.endDrag();
    expect(seen(m)).toEqual([[1, 3, 0], [2, 7, 20]]);
  });
  it('is the same as before when nothing else changes', () => {
    const start = addBlock(two(), sq(0), 9).blocks; // 3 stands on 1
    const mine = ownChange(start);
    let now = start;
    for (const next of [shift(start, 1, 2, 0), pullTop(start, 1, 6), pushWall(start, 1, 0, 1, 1, 1)!, pullTop(start, 3, -6), start]) {
      const r = mine(now, next);
      expect(r).toEqual({ blocks: next, mixed: false });
      now = r.blocks;
    }
  });
  it('does not bring back a volume deleted meanwhile, nor take a number already used', () => {
    const start = two();
    const mine = ownChange(start);
    const moved = mine(start, shift(start, 1, 1, 0)).blocks;
    expect(mine(remove(moved, 2), shift(start, 1, 2, 0)).blocks.map((b) => b.id)).toEqual([1]);
    const other = ownChange(start);
    const more = addBlock(start, sq(40)).blocks; // number 3, made by someone else
    for (let i = 0; i < 2; i++) {
      const r = other(more, pushWall(start, 1, 0, 1, 1, 1)!).blocks; // splits volume 1: its new parts are 3 and 4 too
      expect(new Set(r.map((b) => b.id)).size).toBe(r.length);
      expect(byId(r, 3)!.outline[0][0]).toBe(40);
      expect(r.length).toBe(5);
    }
  });
  it('knows which volumes are held, those they carry included', () => {
    const m = model(addBlock(two(), sq(0), 9).blocks);
    const go = m.hold(1);
    expect([1, 2, 3].map((i) => m.isHeld(i))).toEqual([true, false, true]);
    go();
    expect(m.isHeld(1)).toBe(false);
  });
});
