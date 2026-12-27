import { describe, expect, it } from 'vitest';
import type { Pt } from '../volume/frame';
import { sunPosition } from '../volume/sunpos';
import { classIn, scaleOf, valueIn } from './classes';
import { felt, radiant, stressIn, stressOf, utci, windDecides } from './comfort';
import { clocksChange, daySun, offsetOf, solarHour } from './days';
import { Engine, type Job, type Result, type Surroundings } from './engine';
import { faceReceivers, facesOf, surfaceOf } from './receivers';
import { prismTriangles, type SimSolid } from './shapes';
import { clearSky, split } from './sky';
import { blank, dayFor, hoursOf, meanSky, pack, realDays, store, unpack, type Weather } from './weather';
import { hourlyReader } from './weather-load';
import { hourOf } from './hour';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const block = (r: Pt[], h: number, holes: Pt[][] = []): SimSolid => ({ read: true, tri: prismTriangles([r, ...holes], -1, h) });
const PARIS = { lon: 2.35, lat: 48.85 };
const base = (more: Partial<Surroundings>) => ({ parcel: box(-5, -5, 5, 5), ...PARIS, solids: [], existing: [], stands: false, ground: null, flatZ: 0, trees: [], horizon: null, ...more }) as Surroundings;
const job = (more: Partial<Job>): Job => ({ id: 1, map: 'jour', day: '2026-03-20', period: 'annee', sky: null, hour: null, ground: 'pave', live: false, ...more });
const breathe = async () => {};
async function run(s: Partial<Surroundings>, j: Partial<Job>, project: SimSolid[] = []): Promise<{ r: Result; e: Engine }> {
  const e = new Engine();
  e.setSurroundings(base(s));
  e.setProject({ solids: project, trees: [], treesBefore: [] });
  return { r: await e.run(job(j), false, breathe), e };
}
const near = (r: Result, group: string, p: number[]): number => {
  const l = r.layers.find((x) => x.group === group)!;
  let [best, at] = [Infinity, -1];
  for (let i = 0; i < l.values.length; i++) {
    const d = Math.hypot(l.receivers.pos[3 * i] - p[0], l.receivers.pos[3 * i + 1] - p[1], l.receivers.pos[3 * i + 2] - p[2]);
    if (d < best) [best, at] = [d, i];
  }
  return l.values[at];
};

describe('sky view, against exact formulas', () => {
  it('is 100 % on open ground, 50 % on an open façade', async () => {
    const { r } = await run({}, { map: 'ciel' }, [block(box(-2, -2, 2, 2), 6)]);
    expect(near(r, 'sol', [20, 20, 0])).toBeGreaterThan(98);
    expect(near(r, 'projet', [0, -2, 3])).toBeCloseTo(50, 0);
    expect(near(r, 'projet', [0, 0, 6])).toBeCloseTo(100, 0);
  });
  it('is cos(atan(2H/W)) in the middle of an endless street', async () => {
    for (const [h, w] of [[6, 12], [12, 12], [20, 10]]) {
      const { r } = await run({ solids: [block(box(w / 2, -900, w / 2 + 10, 900), h), block(box(-w / 2 - 10, -900, -w / 2, 900), h)] }, { map: 'ciel' });
      expect(Math.abs(near(r, 'sol', [0, 0, 0]) - 100 * Math.cos(Math.atan((2 * h) / w)))).toBeLessThan(2);
    }
  });
  it('is right in the middle of a square courtyard', async () => {
    const [a, h] = [6, 12]; // half side, height
    // View factor from a point to a parallel rectangle seen from under one corner, four times.
    const k = Math.hypot(a, h);
    const exact = 4 * (1 / (2 * Math.PI)) * 2 * (a / k) * Math.atan(a / k);
    const { r } = await run({ solids: [block(box(-20, -20, 20, 20), h, [box(-a, -a, a, a).reverse()])] }, { map: 'ciel' });
    expect(Math.abs(near(r, 'sol', [0, 0, 0]) - 100 * exact)).toBeLessThan(2);
  });
});

