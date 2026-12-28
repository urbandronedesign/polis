import { describe, expect, it } from 'vitest';
import type { Pt } from './frame';
import { allowedCut, axes, bearing, nearBearing, pullEnd, setCutBy, slideCut, type Cut } from './section';

const cut: Cut = { a: [-30, 0], b: [30, 0] };
const square: Pt[][] = [[[-10, -10], [10, -10], [10, 10], [-10, 10]]];
const near = (p: Pt, q: Pt) => { expect(p[0]).toBeCloseTo(q[0], 6); expect(p[1]).toBeCloseTo(q[1], 6); };

describe('section line', () => {
  it('slides the way one looks, without turning', () => {
    const s = slideCut(cut, 4);
    near(s.a, [-30, 4]);
    near(s.b, [30, 4]);
    expect(axes(s).look).toEqual(axes(cut).look);
  });
  it('reads its bearing from north, clockwise', () => {
    expect(bearing(cut)).toBeCloseTo(90);
    expect(bearing({ a: [0, 0], b: [0, 9] })).toBeCloseTo(0);
    expect(bearing({ a: cut.b, b: cut.a })).toBeCloseTo(270);
  });
  it('keeps its middle when turned or resized', () => {
    const s = setCutBy({ a: [0, 0], b: [20, 0] }, { length: 40, to: 0 });
    near(s.a, [10, -20]);
    near(s.b, [10, 20]);
  });
  it('is caught by a side of the parcel, or square to one, only when near', () => {
    expect(nearBearing(91.5, square)?.to).toBeCloseTo(90);
    expect(nearBearing(359, square)?.to).toBeCloseTo(0);
    expect(nearBearing(181, square)?.to).toBeCloseTo(180); // never turned round
    expect(nearBearing(45, square)).toBeNull();
    expect(nearBearing(1, [[[0, 0], [1, 0], [1, 1]]])).toBeNull(); // stubs only
  });
  it('pulls one end, and leaves the other where it is', () => {
    const r = pullEnd(cut, 'b', [40, 1], square);
    near(r.cut.a, [-30, 0]);
    expect(r.cut.b[1]).toBeCloseTo(0);
    expect(r.how).toBe('parallèle');
    near(pullEnd(cut, 'b', [40, 1], square, true).cut.b, [40, 1]);
    const a = pullEnd(cut, 'a', [-20, -1], square);
    near(a.cut.b, [30, 0]);
    expect(a.cut.a[1]).toBeCloseTo(0);
  });
  it('refuses a line too short, too long or off the site', () => {
    expect(allowedCut(cut)).toBe(cut);
    expect(allowedCut({ a: [0, 0], b: [3, 0] })).toBeNull();
    expect(allowedCut({ a: [-900, 0], b: [900, 0] })).toBeNull();
    expect(allowedCut(slideCut(cut, 900))).toBeNull();
    expect(allowedCut({ a: [0, 0], b: [NaN, 0] })).toBeNull();
  });
});
