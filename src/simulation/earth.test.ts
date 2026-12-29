import { describe, expect, it } from 'vitest';
import { FaceEngine } from '../analysis/facades/engine';
import { World, type Around, type Drawn } from '../analysis/facades/world';
import { groundAhead } from '../analysis/views/cast';
import { reliefOf } from '../analysis/water/relief';
import { withEarth } from '../analysis/water/site';
import type { Pt } from '../volume/frame';
import { cellsAround, groundAt, type Ground, type Patch } from '../volume/site3d';
import { sheetOf } from '../volume/sheet';
import { finishedAt, grade, groundWith, plotOf, RULES } from '../volume/terrain/grade';
import { earthKey } from './earth';
import { Engine, type Job, type Layer, type Surroundings } from './engine';
import { prismTriangles } from './shapes';

const N = 161;
const over = (f: (x: number, y: number) => number): Ground => ({ z: Float32Array.from({ length: N * N }, (_, i) => f((i % N) * 2.5 - 200, 200 - Math.floor(i / N) * 2.5)), n: N, half: 200, source: 'essai' });
const box = (a: number, b = a): Pt[] => [[-a, -b], [a, -b], [a, b], [-a, b]];
const LAND = box(20);
const flat = over(() => 100);
/** The parcel worked by hand: nothing here comes from the grading rules. */
function moved(g: Ground, f: (x: number, y: number) => number): Patch {
  const p = plotOf(g, [LAND])!;
  const z = Float32Array.from({ length: (p.nx + 1) * (p.ny + 1) }, (_, i) => f(p.x0 + (i % (p.nx + 1)) * p.step, p.y1 - Math.floor(i / (p.nx + 1)) * p.step));
  return { x0: p.x0, y1: p.y1, step: p.step, nx: p.nx, ny: p.ny, z, on: { share: p.share, land: p.land } };
}
const site = (ground: Ground, more: Partial<Surroundings> = {}): Surroundings => ({ parcel: LAND, lon: 2.35, lat: 48.85, solids: [], existing: [], stands: false, ground, flatZ: 100, trees: [], horizon: null, ...more });
const job = (more: Partial<Job> = {}): Job => ({ id: 1, map: 'ciel', day: '2026-12-21', period: 'annee', sky: null, hour: null, ground: 'pave', live: false, ...more });
const breathe = async () => {};
async function sol(s: Surroundings, finished: Patch | null, j: Partial<Job> = {}): Promise<Layer> {
  const e = new Engine();
  e.setSurroundings(s);
  e.setProject({ solids: [], trees: [], treesBefore: [], finished });
  return (await e.run(job(j), false, breathe)).layers.find((l) => l.group === 'sol')!;
}
const at = (l: Layer, x: number, y: number, v = l.values): number => {
  let [best, k] = [Infinity, 0];
  for (let i = 0; i < v.length; i++) { const d = Math.hypot(l.receivers.pos[3 * i] - x, l.receivers.pos[3 * i + 1] - y); if (d < best) [best, k] = [d, i]; }
  return v[k];
};
/** Sky seen from the middle of a square pit: four times a corner's view of a parallel rectangle. */
const pit = (a: number, h: number) => { const k = Math.hypot(a, h); return 100 * (4 / Math.PI) * (a / k) * Math.atan(a / k); };

