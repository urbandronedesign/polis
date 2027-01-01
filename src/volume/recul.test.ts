import { describe, expect, it } from 'vitest';
import { oneBlock } from './model';
import { fieldOf, gapsOf, leftBy, parallel, testAsks, wordsOf } from './recul';
import { withShape } from './shaped';
import { move, solidOf } from './forme/solid';
import type { Block } from './blocks';
import type { Pt } from './frame';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** 18 × 28 m; side 1 is in the east, side 3 in the west. */
const parcel = box(-9, -14, 9, 14);
const at = (blocks: Block[], testSides = [1, 3]) => gapsOf(blocks, parcel, testAsks({ testRule: true, testSides }, parcel));

describe('distances to the chosen limits', () => {
  it('four storeys of 3 m ask for 6 m: the west has 4, the east 3', () => {
    const [east, west] = at(oneBlock(box(-5, -14, 6, 7.5), 4, 3));
    expect([east.side, east.need, east.has, east.lack]).toEqual([1, 6, expect.closeTo(3, 6), expect.closeTo(3, 6)]);
    expect([west.side, west.need, west.has, west.lack]).toEqual([3, 6, expect.closeTo(4, 6), expect.closeTo(2, 6)]);
    expect(wordsOf(west)).toEqual({ short: 'Manque 2,00 m', long: 'essai : 4,00 m sur 6,00 m, à 12,00 m de haut', bad: true });
  });
  it('3 m at least, and exactly enough is not missing', () => {
    const [east] = at(oneBlock(box(-5, -14, 6, 7.5), 2, 3), [1]);
    expect(east.need).toBe(3);
    expect(wordsOf(east)).toMatchObject({ short: 'Reste 0,00 m', bad: false });
  });
  it('a set-back top counts at its own height', () => {
    const [low] = oneBlock(box(-5, -14, 5, 7), 2, 3);
    const [top] = oneBlock(box(-3, -14, 3, 7), 2, 3);
    const [east] = at([low, { ...top, id: 2, from: 6 }], [1]);
    // 4 m for 3 below; 6 m for 6 above.
    expect([east.high, east.lack]).toEqual([12, expect.closeTo(0, 6)]);
  });
  it('beyond the limit is said as such, on that side only', () => {
    const [east, west] = at(oneBlock(box(-5, -10, 11, 7), 2, 3));
    expect(east.has).toBeCloseTo(-2, 6);
    expect(wordsOf(east).short).toBe('Franchit la limite');
    expect(west.has).toBeCloseTo(4, 6);
  });
  it('a free shape is measured where it stands, not as a straight block', () => {
    const [b] = oneBlock(box(-5, -14, 3, 7), 4, 3);
    const s = solidOf(b);
    const ceiling = s.v.flatMap((v, i) => (v[2] > 11 && v[0] > 2 ? [i] : []));
    const f = withShape(b, move(s, ceiling, [-4, 0, 0]));
    const [east] = at([f], [1]);
    // 6 m from the limit at the foot, 10 m at the top: 3 m asked at 0 to 6 m high.
    expect(east.lack).toBeCloseTo(-3, 1);
  });
  it('nothing while the test is off, or with no volume', () => {
    expect(gapsOf(oneBlock(box(-5, -5, 5, 5), 2, 3), parcel, testAsks({ testRule: false, testSides: [1] }, parcel))).toEqual([]);
    expect(at([])).toEqual([]);
  });
});

it('the distances given to the graphics card', () => {
  const f = fieldOf(parcel, new Map([[1, 0]]));
  const read = (x: number, y: number) => {
    const k = Math.floor(((y - f.y0) / f.h) * f.n) * f.n + Math.floor(((x - f.x0) / f.w) * f.n);
    return [f.data[k * 2], f.data[k * 2 + 1]];
  };
  expect(read(5, 0)[0]).toBeCloseTo(4, 0);
  expect(read(-8, 0).map(Math.round)).toEqual([17, 1]);
  expect(read(12, 0)[0]).toBeLessThan(-2.7); // out by the chosen limit
  expect(read(-12, 0)[0]).toBeGreaterThan(20); // out by another
  expect(read(-12, 0)[1]).toBeLessThan(-2.7);
});

it('the line inside a limit stops with the parcel', () => {
  expect(parallel(parcel, 1, 3)!.map((p) => p.map((v) => Math.round(v * 100) / 100 + 0))).toEqual([[6, -14], [6, 14]]);
  expect(parallel(parcel, 1, 19)).toBeNull();
  const wedge: Pt[] = [[0, 0], [10, 0], [0, 10]];
  const [p, q] = parallel(wedge, 0, 4)!;
  expect(Math.abs(p[0] - q[0])).toBeCloseTo(6, 6);
});

it('fixed distances, one for each limit: the card and the plan agree', () => {
  const f = fieldOf(parcel, new Map([[1, 4], [3, 2]]));
  const at = (x: number) => f.data[(Math.floor(((0 - f.y0) / f.h) * f.n) * f.n + Math.floor(((x - f.x0) / f.w) * f.n)) * 2];
  expect([at(4.5) > 0, at(5.5) < 0, at(-6.5) > 0, at(-7.5) < 0]).toEqual([true, true, true, true]);
  const [left] = leftBy(parcel, [{ side: 1, need: () => 4, who: 'a' }, { side: 3, need: () => 2, who: 'b' }, { side: 0, need: null, who: 'c' }]);
  expect([Math.min(...left.map((p) => p[0])), Math.max(...left.map((p) => p[0])), Math.min(...left.map((p) => p[1]))].map((v) => Math.round(v * 100) / 100)).toEqual([-7, 5, -14]);
});