describe('sun hours, solved by hand', () => {
  it('counts the sun over a long wall to the south', async () => {
    // Lit when the sun is on the north side, or stands higher than the wall seen in its direction.
    const [h, d] = [15, 10];
    const { r } = await run({ solids: [block(box(-900, -d - 5, 900, -d), h)] }, { day: '2026-06-21' });
    let lit = 0;
    for (let m = 5; m < 1440; m += 10) {
      const s = sunPosition(new Date(Date.UTC(2026, 5, 20, 22, m)), PARIS.lon, PARIS.lat);
      if (s.altitudeDeg <= 5) continue;
      const south = -Math.cos((s.azimuthDeg * Math.PI) / 180);
      if (south <= 0 || Math.tan((s.altitudeDeg * Math.PI) / 180) / south > (h - 0.1) / d) lit += 10;
    }
    expect(Math.abs(near(r, 'sol', [0, 0, 0]) - lit / 60)).toBeLessThan(0.34);
    expect(lit).toBeGreaterThan(300);
  });
  it('gives the north façade nothing at the winter solstice, the south one the whole day', async () => {
    const { r } = await run({}, { day: '2026-12-21' }, [block(box(-5, -5, 5, 5), 9)]);
    expect(near(r, 'projet', [0, 5, 4])).toBe(0);
    const day = daySun('2026-12-21', PARIS.lon, PARIS.lat).steps.filter((s) => s.alt > 5).length / 6;
    expect(near(r, 'projet', [0, -5, 4])).toBeCloseTo(day, 5);
  });
  it('separates what the project takes from the site', async () => {
    const { r } = await run({ parcel: box(-10, -10, 10, 10) }, { day: '2026-12-21' }, [block(box(-9, -9, 9, 0), 12)]);
    const l = r.layers.find((x) => x.group === 'sol')!;
    const i = l.values.findIndex((_, k) => Math.hypot(l.receivers.pos[3 * k], l.receivers.pos[3 * k + 1] - 6) < 1);
    expect(l.before![i]).toBeGreaterThan(5);
    expect(l.values[i]).toBeLessThan(2);
    // Under the building there is no ground left.
    const u = l.values.findIndex((_, k) => Math.hypot(l.receivers.pos[3 * k], l.receivers.pos[3 * k + 1] + 5) < 1);
    expect(l.values[u]).toBeNaN();
  });
  it('lets the sun pass under a raised volume, and not through a triangle roof', async () => {
    const raised: SimSolid = { read: true, tri: prismTriangles([box(-3, -3, 3, 3)], 10, 13, true) };
    const { r } = await run({}, { day: '2026-12-21' }, [raised]);
    expect(near(r, 'sol', [0, 0, 0])).toBeGreaterThan(5);
    // A gable: ridge along x, 4 m above eaves at 6 m.
    const [a, b, c, d, e, f] = [[-8, -4, 6], [8, -4, 6], [8, 4, 6], [-8, 4, 6], [-8, 0, 10], [8, 0, 10]];
    const t = (...p: number[][]) => p.flat();
    const g = (p: number[]) => [p[0], p[1], -1];
    const gable = Float32Array.from([...t(a, b, f), ...t(a, f, e), ...t(c, d, e), ...t(c, e, f), ...t(b, c, f), ...t(d, a, e),
      ...[[a, b], [b, c], [c, d], [d, a]].flatMap(([p, q]) => [...t(g(p), g(q), q), ...t(g(p), q, p)])]);
    expect(facesOf(gable)).toHaveLength(6);
    const { r: s } = await run({}, { day: '2026-12-21' }, [{ read: true, tri: gable }]);
    expect(near(s, 'projet', [0, 2, 8])).toBe(0); // north slope at 45°, sun at 18° at most
    expect(near(s, 'projet', [0, -2, 8])).toBeGreaterThan(5);
  });
});

