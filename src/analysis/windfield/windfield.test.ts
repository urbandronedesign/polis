import { describe, expect, it } from 'vitest';
import type { Pt } from '../../volume/frame';
import { capture } from '../../map-layers/capture';
import type { SiteNow } from '../../simulation/simulation';
import { APPROACH, AT_0, AT_45 } from './benchmark-data';
import { around } from './around';
import { Flow } from './flow';
import { carve, makeGrid, turn, type Prism } from './grid';
import { CHANGE, changeOf, classOf, read, streetMap, type WindMap } from './map';
import { Pressure } from './poisson';
import { CELL, heading, inflow, OPEN_AT_HEIGHT, ratioAt, reader, reading, solve, STEPS } from './site';
import { streetWind } from './stream';

const box = (x: number, y: number, a: number, b = a): Pt[] => [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]];
const prism = (ring: Pt[], top: number, base = 0): Prism => ({ rings: [ring], base, top });

describe('pressure', () => {
  it('solves the closed box, walls included, to a thousandth', () => {
    const p = new Pressure(17, 13, 6);
    const l = p.levels[0];
    const sx = 13 * 6;
    for (let i = 0; i < 17; i++) for (let j = 0; j < 13; j++) for (let k = 0; k < 6; k++) {
      const c = i * sx + j * 6 + k;
      const wall = (a: number, b: number) => a >= 6 && a <= 9 && b >= 4 && b <= 7 && k < 4;
      l.cx[c] = i && !wall(i, j) && !wall(i - 1, j) ? 1 : 0;
      l.cy[c] = j && !wall(i, j) && !wall(i, j - 1) ? 1 : 0;
      l.cz[c] = k && !wall(i, j) ? 9 : 0;
    }
    l.b[2] = 1;
    l.b[16 * sx + 12 * 6 + 1] = -1;
    p.prepare();
    expect(p.solve(30, 1e-3)).toBeLessThan(1e-3);
  });
});

describe('the box of air', () => {
  it('has a level centred at 1.5 m and fits 32 levels, even around a 210 m tower', () => {
    for (const tallest of [10, 60, 210]) {
      const g = makeGrid({ cell: 4, core: 104, reach: 200, tallest });
      expect(g.z[1] + g.hz[1] / 2).toBeCloseTo(1.5);
      expect(g.hz.length).toBeLessThanOrEqual(32);
      expect(g.z[g.hz.length]).toBeGreaterThanOrEqual(3 * tallest);
      expect(g.x[g.hx.length] - 200).toBeGreaterThan(2.5 * tallest);
    }
  });
  it('keeps courtyards and passages open', () => {
    const g = makeGrid({ cell: 4, core: 60, reach: 60, tallest: 20 });
    const s = carve(g, [{ rings: [box(0, 0, 30), [...box(0, 0, 12)].reverse()], base: 0, top: 20 }, prism(box(45, 0, 8), 20, 6)], 0);
    const f = new Flow(g, s, { u: () => 1, k: () => 0.1 });
    const at = (x: number, y: number, z: number) => f.solid[f.at([...g.x].findIndex((e) => e > x) + 1, [...g.y].findIndex((e) => e > y) + 1, [...g.z].findIndex((e) => e > z) + 1)];
    expect([at(1, 1, 2), at(21, 1, 2), at(21, 1, 25), at(45, 1, 2), at(45, 1, 10)]).toEqual([0, 1, 0, 0, 1]);
  });
});

