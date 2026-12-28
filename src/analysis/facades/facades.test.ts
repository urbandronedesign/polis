import { describe, expect, it } from 'vitest';
import { daySun } from '../../simulation/days';
import { Engine, type MeanSky, type Surroundings } from '../../simulation/engine';
import { prismTriangles } from '../../simulation/shapes';
import { clearSky } from '../../simulation/sky';
import { clearMean } from '../../simulation/weather';
import type { Pt } from '../../volume/frame';
import { cut, slices, type Cells } from './cells';
import { FaceEngine, type Job, type Layer, type Result } from './engine';
import type { Around, Solid, Who } from './world';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const solid = (r: Pt[], h: number, who: Who = 'voisin', holes: Pt[][] = []): Solid => ({ tri: prismTriangles([r, ...holes], -1, h), who, walls: true, roof: true, bands: slices(0, h) });
const PARIS = { lon: 2.35, lat: 48.85 };
const around = (more: Partial<Around>): Around => ({ parcel: box(-5, -5, 5, 5), ...PARIS, solids: [], existing: [], stands: false, ground: null, flatZ: 0, trees: [], ...more });
const job = (more: Partial<Job>): Job => ({ id: 1, subject: 'murs', measure: 'jour', day: '2026-03-20', period: 'annee', leaves: 'date', sky: null, ...more });
const breathe = async () => {};
async function run(a: Partial<Around>, j: Partial<Job>, project: Solid[] = [], coarse = false): Promise<Result> {
  const e = new FaceEngine();
  e.setAround(around(a));
  e.setProject({ solids: project, trees: [], treesBefore: [] });
  return e.run(job(j), coarse, breathe);
}
/** Only light spread evenly over the sky: a value is then the share of sky seen by the face. */
const EVEN: MeanSky = { beam: new Float32Array(288), even: new Float32Array(288).fill(1) };
const ALL = (24 * 365.25) / 1000;
/** Nearest reading on a face that looks this way. */
function near(l: Layer, p: number[], n: number[]): { now: number; before: number; at: number[] } {
  let [best, at] = [Infinity, -1];
  for (let i = 0; i < l.now.length; i++) {
    if (l.cells.nrm[3 * i] * n[0] + l.cells.nrm[3 * i + 1] * n[1] + l.cells.nrm[3 * i + 2] * n[2] < 0.99) continue;
    const d = Math.hypot(l.cells.pos[3 * i] - p[0], l.cells.pos[3 * i + 1] - p[1], l.cells.pos[3 * i + 2] - p[2]);
    if (d < best) [best, at] = [d, i];
  }
  return { now: l.now[at], before: l.before[at], at: [...l.cells.pos.subarray(3 * at, 3 * at + 3)] };
}
const of = (r: Result, who: Who) => r.layers.find((l) => l.who === who)!;
/** Hours above 5° when the sun is before the face and `free` says so. */
const hours = (day: string, n: Pt, free: (d: [number, number, number]) => boolean): number =>
  daySun(day, PARIS.lon, PARIS.lat).steps.filter((s) => s.alt > 5 && s.dir[0] * n[0] + s.dir[1] * n[1] > 0 && free(s.dir)).length / 6;

