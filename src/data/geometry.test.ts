import { describe, it, expect } from 'vitest';
import { polygonAreaM2, centroid, bbox } from './geometry';
import type { Geometry } from './apicarto';

// A ~small square near the equator: 0.001° ≈ 111.32 m at the equator.
// Area ≈ (111.32 m)² ≈ 12 392 m². We assert within 1%.
const square: Geometry = {
  type: 'Polygon',
  coordinates: [
    [
      [0, 0],
      [0.001, 0],
      [0.001, 0.001],
      [0, 0.001],
      [0, 0],
    ],
  ],
};

describe('geometry', () => {
  it('computes polygon area within 1%', () => {
    const a = polygonAreaM2(square);
    expect(a).toBeGreaterThan(12_392 * 0.99);
    expect(a).toBeLessThan(12_392 * 1.01);
  });

  it('subtracts holes', () => {
    const withHole: Geometry = {
      type: 'Polygon',
      coordinates: [
        (square.coordinates as number[][][])[0],
        [
          [0.0002, 0.0002],
          [0.0008, 0.0002],
          [0.0008, 0.0008],
          [0.0002, 0.0008],
          [0.0002, 0.0002],
        ],
      ],
    };
    expect(polygonAreaM2(withHole)).toBeLessThan(polygonAreaM2(square));
  });

  it('finds a centroid inside the square', () => {
    const [x, y] = centroid(square);
    expect(x).toBeCloseTo(0.0005, 4);
    expect(y).toBeCloseTo(0.0005, 4);
  });

  it('computes a bbox', () => {
    expect(bbox(square)).toEqual([0, 0, 0.001, 0.001]);
  });
});