describe('terrain and trees', () => {
  it('stops the sun behind far relief and behind a near bank', async () => {
    const open = near((await run({}, { day: '2026-12-21' })).r, 'sol', [0, 0, 0]);
    const far = near((await run({ horizon: new Float32Array(72).fill(25) }, { day: '2026-12-21' })).r, 'sol', [0, 0, 0]);
    expect(open).toBeGreaterThan(6);
    expect(far).toBe(0);
    const n = 161;
    const z = Float32Array.from({ length: n * n }, (_, i) => (200 - Math.floor(i / n) * 2.5 < -20 ? 25 : 0)); // high ground south of y = -20
    const bank = near((await run({ ground: { z, n, half: 200, source: 'essai' } }, { day: '2026-12-21' })).r, 'sol', [0, 0, 0]);
    expect(bank).toBeLessThan(1);
  });
  it('gives half shade under a bare crown, almost full shade under leaves', async () => {
    const trees = [{ at: [0, 0] as Pt, z: 0, height: 20, radius: 60, evergreen: false }];
    const winter = near((await run({ trees }, { day: '2026-12-21' })).r, 'sol', [0, 0, 0]);
    const summer = near((await run({ trees }, { day: '2026-06-21' })).r, 'sol', [0, 0, 0]);
    expect(winter).toBeGreaterThan(3);
    expect(winter).toBeLessThan(4.5); // the lowest sun passes under the crown
    expect(summer).toBeLessThan(1.5);
    const pine = near((await run({ trees: [{ ...trees[0], evergreen: true }] }, { day: '2026-12-21' })).r, 'sol', [0, 0, 0]);
    // A ray leaving the ground at less than 10.0° (tangent to the crown, by hand) passes under it: only that sun is left whole.
    const low = daySun('2026-12-21', PARIS.lon, PARIS.lat).steps.filter((s) => s.alt > 5).map((s) => (s.alt < 10 ? 1 / 6 : 0.03 / 6)).reduce((x, y) => x + y);
    expect(Math.abs(pine - low)).toBeLessThan(0.18); // one 10-minute step
  });
});

describe('trees of the parcel', () => {
  it('shade the site before the project too, and what falls under it is not counted as sun taken away', async () => {
    const e = new Engine();
    e.setSurroundings(base({}));
    const tree = { at: [0, 0] as Pt, z: 0, height: 20, radius: 60, evergreen: false };
    e.setProject({ solids: [], trees: [tree], treesBefore: [tree] });
    const kept = (await e.run(job({ day: '2026-06-21' }), false, breathe)).layers[0];
    expect([...kept.values]).toEqual([...kept.before!]);
    e.setProject({ solids: [], trees: [], treesBefore: [tree] });
    const cut = (await e.run(job({ day: '2026-06-21' }), false, breathe)).layers[0];
    expect(cut.values[0]).toBeGreaterThan(cut.before![0] + 5);
    // Sun gained is a class of its own, never "no change".
    const s = scaleOf('jour', 'ecart', 'annee', '2026-06-21');
    expect(s.labels[classIn(s, valueIn(cut, 'ecart', 0))]).toMatch(/^gain/);
    expect(s.labels[classIn(s, 0)]).toMatch(/^sans changement/);
    expect(s.labels[classIn(s, 0.4)]).toMatch(/^perte/);
    const q = e.point({ p: [0, 0, 0.1], n: [0, 0, 1], day: '2026-06-21', ground: 'herbe', hours: null });
    expect(q.steps.every((x) => x.sun >= x.bare)).toBe(true);
  });
});

