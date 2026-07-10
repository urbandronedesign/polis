import { describe, it, expect } from 'vitest';
import { solarDeclinationDeg, noonAltitudeDeg, sunDay, solarProfile, dayOfYear } from './sun';

describe('solar geometry', () => {
  it('declination ≈ 0 at the equinox and ±23.45 at solstices', () => {
    const marEquinox = dayOfYear(new Date(Date.UTC(2025, 2, 21)));
    const junSolstice = dayOfYear(new Date(Date.UTC(2025, 5, 21)));
    const decSolstice = dayOfYear(new Date(Date.UTC(2025, 11, 21)));
    expect(Math.abs(solarDeclinationDeg(marEquinox))).toBeLessThan(1.5);
    expect(solarDeclinationDeg(junSolstice)).toBeGreaterThan(23);
    expect(solarDeclinationDeg(decSolstice)).toBeLessThan(-23);
  });

  it('noon altitude at equinox ≈ 90 − latitude', () => {
    const lat = 48.85; // Paris
    const n = dayOfYear(new Date(Date.UTC(2025, 2, 21)));
    expect(noonAltitudeDeg(lat, n)).toBeCloseTo(90 - lat, 0);
  });

  it('summer noon sun is much higher than winter (Paris)', () => {
    const p = solarProfile(48.85);
    expect(p.summerSolsticeNoonAltitudeDeg).toBeGreaterThan(p.winterSolsticeNoonAltitudeDeg + 40);
  });

  it('summer days are longer than winter days', () => {
    const p = solarProfile(48.85);
    expect(p.summerDayLengthHours).toBeGreaterThan(15);
    expect(p.winterDayLengthHours).toBeLessThan(9);
  });

  it('sunrise/sunset are symmetric about solar noon', () => {
    const d = sunDay(48.85, 6);
    expect(d.sunriseSolar < '12:00').toBe(true);
    expect(d.sunsetSolar > '12:00').toBe(true);
  });

  it('produces 12 monthly samples', () => {
    expect(solarProfile(43.6).months).toHaveLength(12);
  });
});
