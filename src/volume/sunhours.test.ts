import { describe, it, expect } from 'vitest';
import { classOf, hoursAt, type SunGrid } from './sunhours';

describe('sun hours map', () => {
  it('classes cover the day', () => {
    expect([0, 0.9, 1, 3.99, 4, 5.9, 6, 15].map(classOf)).toEqual([0, 0, 1, 3, 4, 4, 5, 5]);
  });
  it('reads the cell under a point, north row first, and nothing outside or under a building', () => {
    const g: SunGrid = { x0: 0, y1: 2, cell: 1, cols: 2, rows: 2, hours: Float32Array.from([1, 2, 3, NaN]), max: 9 };
    expect([[0.5, 1.5], [1.5, 1.5], [0.5, 0.5], [1.5, 0.5], [5, 5]].map((p) => hoursAt(g, p as [number, number]))).toEqual([1, 2, 3, null, null]);
  });
});
