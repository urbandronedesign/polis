import { describe, expect, it } from 'vitest';
import type { Pt } from './frame';
import { addBlock, areaOf, byId, carve, coverOf, floorsOf, isolate, pullTop, pushWall, remove, resize, shift, tangled, topOf, type Block } from './blocks';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const base = (): Block[] => addBlock([], rect(0, 0, 10, 8), 0, 3, 4).blocks;
const volume = (bs: Block[]) => bs.reduce((s, b) => s + areaOf(b) * b.levels * b.floorH, 0);

describe('push/pull a roof', () => {
  it('adds and removes whole floors', () => {
    expect(pullTop(base(), 1, 6.2)[0].levels).toBe(6);
    expect(pullTop(base(), 1, -4)[0].levels).toBe(3);
    expect(pullTop(base(), 1, -50)[0].levels).toBe(1); // nothing under it to dig into
    expect(pullTop(base(), 1, 500)[0].levels).toBe(20);
  });
  it('carries what stands on it', () => {
    const { blocks, id } = addBlock(base(), rect(1, 1, 4, 4), 12);
    expect(byId(pullTop(blocks, 1, 3), id)!.from).toBe(15);
    expect(byId(resize(blocks, 1, { floorH: 3.5 })!, id)!.from).toBe(14);
    expect(byId(remove(blocks, 1), id)!.from).toBe(0);
  });
  it('a shape drawn on a roof and pushed down digs a courtyard, floor by floor', () => {
    const { blocks, id } = addBlock(base(), rect(3, 2, 4, 4), 12);
    const cut = pullTop(blocks, id, -3 - 6); // its own floor, then two more
    expect(byId(cut, id)?.holes ?? []).toHaveLength(1);
    expect(volume(cut)).toBeCloseTo(80 * 12 - 16 * 6, 3);
    expect(floorsOf(cut).map((f) => Math.round(f.area))).toEqual([80, 80, 64, 64]);
    expect(volume(pullTop(blocks, id, -500))).toBeCloseTo(64 * 12, 3); // right through
  });
  it('at an edge it makes a notch, across the middle it leaves two volumes', () => {
    const notch = carve(base(), [rect(0, 0, 4, 4)], 9, 12);
    expect(notch).toHaveLength(2);
    expect(notch[1].outline).toHaveLength(6);
    const two = carve(base(), [rect(4, -1, 2, 10)], 0, 12);
    expect(two.map((b) => Math.round(areaOf(b)))).toEqual([32, 32]);
    expect(new Set(two.map((b) => b.id)).size).toBe(2);
  });
});

describe('push/pull a wall', () => {
  it('moves the whole block, or one floor only', () => {
    expect(areaOf(pushWall(base(), 1, 0, 0, 2)![0])).toBeCloseTo(100, 6);
    const one = pushWall(base(), 1, 0, 0, -2, 3)!;
    expect(floorsOf(one).map((f) => Math.round(f.area))).toEqual([80, 80, 80, 60]);
    const mid = pushWall(base(), 1, 0, 0, 1, 1)!;
    expect(floorsOf(mid).map((f) => Math.round(f.area))).toEqual([80, 90, 80, 80]);
    expect(byId(mid, 1)!.from).toBe(3); // the floor being dragged keeps the id
  });
  it('a courtyard wall moves too, but never through the façade', () => {
    const yard = carve(base(), [rect(3, 2, 4, 4)], 0, 12);
    const wide = pushWall(yard, 1, 1, 0, -1)!;
    expect(Math.abs(areaOf(wide[0]) - 64)).toBeCloseTo(4, 6);
    for (let w = 0; w < 4; w++) expect(pushWall(yard, 1, 1, w, -20)).toBeNull();
    expect(pushWall(yard, 1, 0, 0, -3)).toBeNull();
  });
  it('a short wall left by a cut does not block the others', () => {
    const b = carve(base(), [rect(0, 0, 4, 0.2)], 0, 12);
    expect(pushWall(b, 1, 0, b[0].outline.findIndex((p) => p[0] === 10 && p[1] === 0), 1)).not.toBeNull();
  });
});

describe('floors', () => {
  it('names them, and counts a part drawn twice once', () => {
    const { blocks } = addBlock(base(), rect(5, 0, 10, 8), 0, 3, 2);
    expect(floorsOf(blocks).map((f) => [f.name, Math.round(f.area)])).toEqual([['RDC', 120], ['R+1', 120], ['R+2', 80], ['R+3', 80]]);
    expect(coverOf(blocks)).toBeCloseTo(120, 3);
    expect(tangled(blocks)).toBe(false);
  });
  it('says when floors do not line up', () => {
    const { blocks } = addBlock(base(), rect(5, 0, 10, 8), 0, 4, 2);
    expect(tangled(blocks)).toBe(true);
    expect(floorsOf(blocks)[1].name).toBe('+3,00 m');
  });
  it('isolating a floor changes nothing to the volume; moving takes what is above', () => {
    const iso = isolate(base(), 1, 2);
    expect(volume(iso)).toBeCloseTo(volume(base()), 9);
    expect(iso.map((b) => [b.from, topOf(b)])).toEqual([[0, 6], [6, 9], [9, 12]]);
    const low = iso[0].id;
    expect(shift(iso, low, 5, 0).every((b) => b.outline[0][0] === 5)).toBe(true);
  });
});
