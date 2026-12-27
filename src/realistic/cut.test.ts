import { describe, expect, it } from 'vitest';
import type { Pt } from '../volume/frame';
import { overlapArea, ringsCross, unionArea } from '../volume/shape';
import { FRESH, addPoint, areasOf, createHistory, fault, hasBuildings, lineCrosses, movePoint, moveSide, readCut, removePoint, simplify, squareOff, startOutlines, type Footprint, type Outline } from './cut';
import { groundMesh } from './ground';

const box = (x: number, y: number, w: number, d: number): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const b = (ring: Pt[], holes: Pt[][] = []): Footprint => ({ ring, holes });
const hidden = (list: Outline[]) => areasOf(list).flatMap((a) => [a.outline, ...a.holes]);
const parcel = [box(0, 0, 20, 30)];

describe('proposed cut', () => {
  it('takes the parcel with what its building has outside, and the margin', () => {
    const own = box(2, -1, 16, 12); // oversteps the street line by 1 m
    const h = hidden(startOutlines('parcel', parcel, [b(own)], 0.5));
    expect(unionArea(h)).toBeCloseTo(21 * 31 + 17, 0);
    expect(overlapArea([own], h)).toBeCloseTo(16 * 12, 1);
  });
  it('leaves the neighbour whole, badly aligned or wall to wall, whatever the margin', () => {
    const near = box(19.4, 0, 12, 30);
    const h = hidden(startOutlines('parcel', parcel, [b(box(0, 0, 19.4, 10)), b(near)], 5));
    expect(overlapArea([near], h)).toBeLessThan(5); // the drawn line may move by some 30 cm
    expect(overlapArea([box(0, 0, 19, 30)], h)).toBeCloseTo(19 * 30, 0);
  });
  it('of one footprint drawn over several parcels, takes the part of this one', () => {
    const block = box(-20, 0, 60, 12);
    const h = hidden(startOutlines('buildings', parcel, [b(block)], 0.5));
    expect(Math.abs(overlapArea([block], h) - 20 * 12)).toBeLessThan(5);
  });
  it('spares a building on an enclave', () => {
    const enclave = box(8, 10, 6, 6);
    const land = [...parcel, [...enclave].reverse()];
    const out = startOutlines('parcel', land, [b(enclave)], 0.5);
    expect(out.map((o) => o.keep)).toEqual([false, true]);
    expect(overlapArea([enclave], hidden(out))).toBeLessThan(0.5);
  });
  it('keeps the garden with buildings only, and knows when there are none', () => {
    const house = b(box(5, 5, 8, 8));
    expect(unionArea(hidden(startOutlines('buildings', parcel, [house, b(box(5, 20, 4, 4))], 0)))).toBeCloseTo(80, 0);
    expect(hasBuildings(parcel, [house])).toBe(true);
    expect(hasBuildings(parcel, [b(box(30, 0, 5, 5))])).toBe(false);
    expect(startOutlines('buildings', parcel, [], 0.5)).toEqual([]);
  });
});

describe('reshaping', () => {
  const r = box(0, 0, 10, 10);
  it('moves, adds and removes a point, and slides a side across itself only', () => {
    expect(movePoint(r, 1, [12, -1])[1]).toEqual([12, -1]);
    expect(addPoint(r, 3)[4]).toEqual([0, 5]);
    expect(removePoint(addPoint(r, 0), 1)).toEqual(r);
    expect(moveSide(r, 0, [3, -2])).toEqual([[0, -2], [10, -2], [10, 10], [0, 10]]);
  });
  it('says why an outline is refused', () => {
    expect(fault(r)).toBeNull();
    expect(fault(movePoint(r, 0, [5, 14]))).toMatch(/croisent/);
    expect(fault(r.slice(0, 2))).toMatch(/trois/);
    expect(fault(box(0, 0, 0.5, 1))).toMatch(/1 m²/);
    expect(lineCrosses([[0, 0], [10, 0], [10, 10], [5, -5]])).toBe(true);
    expect(lineCrosses([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]])).toBe(false);
  });
  it('joins zones that overlap, and keeps what is to be kept', () => {
    expect(areasOf([{ ring: r, keep: false }, { ring: box(5, 5, 10, 10), keep: false }])).toHaveLength(1);
    const a = areasOf([{ ring: [...r].reverse(), keep: false }, { ring: box(2, 2, 3, 3), keep: true }]);
    expect(a[0].holes).toHaveLength(1);
    expect(unionArea(hidden([{ ring: r, keep: false }, { ring: box(2, 2, 3, 3), keep: true }]))).toBeCloseTo(91, 1);
  });
  it('makes one corner of a small step, and leaves larger ones', () => {
    expect(squareOff([[0, 0], [10, 0], [10, 9.5], [9.5, 9.5], [9.5, 10], [0, 10]], 0.8)).toHaveLength(4);
    expect(squareOff([[0, 0], [10, 0], [10, 8], [8, 8], [8, 10], [0, 10]], 0.8)).toHaveLength(6);
  });
  it('simplifies without moving corners', () => {
    const s = simplify([[0, 0], [5, 0.05], [10, 0], [10, 10], [4, 9.95], [0, 10]], 0.12);
    expect(s).toHaveLength(4);
    expect(ringsCross(s, s)).toBe(false);
  });
});

