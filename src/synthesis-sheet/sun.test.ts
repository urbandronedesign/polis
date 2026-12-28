import { clock, sunOn, sunSentences } from './sun';

describe('sun in words', () => {
  it('gives direction, clock time, height and length of the day in Paris', () => {
    const w = sunOn('2026-12-21', 2.379, 48.858);
    expect(Math.abs(w.azimuthDeg - 180)).toBeLessThan(0.5);
    // Solar noon: 12:49; day of 8 h 15 (IMCCE).
    expect(Math.abs(w.noon - (12 * 60 + 49))).toBeLessThanOrEqual(1);
    expect(Math.abs(w.lengthMin - 495)).toBeLessThanOrEqual(2);
    expect(Math.round(w.altitudeDeg)).toBe(18);
    const s = sunOn('2026-06-21', 2.379, 48.858);
    expect(Math.abs(s.noon - (13 * 60 + 52))).toBeLessThanOrEqual(1);
    expect(Math.abs(s.lengthMin - 970)).toBeLessThanOrEqual(3);
  });
  it('is later in Nantes, and never writes 8,3 h', () => {
    expect(sunOn('2026-12-21', -1.557, 47.22).noon).toBeGreaterThan(sunOn('2026-12-21', 2.379, 48.858).noon + 14);
    const all = Object.values(sunSentences(-1.557, 47.22, 2026)).join(' ');
    expect(all).toMatch(/plein sud, vers 13 h 0\d/);
    expect(all).toMatch(/dure 8 h \d\d/);
    expect(all).not.toMatch(/\d,\d h/);
    expect(clock(485)).toBe('8 h 05');
  });
});