describe('walls cut in floors and bays', () => {
  const total = (c: Cells, of3 = false) => (of3 ? Array.from({ length: c.of.length }, (_, k) => {
    const t = c.tri.subarray(9 * k, 9 * k + 9);
    const [u, v] = [[t[3] - t[0], t[4] - t[1], t[5] - t[2]], [t[6] - t[0], t[7] - t[1], t[8] - t[2]]];
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }).reduce((a, b) => a + b, 0) : c.area.reduce((a, b) => a + b, 0));
  it('covers a face exactly, neither more nor less, and never a scrap under the ground', () => {
    const c = cut([solid(box(0, 0, 17, 9), 10)], { bay: 3, tile: 2, walls: true, roofs: false });
    expect(total(c)).toBeCloseTo(2 * (17 + 9) * 10, 2);
    expect(total(c, true)).toBeCloseTo(2 * (17 + 9) * 10, 1);
    expect(new Set(c.face).size).toBe(4);
    const r = cut([solid(box(0, 0, 17, 9), 10)], { bay: 3, tile: 2, walls: false, roofs: true });
    expect(total(r)).toBeCloseTo(17 * 9, 0); // scraps under 1 dm² are left out
  });
  it('makes two walls of two wings in one plane', () => {
    const u: Pt[] = [[0, 0], [5, 0], [5, 8], [15, 8], [15, 0], [20, 0], [20, 12], [0, 12]];
    const c = cut([solid(u, 9)], { bay: 3, tile: 2, walls: true, roofs: false });
    expect(c.faces.filter((f) => f.n[1] < -0.99).map((f) => Math.round(f.length)).sort()).toEqual([10, 5, 5]);
  });
  it('keeps the last scrap of height with the slice under it', () => {
    expect(slices(30, 46).map((b) => [b.z0, b.z1])).toEqual([[30, 33], [33, 36], [36, 39], [39, 42], [42, 46]]);
    expect(slices(0, 1)[0].z1).toBeGreaterThanOrEqual(1);
  });
});

describe('sun on walls, against exact cases', () => {
  it('open wall: half the sky, all the sun that is before it', async () => {
    const sky = await run({}, { measure: 'rayonnement', sky: EVEN }, [solid(box(-5, -5, 5, 5), 9, 'projet')]);
    for (const n of [[0, -1, 0], [1, 0, 0], [0, 1, 0]]) expect(near(of(sky, 'projet'), [5 * n[0], 5 * n[1], 4], n).now / ALL).toBeCloseTo(0.5, 2);
    for (const day of ['2026-12-21', '2026-03-20', '2026-06-21']) {
      const r = await run({}, { day }, [solid(box(-5, -5, 5, 5), 9, 'projet')]);
      for (const n of [[0, -1], [1, 0], [-1, 0], [0, 1]] as Pt[]) expect(near(of(r, 'projet'), [5 * n[0], 5 * n[1], 4], [...n, 0]).now).toBeCloseTo(hours(day, n, () => true), 5);
    }
  });
  it('endless street: (1 − sin g) / 2 of the sky, sun above the opposite roof', async () => {
    for (const [h, w] of [[12, 12], [18, 10]]) {
      const walls = [solid(box(-900, w / 2, 900, w / 2 + 10), h), solid(box(-900, -w / 2 - 10, 900, -w / 2), h)];
      const [sky, sun] = [await run({ solids: walls }, { measure: 'rayonnement', sky: EVEN }), await run({ solids: walls }, { day: '2026-03-20' })];
      for (const z of [1.5, 7.5]) {
        const a = near(of(sky, 'voisin'), [0, w / 2, z], [0, -1, 0]);
        const g = Math.atan2(h - a.at[2], w - 0.05);
        expect(Math.abs(a.now / ALL - (1 - Math.sin(g)) / 2)).toBeLessThan(0.02);
        const b = near(of(sun, 'voisin'), [0, w / 2, z], [0, -1, 0]);
        expect(Math.abs(b.now - hours('2026-03-20', [0, -1], (d) => d[2] / -d[1] > Math.tan(g)))).toBeLessThan(0.18);
      }
    }
  });
  it('closed courtyard: the exact view factor of its opening, and the sun over its edges', async () => {
    const [a, h] = [8, 12]; // half side, height
    const r = [solid(box(-30, -30, 30, 30), h, 'voisin', [box(-a, -a, a, a).reverse() as Pt[]])];
    const sky = await run({ solids: r }, { measure: 'rayonnement', sky: EVEN });
    const sun = await run({ solids: r }, { day: '2026-06-21' });
    for (const z of [4.5, 10.5]) {
      const s = near(of(sky, 'voisin'), [0, a, z], [0, -1, 0]);
      // From a point of a wall to the opening over it, half on each side: F = (atan(W/H) − H/√(H²+D²) atan(W/√(H²+D²))) / 2π.
      const [H, D] = [h - s.at[2], 2 * a - 0.05];
      const F = (W: number) => (Math.atan(W / H) - (H / Math.hypot(H, D)) * Math.atan(W / Math.hypot(H, D))) / (2 * Math.PI);
      expect(Math.abs(s.now / ALL - F(a - s.at[0]) - F(a + s.at[0]))).toBeLessThan(0.02);
      const b = near(of(sun, 'voisin'), [0, a, z], [0, -1, 0]);
      const exact = hours('2026-06-21', [0, -1], (d) => {
        const t = Math.min(D / -d[1], (d[0] > 0 ? a - b.at[0] : a + b.at[0]) / Math.abs(d[0]));
        return b.at[2] + t * d[2] > h;
      });
      expect(Math.abs(b.now - exact)).toBeLessThan(0.18);
    }
  });
});