it('undoes a whole drag in one step', () => {
  const h = createHistory(0);
  h.live(1); h.live(2); h.commit(); h.set(3);
  h.undo(); expect(h.value).toBe(2);
  h.undo(); expect(h.value).toBe(0);
  expect(h.canUndo()).toBe(false);
  h.redo(); h.redo(); expect(h.value).toBe(3);
  h.undo(); h.set(9); expect(h.canRedo()).toBe(false);
});

describe('stored cut', () => {
  const good = { corners: '0,0', cut: { on: true, start: 'drawn', margin: 1, outlines: [{ ring: box(0, 0, 5, 5), keep: false }] } };
  const read = (f: (g: any) => void) => { const g = structuredClone(good) as any; f(g); return readCut(g); };
  it('comes back as saved, and nothing more', () => {
    expect(read((g) => { g.cut.x = 1; g.y = 2; g.cut.outlines[0].z = 3; })).toEqual(good);
    expect(readCut({ corners: '', cut: FRESH })).toEqual({ corners: '', cut: FRESH });
  });
  it.each<[string, (g: any) => void]>([
    ['no cut', (g) => { delete g.cut; }], ['unknown start', (g) => { g.cut.start = 'x'; }], ['huge margin', (g) => { g.cut.margin = 1e9; }],
    ['crossed outline', (g) => { g.cut.outlines[0].ring = [[0, 0], [5, 5], [5, 0], [0, 6]]; }], ['not a number', (g) => { g.cut.outlines[0].ring[0][0] = null; }],
    ['outline missing', (g) => { g.cut.outlines = [null]; }], ['corners missing', (g) => { g.corners = 3; }],
  ])('ignores: %s', (_n, f) => expect(read(f)).toBeNull());
  it('ignores what is no object', () => expect([null, 3, 'x', []].map(readCut)).toEqual([null, null, null, null]));
});

describe('plain ground', () => {
  it('covers the cut without its kept part, on the slope, with no crack', () => {
    const { top, rim, under } = groundMesh([{ outline: box(0, 0, 40, 23), holes: [box(5, 5, 4, 4).reverse()] }], ([x]) => x / 10);
    const p = top.attributes.position;
    let area = 0;
    const sides = new Map<string, number>();
    for (let i = 0; i < p.count; i += 3) {
      const t = [0, 1, 2].map((k): Pt => [p.getX(i + k), -p.getZ(i + k)]);
      area += Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1])) / 2;
      expect(p.getY(i)).toBeCloseTo(t[0][0] / 10, 4);
      t.forEach((a, k) => { const key = [a, t[(k + 1) % 3]].map(String).sort().join('|'); sides.set(key, (sides.get(key) ?? 0) + 1); });
    }
    expect(area).toBeCloseTo(40 * 23 - 16, 2);
    expect(under.attributes.position.count).toBeGreaterThan(0);
    // A side used once is on the edge: exactly those have a rim (two triangles each).
    expect([...sides.values()].filter((n) => n === 1).length * 6).toBe(rim.attributes.position.count);
  });
  it('stays light for a cut kilometres wide, as a file could hold', () => {
    const { top, under } = groundMesh([{ outline: box(-5000, -5000, 10000, 10000), holes: [] }], () => 0);
    expect(top.getAttribute('position').count + under.getAttribute('position').count).toBeLessThan(400_000);
  });
});
