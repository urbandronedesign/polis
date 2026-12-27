import { describe, expect, it } from 'vitest';
import { pack, shownBy, wrong, type Crop } from './crops';

const crop = (o: Partial<Crop>): Crop => ({ id: 1, name: 'a', mode: 'keep', ring: [[0, 0], [10, 0], [10, 10], [0, 10]], low: null, high: null, on: true, ...o });

describe('crops of a scan', () => {
  it('shows everything without a crop, or when the crop is off', () => {
    expect(shownBy([], [500, 0], 0)).toBe(Infinity);
    expect(shownBy([crop({ on: false })], [500, 0], 0)).toBe(Infinity);
  });
  it('keeps the inside, or takes it away, and says how far the edge is', () => {
    expect(shownBy([crop({})], [2, 5], 0)).toBeCloseTo(2);
    expect(shownBy([crop({})], [-3, 5], 0)).toBeCloseTo(-3);
    expect(shownBy([crop({ mode: 'remove' })], [2, 5], 0)).toBeCloseTo(-2);
  });
  it('adds up kept zones, then takes away the others', () => {
    const two = [crop({}), crop({ id: 2, ring: [[20, 0], [30, 0], [30, 10], [20, 10]] }), crop({ id: 3, mode: 'remove', ring: [[4, 4], [6, 4], [6, 6], [4, 6]] })];
    expect(shownBy(two, [25, 5], 0)).toBeGreaterThan(0);
    expect(shownBy(two, [15, 5], 0)).toBeLessThan(0);
    expect(shownBy(two, [5, 5], 0)).toBeLessThan(0);
  });
  it('respects bottom and top', () => {
    const c = [crop({ low: 30, high: 40 })];
    expect(shownBy(c, [5, 5], 39)).toBeCloseTo(1);
    expect(shownBy(c, [5, 5], 42)).toBeCloseTo(-2);
  });
  it('follows a hollow outline', () => {
    const L = crop({ ring: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]] });
    expect(shownBy([L], [8, 8], 0)).toBeLessThan(0);
    expect(shownBy([L], [2, 8], 0)).toBeCloseTo(2);
  });
  it('packs heights from the altitude drawn at 0', () => {
    const p = pack([crop({ low: 30 }), crop({ id: 2, on: false })], 28);
    expect(p.rows).toBe(1);
    expect(p.width).toBe(6);
    expect([...p.data.slice(0, 3)]).toEqual([4, 1, 2]);
    expect([...p.data.slice(8, 12)]).toEqual([0, 0, 10, 0]);
  });
  it('refuses outlines that cross or are too small', () => {
    expect(wrong([[0, 0], [10, 10], [10, 0], [0, 10]])).toMatch(/croise/);
    expect(wrong([[0, 0], [0.1, 0], [0, 0.1]])).toMatch(/petite/);
    expect(wrong([[0, 0], [10, 0], [5, 8]])).toBeNull();
  });
});