describe('the ground maps once the earth is moved', () => {
  it('see the walls of a pit, by the exact formula, and only with the project', async () => {
    for (const depth of [4, 8]) {
      const l = await sol(site(flat), moved(flat, () => 100 - depth));
      expect(Math.abs(at(l, 0, 0) - pit(20, depth - 0.1))).toBeLessThan(2);
      expect(at(l, 0, 0, l.before!)).toBeGreaterThan(98);
      // Beside the pit nothing hides the sky.
      expect(at(l, 30, 0)).toBeGreaterThan(98);
    }
  });
  it('give a raised platform the shade of a block of the same height', async () => {
    const up = await sol(site(flat), moved(flat, () => 106), { map: 'jour' });
    const e = new Engine();
    e.setSurroundings(site(flat));
    e.setProject({ solids: [{ read: true, tri: prismTriangles([LAND], 99, 106) }], trees: [], treesBefore: [] });
    const block = (await e.run(job({ map: 'jour' }), false, breathe)).layers.find((l) => l.group === 'sol')!;
    for (const [x, y] of [[0, 24], [0, 30], [0, 37], [12, 28], [26, 10], [-28, 25]]) expect(Math.abs(at(up, x, y) - at(block, x, y))).toBeLessThan(0.51);
    expect(at(up, 0, 24)).toBeLessThan(1);
    // On top of it: open sky.
    expect(at(up, 0, 0)).toBeGreaterThan(5);
  });
  it('leave the empty parcel and today exactly as they are', async () => {
    const hill = over((x, y) => 100 + 6 * Math.sin(x / 17) + 5 * Math.cos(y / 11) + x / 25);
    const s = site(hill, { solids: [{ read: true, tri: prismTriangles([box(6).map(([x, y]): Pt => [x + 32, y])], 95, 118) }], existing: [{ read: true, tri: prismTriangles([box(4)], 95, 112) }] });
    for (const map of ['ciel', 'jour'] as const) {
      const [a, b] = [await sol(s, null, { map }), await sol(s, moved(hill, (x) => 97 + x / 10), { map })];
      expect(b.before).toEqual(a.before);
      expect(b.current).toEqual(a.current);
      expect(b.values).not.toEqual(a.values);
    }
  });
  it('change nothing where the earth is put back as it was', async () => {
    const slope = over((x, y) => 100 + x / 8 + y / 20);
    const [a, b] = [await sol(site(slope), null), await sol(site(slope), moved(slope, (x, y) => groundAt(slope, [x, y])))];
    for (let i = 0; i < a.values.length; i++) expect(Math.abs(a.values[i] - b.values[i])).toBeLessThan(0.6);
  });
  it('follow the building again and again without mixing two grounds', async () => {
    const e = new Engine();
    e.setSurroundings(site(flat));
    const middle = async (depth: number) => {
      e.setProject({ solids: [], trees: [], treesBefore: [], finished: depth ? moved(flat, () => 100 - depth) : null });
      const l = (await e.run(job(), false, breathe)).layers.find((x) => x.group === 'sol')!;
      return at(l, 0, 0);
    };
    const [a, b, c, d] = [await middle(4), await middle(8), await middle(0), await middle(4)];
    expect(b).toBeLessThan(a - 5);
    expect(c).toBeGreaterThan(98);
    expect(d).toBe(a);
  });
});

const around = (ground: Ground): Around => ({ lon: 2.35, lat: 48.85, parcel: LAND, solids: [], existing: [], stands: false, ground, flatZ: 100, trees: [] });
const drawn = (finished: Patch | null, more: Partial<Drawn> = {}): Drawn => ({ solids: [], trees: [], treesBefore: [], finished, ...more });

/** The parcel read every half metre, as IGN gives it once the trial is on. */
function fine(f: (x: number, y: number) => number, land = [LAND]): Ground {
  const g = over(f);
  const { x0, y1, step, nx, ny } = cellsAround(g, land);
  return { ...g, patches: [{ x0, y1, step, nx, ny, on: null, z: Float32Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => f(x0 + (i % (nx + 1)) * step, y1 - Math.floor(i / (nx + 1)) * step)) }] };
}
const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

describe('on a ground read every half metre', () => {
  it('a terrace far from the earthworks counts the same with and without them', async () => {
    const land = [rect(-30, -15, 60, 30)];
    const g = fine((x) => (x >= 20 ? 101.5 : 100), land);
    const plot = plotOf(g, land)!;
    const works = grade(plot, [rect(-25, -5, 10, 10)], 100.5, RULES)!;
    for (const map of ['jour', 'ciel'] as const) {
      const l = await sol(site(g, { parcel: land[0] }), groundWith(works).patches!.at(-1)!, { map, day: '2026-03-20' });
      let looked = 0;
      for (let i = 0; i < l.values.length; i++) {
        const p: Pt = [l.receivers.pos[3 * i], l.receivers.pos[3 * i + 1]];
        if (p[0] < 5 || Math.abs(finishedAt(works, p) - groundAt(g, p)) > 1e-6) continue;
        looked++;
        expect(Math.abs(l.values[i] - l.before![i])).toBeLessThan(map === 'ciel' ? 0.3 : 0.05);
      }
      expect(looked).toBeGreaterThan(500);
    }
  });
  it('a point picked before the earth was put back is read on the ground as it is now', () => {
    const e = new Engine();
    e.setSurroundings(site(fine((x) => 100 + 0.2 * x)));
    e.setProject({ solids: [], trees: [], treesBefore: [], finished: null });
    const sky = (z: number) => e.point({ p: [0, 0, z], n: [0, 0, 1], floor: true, day: '2026-03-20', ground: 'pave', hours: null }).sky;
    expect(sky(96.1)).toBe(sky(100.1));
    expect(sky(100.1)).toBeGreaterThan(0.9);
  });
  it('keeps no more than two days for the cells that moved', async () => {
    const e = new Engine();
    e.setSurroundings(site(flat));
    e.setProject({ solids: [], trees: [], treesBefore: [], finished: moved(flat, () => 97) });
    for (let d = 1; d < 7; d++) await e.run(job({ map: 'jour', day: `2026-03-0${d}` }), true, breathe);
    for (const m of e['moved'].values()) expect(m.f.notes.size).toBeLessThan(3);
  });
});