describe('present state', () => {
  it('has the parcel’s buildings standing, with the project beside them only when they are shown', async () => {
    const old = block(box(-20, -14, 20, -10), 12);
    const at = async (stands: boolean, project: SimSolid[] = []) => {
      const { r, e } = await run({ parcel: box(-20, -20, 20, 20), existing: [old], stands }, { day: '2026-12-21' }, project);
      const l = r.layers.find((x) => x.group === 'sol')!;
      const i = l.values.findIndex((_, k) => Math.hypot(l.receivers.pos[3 * k], l.receivers.pos[3 * k + 1] + 5) < 1);
      return { r, with: l.values[i], empty: l.before![i], now: l.current![i], p: e.point({ p: [0, -5, 0.1], n: [0, 0, 1], day: '2026-12-21', ground: 'pave', hours: null }) };
    };
    const away = await at(false);
    expect(away.empty).toBeGreaterThan(6);
    expect(away.with).toBe(away.empty);
    expect(away.now).toBeLessThan(1);
    const sum = (k: 'sun' | 'bare' | 'current') => away.p.steps.filter((s) => s.alt > 5).reduce((s, x) => s + x[k] / 6, 0);
    expect(sum('bare')).toBeGreaterThan(6);
    expect(sum('current')).toBeLessThan(1);
    expect(away.r.layers.some((l) => l.group === 'existant')).toBe(false);
    const shown = await at(true);
    expect(shown.with).toBe(shown.now);
    expect(shown.empty).toBe(away.empty);
    const walls = shown.r.layers.find((l) => l.group === 'existant')!;
    expect(walls.before).toBeNull();
    expect(near(shown.r, 'existant', [0, -14, 6])).toBeGreaterThan(6);
  });
});

describe('weather of an hour', () => {
  it('takes the recorded hour, and gives nothing when a value is missing', () => {
    const n = 24 * 366;
    const w: Weather = { kind: 'mesure', source: '', url: '', station: null, sunStation: null, from: 2020, to: 2020, t0: Date.UTC(2020, 0, 1), n, data: blank(n) };
    for (let i = 0; i < n; i++) for (const [k, v] of [['ta', 20], ['rh', 50], ['wind', 3], ['ghi', 400]] as const) w.data[k][i] = store(v, k);
    const h = hourOf(w, '2020-06-21', '2020-06-21', 14 * 60, PARIS.lon, PARIS.lat)!;
    expect([h.ta, h.rh, h.wind]).toEqual([20, 50, 3]);
    expect(h.dni * Math.sin((sunPosition(new Date(h.t), PARIS.lon, PARIS.lat).altitudeDeg * Math.PI) / 180) + h.dhi).toBeCloseTo(400, -1);
    w.data.wind[24 * 172 + 12] = store(null, 'wind');
    expect(hourOf(w, '2020-06-21', '2020-06-21', 14 * 60, PARIS.lon, PARIS.lat)).toBeNull();
  });
});

describe('cells', () => {
  it('cover every wall and roof once', () => {
    const t = prismTriangles([box(0, 0, 10, 8), box(3, 3, 6, 6).reverse()], 0, 9);
    expect(surfaceOf([t])).toBeCloseTo(36 * 9 + 12 * 9 + 80 - 9, 3);
    const r = faceReceivers([t], 1);
    expect(r.pos.length / 3).toBe(36 * 9 + 12 * 9 + 71);
    expect(Math.max(...r.mesh.uv)).toBeLessThanOrEqual(1);
    // The courtyard's walls look into the courtyard.
    const i = [...Array(r.pos.length / 3).keys()].find((k) => Math.abs(r.pos[3 * k] - 3.05) < 1e-3)!;
    expect(r.nrm[3 * i]).toBeCloseTo(1);
  });
});

describe('time', () => {
  it('follows legal time and its two changes', () => {
    expect([offsetOf('2026-01-15'), offsetOf('2026-07-15')]).toEqual([1, 2]);
    expect([clocksChange('2026-03-29'), clocksChange('2026-10-25'), clocksChange('2026-10-26')]).toEqual([true, true, false]);
  });
  it('rises and sets when the almanac says (Paris, 21 June 2026: 05:47 and 21:58)', () => {
    const d = daySun('2026-06-21', 2.3522, 48.8566);
    expect(Math.abs(d.rise! - (5 * 60 + 47))).toBeLessThanOrEqual(1);
    expect(Math.abs(d.set! - (21 * 60 + 58))).toBeLessThanOrEqual(1);
    expect(solarHour(Date.UTC(2026, 5, 21, 11, 52), 2.35, 48.85)).toBeCloseTo(12, 1);
  });
});