describe('the same answer as the maps already in Polis', () => {
  const parcel = box(-8, -8, 8, 8);
  const list = [solid(box(-20, 14, 20, 26), 18), solid(box(14, -12, 30, 10), 11), solid(box(-40, -30, 25, -18), 15)];
  const mine = solid(box(-7, -7, 7, 7), 12, 'projet');
  const trees = [{ at: [0, -13] as Pt, z: 0, height: 11, radius: 3, evergreen: false }, { at: [11, 9] as Pt, z: 0, height: 9, radius: 2.5, evergreen: true }];
  const sky = clearMean((a, d) => clearSky(a, d), PARIS.lon, PARIS.lat);
  it('on the ground, the walls and the roofs, for a day, a season and a year of light', async () => {
    const old = new Engine();
    old.setSurroundings({ parcel, ...PARIS, solids: list.map((s) => ({ tri: s.tri, read: true })), existing: [], stands: false, ground: null, flatZ: 0, trees, horizon: null } as Surroundings);
    old.setProject({ solids: [{ tri: mine.tri, read: true }], trees: [], treesBefore: [] });
    const e = new FaceEngine();
    e.setAround(around({ parcel, solids: list, trees }));
    e.setProject({ solids: [mine], trees: [], treesBefore: [] });
    let read = 0;
    for (const j of [{ measure: 'jour', day: '2026-12-21' }, { measure: 'jour', day: '2026-06-21' }, { measure: 'saison', period: 'hiver' }, { measure: 'ciel' }, { measure: 'rayonnement', sky }] as Partial<Job>[]) {
      const was = await old.run({ id: 1, map: j.measure!, day: j.day ?? '2026-06-21', period: j.period ?? 'annee', sky: j.sky ?? null, hour: null, ground: 'pave', live: false }, true, breathe);
      for (const l of was.layers) {
        const [now, before] = await e.at(l.receivers, job(j), breathe);
        l.values.forEach((v, i) => {
          if (Number.isNaN(v)) return;
          read++;
          expect(Math.abs(now[i] - v)).toBeLessThan(1e-3 * Math.max(1, Math.abs(v)));
          if (l.before && !Number.isNaN(l.before[i])) expect(Math.abs(before[i] - l.before[i])).toBeLessThan(1e-3 * Math.max(1, l.before[i]));
        });
      }
    }
    expect(read).toBeGreaterThan(4000);
  });
});

