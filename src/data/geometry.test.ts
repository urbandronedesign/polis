import { describe, it, expect } from 'vitest';
import { polygonAreaM2, centroid, bbox, containsPoint, coveredShare, distanceToM } from './geometry';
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

describe('overlap helpers', () => {
  const rect = (x0: number, x1: number): Geometry => ({
    type: 'Polygon',
    coordinates: [[[x0, 0], [x1, 0], [x1, 0.001], [x0, 0.001], [x0, 0]]],
  });
  const ring: Geometry = {
    type: 'Polygon',
    coordinates: [rect(0, 0.001).coordinates as never, rect(0.0004, 0.0006).coordinates as never].flat(1) as never,
  };

  it('measures the share covered, counting overlapping covers once', () => {
    expect(coveredShare(square, [rect(0, 0.00025)])).toBeCloseTo(0.25, 6);
    expect(coveredShare(square, [rect(0, 0.0005), rect(0.00025, 0.00075)])).toBeCloseTo(0.75, 6);
    expect(coveredShare(square, [rect(0.001, 0.002)])).toBe(0);
    expect(coveredShare(square, [ring])).toBeCloseTo(0.8, 6);
  });

  it('knows inside from outside, holes included', () => {
    expect(containsPoint(ring, 0.0002, 0.0005)).toBe(true);
    expect(containsPoint(ring, 0.0005, 0.0005)).toBe(false);
    expect(containsPoint(ring, 0.002, 0.0005)).toBe(false);
  });

  it('measures the distance to the outline', () => {
    expect(distanceToM(square, 0.0005, 0.0005)).toBe(0);
    expect(distanceToM(square, 0.0011, 0.0005)).toBeCloseTo(11.13, 1);
  });
});
