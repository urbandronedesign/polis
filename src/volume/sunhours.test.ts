import { describe, it, expect } from 'vitest';
import type { Pt } from './frame';
import { cellCentre, classOf, daySun, hoursAt, insideRings, occluders, parcelSummary, aroundMeans, prepareSun, sunWith, STEP_MIN, type Occluder } from './sunhours';
import { parisTime } from './sunpos';

/** First block = the project, the others = neighbours, as in the workshop. */
const sunHours = async (p: Pt[], blocks: Occluder[], ...rest: [[number, number, number][], Parameters<typeof prepareSun>[3], number, (() => boolean)?]) => {
  const base = await prepareSun(p, blocks.slice(1), ...rest);
  return base && sunWith(base, blocks.slice(0, 1));
};
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const parcel = box(-10, -10, 20, 20);
const suns = (day: string) => daySun(parisTime(day, 0), 2.35, 48.85);

/** Independent check: walk along the ray in small steps and look for a roof above it. */
function slowHours(p: Pt, blocks: Occluder[], dirs: [number, number, number][]): number {
  let lit = 0;
  for (const [x, y, z] of dirs) {
    const f = Math.hypot(x, y);
    let dark = false;
    for (let t = 0; t < 250 && !dark; t += 0.05) {
      const q: Pt = [p[0] + (x / f) * t, p[1] + (y / f) * t];
      const h = (z / f) * t;
      dark = blocks.some((b) => h < b.top && h >= (b.bottom ?? -1) && insideRings(q, b.rings));
    }
    if (!dark) lit++;
  }
  return (lit * STEP_MIN) / 60;
}

describe('sun hours', () => {
  it('open ground gets the whole day above 5°, longer in summer', async () => {
    const g = (await sunHours(parcel, [], suns('2026-06-21'), null, 0))!;
    expect(new Set(g.hours)).toEqual(new Set([g.hours[0]]));
    expect(g.hours[0]).toBeCloseTo(g.max, 5);
    expect(g.max).toBeGreaterThan(14);
    expect(suns('2026-12-21').length * STEP_MIN / 60).toBeLessThan(7.5);
  });

  it('matches a slow, independent calculation, courtyard included', async () => {
    const blocks: Occluder[] = [
      { rings: [box(-4, -6, 9, 5)], top: 12 },
      { rings: [box(-28, -24, 60, 10)], top: 18 },
      { rings: [box(-30, 5, 16, 16), [...box(-26, 9, 8, 8)].reverse()], top: 9 },
    ];
    for (const day of ['2026-03-20', '2026-12-21']) {
      const dirs = suns(day);
      const g = (await sunHours(parcel, blocks, dirs, null, 0))!;
      for (let i = 11; i < g.hours.length; i += 840) {
        const p = cellCentre(g, i % g.cols, Math.floor(i / g.cols));
        if (blocks.some((b) => insideRings(p, b.rings))) expect(g.hours[i]).toBeNaN();
        // One time step of tolerance: the slow method steps 5 cm at a time.
        else expect(Math.abs(g.hours[i] - slowHours(p, blocks, dirs))).toBeLessThanOrEqual(STEP_MIN / 60 + 1e-6);
      }
    }
  });

  it('lets the sun pass under a raised volume, also with a courtyard', async () => {
    const raised: Occluder = { rings: [box(-7, -5, 14, 9), [...box(-3, -3, 6, 5)].reverse()], top: 14, bottom: 5 };
    const dirs = suns('2026-03-20');
    const g = (await sunHours(parcel, [raised], dirs, null, 0))!;
    let under = 0;
    for (let i = 0; i < g.hours.length; i++) {
      const p = cellCentre(g, i % g.cols, Math.floor(i / g.cols));
      if (i % (insideRings(p, raised.rings) ? 29 : 811)) continue;
      expect(Math.abs(g.hours[i] - slowHours(p, [raised], dirs))).toBeLessThanOrEqual(STEP_MIN / 60 + 1e-6);
      if (insideRings(p, raised.rings)) under++;
    }
    expect(under).toBeGreaterThan(0);
  });

  it('a building shades its north side, not its south side', async () => {
    const g = (await sunHours(parcel, [{ rings: [box(-8, -2, 16, 4)], top: 12 }], suns('2026-12-21'), null, 0))!;
    expect(hoursAt(g, [0, 4])!).toBeLessThan(1);
    expect(hoursAt(g, [0, -5])!).toBeCloseTo(g.max, 5);
    expect(hoursAt(g, [0, 0])).toBeNull();
    expect(hoursAt(g, [500, 0])).toBeNull();
  });

  it('counts heights from the ground of each point', async () => {
    const high = { z: new Float32Array(4).fill(30), n: 2, half: 200, source: '' };
    const g = (await sunHours(parcel, [{ rings: [box(-8, -2, 16, 4)], top: 30 }], suns('2026-12-21'), high, 0))!;
    expect(hoursAt(g, [0, 4])!).toBeCloseTo(g.max, 5);
  });

  it('classes cover the day and the parcel table adds up', async () => {
    const g = (await sunHours(parcel, [{ rings: [box(-8, -2, 16, 4)], top: 12 }], suns('2026-06-21'), null, 0))!;
    expect([0, 0.9, 1, 3.99, 4, 5.9, 6, 15].map(classOf)).toEqual([0, 0, 1, 3, 4, 4, 5, 5]);
    const s = parcelSummary(g, parcel)!;
    expect(s.shares.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(s.mean).toBeGreaterThan(0);
    expect(s.mean).toBeLessThan(g.max);
  });

  it('an edit gives the same map as starting from scratch, and only removes sun', async () => {
    const near: Occluder[] = [{ rings: [box(-28, -24, 60, 10)], top: 18 }];
    const base = (await prepareSun(parcel, near, suns('2026-03-20'), null, 0))!;
    const a: Occluder = { rings: [box(-4, -6, 9, 5)], top: 12 };
    sunWith(base, [{ rings: [box(-8, -8, 12, 12)], top: 30 }]); // an earlier edit must leave no trace
    const project = sunWith(base, [a]);
    expect(project.hours).toEqual((await sunHours(parcel, [a, ...near], suns('2026-03-20'), null, 0))!.hours);
    const m = aroundMeans(project, sunWith(base, []), parcel)!;
    expect(m.with).toBeLessThan(m.without);
  });

  it('stops when cancelled, and never guesses a missing height', async () => {
    const many = Array.from({ length: 300 }, (_, i): Occluder => ({ rings: [box(-30 + (i % 20) * 3, -30 + Math.floor(i / 20) * 4, 2, 2)], top: 20 }));
    expect(await sunHours(parcel, many, suns('2026-06-21'), null, 0, () => true)).toBeNull();
    const n = { ring: box(0, 0, 1, 1), holes: [], groundZ: 0, onParcel: false };
    expect(occluders([{ ...n, height: null }, { ...n, height: 5 }], false)).toHaveLength(1);
  });
});
