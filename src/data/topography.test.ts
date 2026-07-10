import { describe, it, expect } from 'vitest';
import { computeSlope } from './topography';

describe('computeSlope', () => {
  it('is flat when all elevations are equal', () => {
    const r = computeSlope(100, 100, 100, 100, 10);
    expect(r.slopePct).toBe(0);
  });

  it('computes a pure east-facing slope', () => {
    // west high (110), east low (90) over 20 m span → 100% slope, faces East (90°)
    const r = computeSlope(100, 100, 90, 110, 10);
    expect(r.slopePct).toBeCloseTo(100, 1);
    expect(r.aspectDeg).toBe(90);
  });

  it('computes a south-facing slope', () => {
    // north high, south low → downhill faces South (180°)
    const r = computeSlope(110, 90, 100, 100, 10);
    expect(r.slopePct).toBeCloseTo(100, 1);
    expect(r.aspectDeg).toBe(180);
  });

  it('a 1 m rise over 10 m each side ≈ 10% slope', () => {
    const r = computeSlope(101, 99, 100, 100, 10);
    expect(r.slopePct).toBeCloseTo(10, 1);
  });
});