/** Nine cubes of the wind tunnel, with the product's own grid and steps. */
function blocks(degrees: number, points: number[]) {
  const s = [0, 1, 2].map((a) => APPROACH.map((r) => r[a]));
  const along = (v: number[]) => (z: number) => {
    const i = s[0].findIndex((h) => h >= z);
    if (i === 0) return v[0] * (z / s[0][0]) ** 0.2;
    if (i < 0) return v[v.length - 1];
    return v[i - 1] + ((v[i] - v[i - 1]) * (z - s[0][i - 1])) / (s[0][i] - s[0][i - 1]);
  };
  const [u, r] = [along(s[1]), along(s[2])];
  const prisms = [-40, 0, 40].flatMap((x) => [-40, 0, 40].map((y) => prism(box(x, y, 10), 20)));
  const to = (-degrees * Math.PI) / 180;
  const make = (cell: number) => { const g = makeGrid({ cell, core: 56, reach: 72, tallest: 20 }); return { g, f: new Flow(g, carve(g, prisms, to), { u, k: (z) => 1.2 * r(z) ** 2 }) }; };
  const a = make(2 * CELL);
  for (let i = 0; i < STEPS.first; i++) a.f.step();
  const b = make(CELL);
  b.f.seed(a.f, b.g.x, b.g.y, a.g.x, a.g.y);
  for (let i = 0; i < STEPS.fine; i++) b.f.step();
  const at = reader(b.g, b.f, to);
  const out = new Float64Array(4);
  const pairs: [number, number][] = [];
  for (let i = 0; i < points.length; i += 3) if (at([points[i], points[i + 1]], 2, out)) pairs.push([points[i + 2], reading(out)]);
  const mean = (k: 0 | 1) => pairs.reduce((t, p) => t + p[k], 0) / pairs.length;
  const [m, c] = [mean(0), mean(1)];
  const sum = (f: (p: [number, number]) => number) => pairs.reduce((t, p) => t + f(p), 0);
  return {
    n: pairs.length, leak: b.f.leak().total, bias: c / m,
    within2: sum(([x, y]) => +(y >= x / 2 && y <= 2 * x)) / pairs.length,
    r: sum(([x, y]) => (x - m) * (y - c)) / Math.sqrt(sum(([x]) => (x - m) ** 2) * sum(([, y]) => (y - c) ** 2)),
  };
}

describe('against the wind tunnel (AIJ, case C)', () => {
  it('wind along the streets', () => {
    const s = blocks(0, AT_0);
    console.info('0°', s);
    expect(s.n).toBeGreaterThan(100);
    expect(s.within2).toBeGreaterThan(0.9);
    expect(s.r).toBeGreaterThan(0.7);
    expect(Math.abs(s.bias - 1)).toBeLessThan(0.2);
    expect(s.leak).toBeLessThan(0.01);
  }, 60_000);
  it('wind across them at 45°', () => {
    const s = blocks(45, AT_45);
    console.info('45°', s);
    expect(s.within2).toBeGreaterThan(0.85);
    expect(s.r).toBeGreaterThan(0.45);
  }, 60_000);
});

