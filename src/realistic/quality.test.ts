import { describe, expect, it } from 'vitest';
import { LEVELS, errorFor, readQuality, scaleFor } from './quality';

const store = (v: string | null) => ({ getItem: () => v }) as unknown as Storage;

describe('quality of the Google view', () => {
  it('starts at Fine and ignores an unknown value', () => {
    expect(readQuality(store(null))).toBe('fine');
    expect(readQuality(store('toString'))).toBe('fine');
    expect(readQuality(store('light'))).toBe('light');
  });
  it('is coarser for the whole city', () => {
    expect(errorFor('normal', 100)).toBe(8);
    expect(errorFor('normal', 0)).toBe(16);
  });
  it('gets finer at each level', () => {
    const errors = Object.values(LEVELS).map((l) => l.error);
    expect(errors).toEqual([...errors].sort((a, b) => b - a));
  });
  it('caps the pixels drawn, and never draws more than the screen has', () => {
    expect(3 * scaleFor('fine', 3)).toBeCloseTo(2);
    expect(scaleFor('fine', 1)).toBe(1);
    expect(1.5 * scaleFor('light', 1.5)).toBeCloseTo(1);
  });
});