describe('what the project does to the neighbours', () => {
  it('takes sun from the wall to the north, nothing from the one to the south, and reads no wall behind another', async () => {
    const north = solid(box(-10, 15, 10, 25), 12);
    const south = solid(box(-10, -25, 10, -15), 6);
    const touching = solid(box(10.2, 15, 20, 25), 12);
    const r = await run({ solids: [north, south, touching] }, { day: '2026-12-21' }, [solid(box(-8, -5, 8, 5), 15, 'projet')]);
    const v = of(r, 'voisin');
    const n = near(v, [0, 15, 1.5], [0, -1, 0]);
    expect(n.before - n.now).toBeGreaterThan(3);
    const s = near(v, [0, -25, 1.5], [0, -1, 0]);
    expect(s.now).toBe(s.before);
    // The 20 cm between two buildings that touch are not a façade.
    for (let i = 0; i < v.now.length; i++) expect(Math.abs(v.cells.pos[3 * i] - 10.1) < 0.12 && v.cells.pos[3 * i + 1] > 15.1 && v.cells.pos[3 * i + 1] < 24.9 && Math.abs(v.cells.nrm[3 * i]) > 0.9).toBe(false);
    // Today there is no project wall to read.
    expect(of(r, 'projet').before.every(Number.isNaN)).toBe(true);
  });
  it('gives no figure where the project covers a neighbour’s wall', async () => {
    const r = await run({ solids: [solid(box(5, -5, 15, 5), 12)] }, {}, [solid(box(-5, -5, 5, 5), 6, 'projet')]);
    const v = of(r, 'voisin');
    expect(near(v, [5, 0, 1.5], [-1, 0, 0]).now).toBeNaN();
    expect(near(v, [5, 0, 1.5], [-1, 0, 0]).before).toBeGreaterThan(0);
    expect(near(v, [5, 0, 10.5], [-1, 0, 0]).now).toBeGreaterThan(0);
  });
  it('counts the parcel’s own building today, and with the project only when it is kept', async () => {
    const a = { solids: [solid(box(-10, 15, 10, 25), 12)], existing: [solid(box(-8, 5, 8, 10), 12, 'parcelle')] };
    const at = async (stands: boolean) => near(of(await run({ ...a, stands }, { day: '2026-12-21' }), 'voisin'), [0, 15, 1.5], [0, -1, 0]);
    const [gone, kept] = [await at(false), await at(true)];
    expect(gone.now).toBeGreaterThan(gone.before + 3);
    expect(kept.now).toBe(kept.before);
  });
});

describe('trees', () => {
  it('bare, let half of the light through; in leaf, almost none; evergreens never change', async () => {
    const tree = (evergreen: boolean) => ({ at: [0, -9] as Pt, z: 0, height: 12, radius: 3, evergreen });
    const value = async (evergreen: boolean, leaves: Job['leaves']) => near(of(await run({ trees: [tree(evergreen)] }, { measure: 'ciel', leaves }, [solid(box(-5, -5, 5, 5), 9, 'projet')]), 'projet'), [0, -5, 7], [0, -1, 0]).now;
    const [on, off] = [await value(false, 'avec'), await value(false, 'sans')];
    expect(on).toBeLessThan(off - 5);
    expect(off).toBeLessThan(49);
    expect((50 - on) / (50 - off)).toBeCloseTo(0.97 / 0.5, 1);
    expect(await value(true, 'avec')).toBe(await value(true, 'sans'));
  });
});

describe('roofs', () => {
  it('best plane at Paris: to the south, 30 to 45°, and an open flat roof just under it', async () => {
    const sky = clearMean((a, d) => clearSky(a, d), PARIS.lon, PARIS.lat);
    const r = await run({}, { subject: 'toits', measure: 'rayonnement', sky }, [solid(box(-5, -5, 5, 5), 9, 'projet')]);
    expect(Math.abs(r.best!.azimuth - 180)).toBeLessThanOrEqual(10);
    expect(r.best!.tilt).toBeGreaterThanOrEqual(30);
    expect(r.best!.tilt).toBeLessThanOrEqual(45);
    const share = near(of(r, 'projet'), [0, 0, 9], [0, 0, 1]).now / r.best!.value;
    expect(share).toBeGreaterThan(0.75);
    expect(share).toBeLessThan(0.95);
  });
  it('a sloped roof facing south gets more than its other side', async () => {
    const tri = Float32Array.from([0, 0, 5, 10, 0, 5, 10, 4, 8, 0, 0, 5, 10, 4, 8, 0, 4, 8, 0, 4, 8, 10, 4, 8, 10, 8, 5, 0, 4, 8, 10, 8, 5, 0, 8, 5]);
    const sky = clearMean((a, d) => clearSky(a, d), PARIS.lon, PARIS.lat);
    const r = await run({ solids: [{ tri, who: 'voisin', walls: false, roof: true, bands: [] }] }, { subject: 'toits', measure: 'rayonnement', sky });
    const l = of(r, 'voisin');
    const mean = (s: number) => { let [v, a] = [0, 0]; l.now.forEach((x, i) => { if (l.cells.nrm[3 * i + 1] * s > 0) { v += x * l.cells.area[i]; a += l.cells.area[i]; } }); return v / a; };
    expect(mean(-1) / r.best!.value).toBeGreaterThan(0.98);
    expect(mean(1)).toBeLessThan(0.75 * mean(-1));
  });
});