describe('comfort', () => {
  it('gives the published UTCI values', () => {
    // Bröde 2021, https://doi.org/10.5281/zenodo.5503968, and ladybug-comfort's own tests.
    expect(utci(20, 20, 3, 50)).toBeCloseTo(16.24, 2);
    expect(utci(30, 30, 0.5, 90)).toBeCloseTo(35.51, 2);
    expect(utci(20, 100, 3, 50)).toBeNull();
    expect(stressOf(33)).toBe('chaleur forte');
    expect(stressOf(-1)).toBe('froid modéré');
  });
  it('agrees with SOLWEIG’s code for the mean radiant temperature', () => {
    // Agreement with a code, not exactness: SOLWEIG itself is about 4.8 K from measurements (Lindberg et al. 2008).
    // Reference: UMEP's Solweig1D_2019a with TWO changes, both as in its 2D version (diffuse light multiplied by the ground's albedo;
    // ground warmed only in the sun, "Ta + Tg * shadow" for "gvf + Ta + Tg"), and the surface temperatures of UMEP since 2021.
    // 360 cases: RMSE 1.1 K, max 2.4 K. The code as published is 7.4 K away. All rows are in design/pages/time-simulations.md.
    const h = { ta: 28, rh: 40, wind: 1, dni: 814.4191, dhi: 220.2398, altitude: 64.6, noon: 64.6, sunrise: 4.01608, solar: 12, day: 172 };
    for (const [sun, svf, side, tmrt] of [[1, 1, 0.5, 63.26], [0, 1, 0.5, 34.42], [1, 0.4, 0.06201, 64.89], [0, 0.4, 0.06201, 35.86], [1, 0.15, 0.01293, 65.5], [0, 0.15, 0.01293, 36.57]]) {
      expect(Math.abs(radiant(h, sun, svf, side, 'pave') - tmrt)).toBeLessThan(1.1);
    }
  });
  it('gives two winds, a class only when both agree, and no map when wind weighs more than the sun', () => {
    const at = { altitude: 40, noon: 60, sunrise: 4, solar: 15, day: 190 };
    const hot = { ...at, ta: 30, rh: 40, wind: 3, dni: 800, dhi: 120 };
    const [open, sheltered] = felt(hot, radiant(hot, 1, 1, 0.5, 'pave'))!;
    expect(sheltered).toBeGreaterThan(open);
    expect(felt(hot, 50)![1]).toBe(utci(30, 50, 0.9, 40));
    expect(felt({ ...hot, wind: 1 }, 50)![1]).toBe(utci(30, 50, 0.5, 40));
    expect([stressIn(33, 36), stressIn(31, 33)]).toEqual(['chaleur forte', null]);
    expect(windDecides(hot, 'pave')).toBe(false);
    expect(windDecides({ ta: 2, rh: 80, wind: 8, dni: 200, dhi: 80, altitude: 15, noon: 18, sunrise: 8, solar: 12, day: 15 }, 'pave')).toBe(true);
  });
});

/** Two made-up years, the same every day of a month. */
function madeUp(): Weather {
  const [t0, n] = [Date.UTC(2023, 0, 1), 24 * 731 + 1];
  const data = blank(n);
  for (let i = 0; i < n; i++) {
    const at = new Date(t0 + i * 3_600_000);
    const mid = new Date(at.getTime() - 1_800_000);
    const s = sunPosition(mid, PARIS.lon, PARIS.lat);
    const c = clearSky(s.altitudeDeg, 1);
    const warm = at.getUTCMonth() * 2 + at.getUTCDate() / 10;
    data.ta[i] = store(warm, 'ta'); data.rh[i] = 50; data.wind[i] = 20; data.dir[i] = 180; data.rain[i] = 0;
    data.ghi[i] = store(c.dni * Math.max(0, Math.sin((s.altitudeDeg * Math.PI) / 180)) + c.dhi, 'ghi');
  }
  return { kind: 'mesure', source: '', url: '', station: null, sunStation: null, from: 2023, to: 2024, t0, n, data };
}