describe('one site', () => {
  // A 40 m slab, 40 m wide north to south, wind from the west.
  const tower = prism(box(0, 0, 6, 20), 40);
  const shares: number[] = [];
  const { actuel, projet } = solve({ prisms: [prism(box(-70, 60, 10), 12)], project: [prism(box(-70, 60, 10), 12), tower], terrain: 'IV', from: 270 }, (v) => shares.push(v));
  const d: WindMap = { view: 'ecart', actuel, projet, name: 'O', from: 270, terrain: 'IV', unknown: 0, rose: null };

  it('turns the wind the right way', () => {
    expect(Math.cos(heading(270))).toBeCloseTo(1); // from the west, it goes east
    expect(Math.sin(heading(0))).toBeCloseTo(-1); // from the north, it goes south
    expect(turn([0, 1], heading(180))[0]).toBeCloseTo(1); // from the south, downwind is north
  });
  it('speeds up beside the slab and calms down behind it', () => {
    const [w, e, side] = [ratioAt(projet!, [-60, 0]), ratioAt(projet!, [30, 0]), Math.max(ratioAt(projet!, [2, 30]), ratioAt(projet!, [2, 26]))];
    expect(side).toBeGreaterThan(1.3 * w);
    expect(e).toBeLessThan(0.8 * side);
    expect(Number.isNaN(ratioAt(projet!, [0, 0]))).toBe(true);
    expect(Number.isNaN(ratioAt(projet!, [90, 90]))).toBe(true);
    const best = [22, 24, 26, 28, 30, 32].find((y) => ratioAt(projet!, [2, y]) - ratioAt(actuel, [2, y]) > CHANGE)!;
    expect(read(d, [2, best])).toMatch(/^Avec le projet : plus venté\. Aujourd’hui : .+\. Projet : (un peu freiné|accéléré)\.$/);
  });
  it('is the same on both sides of a symmetric site, and loses no air', () => {
    const only = solve({ prisms: [tower], project: null, terrain: 'IV', from: 270 }).actuel;
    const gaps: number[] = [];
    for (let x = -90; x <= 90; x += 10) for (let y = 4; y <= 80; y += 8) { const v = ratioAt(only, [x, y]) - ratioAt(only, [x, -y]); if (!Number.isNaN(v)) gaps.push(Math.abs(v)); }
    // The steps stop before the last hundredths: the two sides may still differ a little, far less than a class.
    expect(gaps.reduce((s, v) => s + v, 0) / gaps.length).toBeLessThan(0.05);
    expect(only.leak).toBeLessThan(0.01);
  }, 60_000);
  it('goes up to the real walls, and says where it cannot see', () => {
    // 14 m wide, off the 4 m steps, with a courtyard of 3 m.
    const w = solve({ prisms: [{ rings: [box(1, 1, 13), [...box(1, 1, 1.5)].reverse()], base: 0, top: 15 }], project: null, terrain: 'III', from: 225 }).actuel;
    expect(ratioAt(w, [16, 0])).toBeGreaterThan(0);
    expect(ratioAt(w, [12, 0])).toBeNaN();
    const at = (x: number, y: number) => w.blind[((y + 100) / 2) * w.n + (x + 100) / 2];
    expect([at(2, 0), at(12, 0), at(16, 0), at(50, 0)]).toEqual([1, 0, 0, 0]);
    const got = capture(streetMap, { ...d, view: 'actuel', actuel: w, projet: null }, { x0: -200, y0: -200, x1: 200, y1: 200 }, 1000);
    expect(got.rows.map((r) => r.c.id)).toEqual(['c0', 'c1', 'c2', 'c3', 'inconnu']);
  }, 60_000);
  it('counts its work up to the end', () => {
    expect(shares.at(-1)).toBeCloseTo(1, 5);
    expect(shares.every((v, i) => !i || v >= shares[i - 1])).toBe(true);
  });
  it('gives the particles a wind that goes the right way, and none in walls or beyond the circle', () => {
    const f = streetWind(projet!, 4, null, 30, 'essai');
    const out: [number, number, number] = [9, 9, 9];
    expect(f.sample(-90, 0, 60, out)).toBe(true);
    expect(out[0]).toBeGreaterThan(1);
    expect(Math.abs(out[1])).toBeLessThan(0.3 * out[0]);
    expect(f.sample(0, 0, 40, out)).toBe(false);
    expect(f.sample(95, 95, 60, out)).toBe(false);
    expect(f.sample(-90, 0, 29, out)).toBe(false);
    expect(f.kind).toBe('calcul approché');
  });
  it('draws a legend that adds up, and shows a fall as unsure', () => {
    const got = capture(streetMap, d, { x0: -200, y0: -200, x1: 200, y1: 200 }, 1000);
    expect(got.rows.map((r) => r.c.id)).toEqual(['plus', 'pareil', 'moins']);
    expect(got.rows[2].c.label).toContain('peu sûr');
    expect(got.notes[0]).toContain('pas une étude de vent');
    expect(got.fills.length).toBeGreaterThan(2);
  });
}, 60_000);

describe('reading', () => {
  it('has four classes and three kinds of change', () => {
    expect([0.1, 0.34, 0.9, 1, 1.6].map(classOf)).toEqual([0, 1, 2, 3, 3]);
    expect([0.3, 0.1, -0.1, -0.3].map(changeOf)).toEqual([0, 1, 1, 2]);
  });
  it('an empty lawn reads about 1', () => {
    const u = inflow('III', 1).u(1.5);
    expect(u).toBeGreaterThan(0.4);
    expect(OPEN_AT_HEIGHT).toBeGreaterThan(0.6);
    expect(OPEN_AT_HEIGHT).toBeLessThan(0.72);
  });
  it('takes the site as it stands, the project beside it, and says what has no height', () => {
    const n = (over: Partial<SiteNow>): SiteNow => ({
      site: { neighbours: [{ ring: box(0, 0, 10), holes: [], height: 9, groundZ: 30, onParcel: true }, { ring: box(50, 0, 10), holes: [], height: null, groundZ: 30, onParcel: false }, { ring: box(300, 0, 10), holes: [], height: 20, groundZ: 30, onParcel: false }] } as unknown as SiteNow['site'],
      showExisting: false, baseZ: 30, blocks: [], models: [], ...over,
    });
    expect(around({ ...n({}), site: null })).toBeNull();
    expect(around(n({}))).toMatchObject({ project: null, unknown: 1, terrain: 'III', prisms: [{ top: 9 }] });
    const p = around(n({ models: [{ rings: [box(0, 0, 5)], base: 33, top: 40 }] }))!;
    expect(p.project).toEqual([{ rings: [box(0, 0, 5)], base: 3, top: 10 }]);
  });
});