describe('façades and views once the earth is moved', () => {
  it('a façade at the bottom of a pit loses the sky its edge hides', async () => {
    const tower = { tri: prismTriangles([box(4)], 92, 112), who: 'projet' as const, walls: true, roof: true, bands: Array.from({ length: 10 }, (_, k) => ({ z0: 92 + 2 * k, z1: 94 + 2 * k, name: '' })) };
    const read = async (finished: Patch | null) => {
      const e = new FaceEngine();
      e.setAround(around(flat));
      e.setProject(drawn(finished, { solids: [tower] }));
      const l = (await e.run({ id: 1, subject: 'murs', measure: 'ciel', day: '2026-03-20', period: 'annee', leaves: 'avec', sky: null }, false, breathe)).layers.find((x) => x.who === 'projet')!;
      const low = Array.from(l.now).filter((_, i) => l.cells.pos[3 * i + 2] < 94);
      const high = Array.from(l.now).filter((_, i) => l.cells.pos[3 * i + 2] > 109);
      return { low, high };
    };
    const [none, dug] = [await read(null), await read(moved(flat, () => 92))];
    // Below the natural ground there is no façade to read, until it is dug out.
    expect(none.low.length).toBe(0);
    expect(dug.low.length).toBeGreaterThan(10);
    // Edge 16 m away, about 7 m over the cell: half of the sky, less what lies under its angle.
    const mean = dug.low.reduce((a, b) => a + b, 0) / dug.low.length;
    expect(mean).toBeGreaterThan(25);
    expect(mean).toBeLessThan(40);
    expect(dug.high.reduce((a, b) => a + b, 0) / dug.high.length).toBeCloseTo(50, 0);
  });
  it('a line of sight stops at the retaining wall, only beside the project', () => {
    const w = new World(around(flat));
    w.setProject(drawn(moved(flat, () => 95)));
    expect(groundAhead(w, 0, 0, 96.6, 1, 0, 0, 100, true)).toBeCloseTo(20, 0);
    expect(w.groundZ([0, 0], true)).toBeCloseTo(95, 3);
    expect(w.groundZ([0, 0])).toBeCloseTo(100, 3);
    w.setProject(drawn(moved(flat, () => 108)));
    expect(groundAhead(w, -40, 0, 101.6, 1, 0, 0, 100, true)).toBeCloseTo(20, 0);
    expect(groundAhead(w, -40, 0, 101.6, 1, 0, 0, 100)).toBe(100);
    expect(w.earth(-40, 0, 101.6, 1, 0, 0, true)).toBe(true);
    expect(w.earth(-40, 0, 101.6, 1, 0, 0, false)).toBe(false);
  });
});

describe('what is laid on the ground', () => {
  const p = moved(flat, () => 95);
  const after: Ground = { ...flat, patches: [p] };
  it('the coloured sheet covers the square once and follows the finished ground', () => {
    const g = sheetOf(after, 0, 200);
    const [pos, k] = [g.attributes.position, g.index!];
    let area = 0;
    for (let i = 0; i < k.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((q) => [pos.getX(k.getX(i + q)), -pos.getZ(k.getX(i + q))]);
      const s = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      expect(s).toBeGreaterThan(0);
      area += s;
    }
    expect(area).toBeCloseTo(160000, 0);
    let low = Infinity;
    for (let i = 0; i < pos.count; i++) low = Math.min(low, pos.getY(i));
    expect(low).toBeCloseTo(95, 3);
  });
  it('the water runs on the survey, with what is dug taken away', () => {
    const survey = { z: new Float32Array(401 * 401).fill(100.3), n: 401, half: 400 };
    const z = withEarth(survey, flat, after);
    expect(z[200 * 401 + 200]).toBeCloseTo(95.3, 3);
    expect(z[200 * 401 + 215]).toBeCloseTo(100.3, 3);
    expect(z.filter((v) => v < 100).length).toBeGreaterThan(350);
    expect(survey.z[200 * 401 + 200]).toBeCloseTo(100.3, 3);
  });
  it('the corners of the parcel carry the altitude of the state shown', () => {
    const parcel = [{ ring: LAND, holes: [] }];
    const z = (f: Ground | null) => reliefOf(flat, parcel, [], f).spots.map((s) => Math.round(s.z));
    expect(z(after)).toEqual([95, 95, 95, 95]);
    expect(z(null)).toEqual([100, 100, 100, 100]);
  });
  it('two grounds have the same key when they are the same, and only then', () => {
    expect(earthKey({ ...flat, patches: [moved(flat, () => 95)] })).toBe(earthKey(after));
    expect(earthKey({ ...flat, patches: [moved(flat, () => 95.01)] })).not.toBe(earthKey(after));
    expect(earthKey(flat)).toBe('');
    expect(earthKey(null)).toBe('');
  });
});
