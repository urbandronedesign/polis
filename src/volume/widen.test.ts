import { describe, expect, it } from 'vitest';
import { signedArea, type Pt } from './frame';
import { widen } from './shape';

const square = (x: number): Pt[] => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];

describe('widen', () => {
  it('pushes every side out, and keeps the outline at zero', () => {
    expect(signedArea(widen([square(0)], 1)[0])).toBeCloseTo(144, 1);
    expect(signedArea(widen([square(0)], 0)[0])).toBeCloseTo(100, 1);
  });
  it('joins parts that touch once widened, keeps others apart', () => {
    expect(widen([square(0), square(11)], 1)).toHaveLength(1);
    expect(widen([square(0), square(20)], 1)).toHaveLength(2);
  });
});
