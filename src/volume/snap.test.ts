import { describe, expect, it } from 'vitest';
import type { Pt } from './frame';
import { faceOf, prism } from './mesh3d';
import { extent, numbersIn, rectangle, snapTo, squared } from './snap';

const sq: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
const yard: Pt[] = [[3, 3], [3, 6], [6, 6], [6, 3]];

describe('drawing aids', () => {
  it('prefers a corner, then an edge', () => {
    expect(snapTo([0.2, 0.1], [sq], 0.5)).toMatchObject({ kind: 'corner', p: [0, 0] });
    expect(snapTo([5, 0.3], [sq], 0.5)).toMatchObject({ kind: 'edge', p: [5, 0], dir: [1, 0] });
    expect(snapTo([5, 2], [sq], 0.5)).toMatchObject({ kind: 'free', p: [5, 2] });
  });
  it('draws a rectangle along any direction, either way round', () => {
    const dir: Pt = [0.6, 0.8];
    const r = rectangle([1, 1], dir, -4, 3);
    expect(extent([1, 1], r.find((p) => Math.abs(Math.hypot(p[0] - 1, p[1] - 1) - 5) < 1e-9)!, dir, false)).toEqual([-4, 3]);
  });
  it('squares a nearly right angle, and leaves a real slant alone', () => {
    expect(squared([0, 0], [5.02, 0.2], [1, 0])).toEqual([5, 0]);
    expect(squared([0, 0], [4, 3], [1, 0])).toEqual([4, 3]);
  });
  it('reads typed sizes', () => {
    expect(numbersIn('12,50 × 8')).toEqual([12.5, 8]);
    expect(numbersIn('-1,5')).toEqual([-1.5]);
  });
});

it('tells walls, courtyard walls, roof and underside apart', () => {
  const rings = [sq, yard];
  const g = prism(sq, 0, 3, [yard], true);
  const total = g.attributes.position.count / 3;
  const kinds = Array.from({ length: total }, (_, i) => faceOf(rings, i));
  expect(kinds[7]).toEqual({ ring: 0, wall: 3 });
  expect(kinds[8]).toEqual({ ring: 1, wall: 0 });
  const y = (i: number) => [0, 1, 2].map((k) => g.attributes.position.getY(i * 3 + k));
  kinds.forEach((k, i) => {
    if (k === 'roof') expect(y(i)).toEqual([3, 3, 3]);
    if (k === 'underside') expect(y(i)).toEqual([0, 0, 0]);
  });
  expect(kinds.filter((k) => k === 'roof')).toHaveLength(kinds.filter((k) => k === 'underside').length);
});