describe('weather', () => {
  it('never gives back more light than was measured', () => {
    for (const [g, s] of [[600, 0.8], [90, 0.8], [20, 0.05], [5, 0.01]]) {
      const b = split(g, s, 172);
      expect(b.dni * s + b.dhi).toBeCloseTo(g, 6);
    }
  });
  it('keeps the yearly total of the measurements', async () => {
    const w = madeUp();
    const sky = meanSky(w, PARIS.lon, PARIS.lat)!;
    const { r } = await run({}, { map: 'rayonnement', sky });
    expect(near(r, 'sol', [0, 0, 0]) / sky.total).toBeCloseTo(1, 1);
  });
  it('finds real days, uses a recorded day as it was, and never fills a gap', () => {
    const w = madeUp();
    const real = realDays(w);
    expect(real.hottest!.day).toMatch(/-12-31$/);
    expect(real.coldest!.day).toMatch(/-01-0[12]$/); // the very first day has no hour before midnight
    expect(dayFor(w, real, '2023-05-02')).toEqual({ day: '2023-05-02', own: true });
    expect(dayFor(w, real, '2026-05-02')!.day).toMatch(/-05-/);
    w.data.ta[24 * 40 + 12] = -32768;
    expect(hoursOf(w, '2023-02-10').filter((h) => Number.isNaN(h.ta))).toHaveLength(1);
    expect(unpack(pack(w))!.data.ghi[4000]).toBe(w.data.ghi[4000]);
    expect(unpack(new Uint8Array(9))).toBeNull();
    // 20 October is on summer time, 29 October is not: the same UTC hour, so that weather and sun keep together.
    const [a, b] = [hoursOf(w, '2023-10-29', '2026-10-20'), hoursOf(w, '2023-10-30', '2026-10-20')];
    expect(new Date(b[14].t).toISOString()).toBe('2023-10-30T12:00:00.000Z');
    expect(new Date(a[14].t).toISOString()).toBe('2023-10-29T12:00:00.000Z');
    expect(new Date(hoursOf(w, '2023-03-10', '2026-03-30')[14].t).toISOString()).toBe('2023-03-10T12:00:00.000Z');
    w.data.ta[(Date.UTC(2023, 9, 30, 12) - w.t0) / 3_600_000] = 123;
    expect(hourOf(w, '2023-10-30', '2026-10-20', 14 * 60, PARIS.lon, PARIS.lat)!.ta).toBeCloseTo(12.3);
  });
  it('reads Météo-France lines, skipping doubtful values and far stations', () => {
    const r = hourlyReader({ ...PARIS, alt: 60, codeInsee: '75111' }, 2024, 2024);
    r.take('NUM_POSTE;NOM_USUEL;LAT;LON;ALTI;AAAAMMJJHH;RR1;QRR1;FF;QFF;DD;QDD;T;QT;U;QU;GLO;QGLO');
    for (let i = 0; i < 8784; i++) {
      const d = new Date(Date.UTC(2024, 0, 1, i)).toISOString().replace(/\D/g, '').slice(0, 10);
      r.take(`75114001;PARIS-MONTSOURIS;48.82;2.34;75;${d};0.2;1;3.4;1;310;1;${i === 5 ? '99' : '19.1'};${i === 5 ? 2 : 1};50;1;36;1`);
      if (i < 9) r.take(`13001001;LOIN;43.5;5.4;75;${d};0.2;1;3.4;1;310;1;30;1;50;1;36;1`);
    }
    const w = r.done();
    expect(w.station!.name).toBe('Paris-Montsouris');
    expect(w.data.ta[4]).toBe(191);
    expect(w.data.ta[5]).toBe(-32768);
    expect(w.data.ghi[4]).toBe(100); // 36 J/cm² in an hour
  });
});
