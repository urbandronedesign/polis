import { describe, expect, it } from 'vitest';
import type { Pt } from './frame';
import { atLevel, createModel, oneBlock, type Project } from './model';
import { duplicate, show } from './variants';

const box = (x: number): Pt[] => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
const start: Project = { blocks: oneBlock(box(0), 2, 3), baseZ: 100, testRule: false, testSides: [] };
const shown = () => { const m = createModel(start); expect(m.preview(atLevel(m.settled, 103))).toBe(true); expect([m.project.baseZ, m.settled.baseZ]).toEqual([103, 100]); return m; };

describe('a change that is only shown', () => {
  it('goes away without a trace', () => {
    const m = shown();
    m.preview(atLevel(m.settled, 105));
    m.preview(null);
    expect(m.project).toBe(start);
    expect([m.canUndo(), m.canRedo()]).toEqual([false, false]);
  });
  it('is what « Annuler » takes back first, and « Rétablir » never brings it again', () => {
    const m = shown();
    m.preview(null);
    m.edit({ baseZ: 101 });
    m.undo();
    m.preview(atLevel(m.settled, 103));
    expect(m.undo()).toBe(true);
    expect(m.project).toBe(start);
    m.preview(atLevel(m.settled, 103));
    expect(m.redo()).toBe(true);
    expect(m.project.baseZ).toBe(101);
  });
  it('never enters what someone draws, holds or moves meanwhile', () => {
    let m = shown();
    m.edit({ hidden: ['a'] });
    expect([m.project.baseZ, m.project.hidden]).toEqual([100, ['a']]);
    m.undo();
    expect(m.project).toBe(start);
    m = shown();
    const letGo = m.hold(1);
    expect(m.project).toBe(start);
    expect(m.preview({ baseZ: 103 })).toBe(false);
    letGo();
    m = shown();
    m.drag({ blocks: [{ ...start.blocks[0], outline: box(3) }] });
    m.endDrag();
    expect(m.project.baseZ).toBe(100);
    m.undo();
    expect(m.project).toBe(start);
  });
  it('stays out of the other variant', () => {
    const m = createModel(start);
    duplicate(m);
    m.preview(atLevel(m.settled, 103));
    show(m, 0);
    expect([m.project.baseZ, m.project.variants!.z ?? m.project.baseZ]).toEqual([100, 100]);
  });
});
