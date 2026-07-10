import { describe, it, expect } from 'vitest';
import { haversineM } from './transport';
import { meanIgnoringNull, sumIgnoringNull } from './environment';

describe('haversineM', () => {
  it('is ~0 for the same point', () => {
    expect(haversineM(2.35, 48.85, 2.35, 48.85)).toBeCloseTo(0, 5);
  });

  it('Paris → Lyon ≈ 392 km (±5 km)', () => {
    const d = haversineM(2.3522, 48.8566, 4.8357, 45.764) / 1000;
    expect(d).toBeGreaterThan(387);
    expect(d).toBeLessThan(397);
  });

  it('~111 m per 0.001° of latitude', () => {
    const d = haversineM(2.35, 48.85, 2.35, 48.851);
    expect(d).toBeGreaterThan(108);
    expect(d).toBeLessThan(113);
  });
});

describe('climate aggregation (ignoring nulls)', () => {
  it('means ignore null/NaN', () => {
    expect(meanIgnoringNull([10, null, 20, NaN])).toBe(15);
  });
  it('sums ignore null', () => {
    expect(sumIgnoringNull([1, 2, null, 3])).toBe(6);
  });
  it('returns null when nothing usable', () => {
    expect(meanIgnoringNull([null, NaN])).toBeNull();
    expect(sumIgnoringNull([])).toBeNull();
  });
});
