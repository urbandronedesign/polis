import { expect, it } from 'vitest';
import { thin } from './layer';
import { boxFrom, isBox, moveCorner } from './plan-crops';
import type { Pt } from '../volume/frame';

const near = (a: Pt[], b: Pt[]) => a.forEach((p, i) => p.forEach((v, k) => expect(v).toBeCloseTo(b[i][k], 6)));

it('pulling a corner of a rectangle keeps a rectangle, the opposite corner in place', () => {
  const dir: Pt = [Math.cos(0.4), Math.sin(0.4)];
  const box = boxFrom([0, 0], [10, 8], dir);
  expect(isBox(box)).toBe(true);
  for (let i = 0; i < 4; i++) {
    const next = moveCorner(box, i, [20 + i, 15]);
    expect(isBox(next)).toBe(true);
    near([next[i], next[(i + 2) % 4]], [[20 + i, 15], box[(i + 2) % 4]]);
  }
});
it('pulling a corner of a polygon moves that corner only', () => {
  const r: Pt[] = [[0, 0], [10, 0], [12, 9], [0, 8]];
  expect(moveCorner(r, 2, [15, 15])).toEqual([[0, 0], [10, 0], [15, 15], [0, 8]]);
});
it('a parcel with too many corners loses those that matter least', () => {
  const r: Pt[] = Array.from({ length: 80 }, (_, i) => [10 * Math.cos(i / 80 * 6.2832), 10 * Math.sin(i / 80 * 6.2832)]);
  const square: Pt[] = [[0, 0], [5, 0.001], [10, 0], [10, 10], [0, 10]];
  expect(thin(r)).toHaveLength(60);
  expect(thin(square, 4)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
});
