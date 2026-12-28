import { describe, expect, it } from 'vitest';
import { prismTriangles } from '../../simulation/shapes';
import type { Pt } from '../../volume/frame';
import type { Ground } from '../../volume/site3d';
import { slices } from '../facades/cells';
import type { Around, Solid, Who } from '../facades/world';
import { KINDS, UP, ViewEngine, type Look, type Seen } from './engine';
import { isovist, planSvg, scaleFor } from './plan';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const solid = (r: Pt[], h: number, who: Who = 'voisin', holes: Pt[][] = []): Solid => ({ tri: prismTriangles([r, ...holes], -1, h), who, walls: true, roof: true, bands: slices(0, h) });
const breathe = async () => {};
const D = Math.PI / 180;
function engine(a: Partial<Around>, project: Solid[] = []): ViewEngine {
  const e = new ViewEngine();
  e.setAround({ lon: 2.35, lat: 48.85, parcel: box(-5, -5, 5, 5), solids: [], existing: [], stands: false, ground: null, flatZ: 0, trees: [], ...a });
  e.setProject({ solids: project, trees: [], treesBefore: [] });
  return e;
}
const look = (more: Partial<Look> = {}): Look => ({ id: 1, eye: [0, 0, 1.6], n: null, leaf: true, project: true, ...more });
const area = (r: Pt[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const north = (s: Seen, deg: number) => s.level.far[Math.round((deg - s.level.from) / s.level.step)];
const total = (s: Seen) => Object.values(s.shares).reduce((a, b) => a + b, 0);

describe('against exact cases', () => {
  it('open flat ground: sky, ground, and the unknown near the horizon', async () => {
    const s = await engine({}).run(look(), false, breathe);
    const whole = 2 * Math.sin(UP * D);
    expect(s.shares.ciel).toBeCloseTo((Math.sin(UP * D) - Math.sin(5 * D)) / whole, 2);
    expect(s.shares.bati + s.shares.projet + s.shares.arbre).toBe(0);
    expect(s.shares.loin).toBeGreaterThan(Math.sin(5 * D) / whole - 0.005);
    expect(total(s)).toBeCloseTo(1, 5);
    // The square of the loaded data, to its corners, and nothing that says « wall ».
    expect(north(s, 0)).toBeCloseTo(200, 1);
    expect(north(s, 45)).toBeCloseTo(200 * Math.SQRT2, 1);
    expect(s.level.end.every((k) => KINDS[k] === 'loin')).toBe(true);
    expect(s.soil.seen.every(Boolean)).toBe(true);
  });
  it('closed courtyard: distances, area, and the sky over its edges', async () => {
    const [a, h] = [10, 9];
    const e = engine({ solids: [solid(box(-40, -40, 40, 40), h, 'voisin', [box(-a, -a, a, a).reverse() as Pt[]])] });
    const s = await e.run(look(), false, breathe);
    expect(north(s, 90)).toBeCloseTo(a, 3);
    expect(north(s, 45)).toBeCloseTo(a * Math.SQRT2, 3);
    expect(area(isovist(s, [0, 0]))).toBeCloseTo(4 * a * a, 0);
    let sky = 0;
    for (let k = 0; k < 3600; k++) {
      const t = k * 0.1 * D;
      const d = a / Math.max(Math.abs(Math.sin(t)), Math.abs(Math.cos(t)));
      const el = Math.atan((h - 1.6) / d);
      sky += Math.max(0, Math.sin(UP * D) - Math.sin(el)) / 3600;
    }
    expect(Math.abs(s.shares.ciel - sky / (2 * Math.sin(UP * D)))).toBeLessThan(0.005);
    expect(s.shares.loin).toBe(0);
    expect(Math.abs(s.soil.area - 4 * a * a)).toBeLessThan(0.05 * 4 * a * a);
    // The coarse answer already tells the same story.
    const quick = await e.run(look(), true, breathe);
    expect(Math.abs(quick.shares.ciel - s.shares.ciel)).toBeLessThan(0.02);
  });
  it('endless street: half its width across, the edge of the model along it, W/2 ÷ sin between', async () => {
    const w = 14;
    const s = await engine({ solids: [solid(box(-400, w / 2, 400, w / 2 + 10), 15), solid(box(-400, -w / 2 - 10, 400, -w / 2), 15)] }).run(look(), false, breathe);
    expect(north(s, 0)).toBeCloseTo(w / 2, 3);
    expect(north(s, 60)).toBeCloseTo(w / 2 / Math.cos(60 * D), 3);
    expect(north(s, 90)).toBeCloseTo(200, 1);
    expect(KINDS[s.level.end[180]]).toBe('loin');
    expect(KINDS[s.level.end[0]]).toBe('bati');
  });
  it('one wall hides the ground behind it, up to where the eye passes over it', async () => {
    // Eye 10 m up, wall 5 m high and 20 m away: ground hidden from 20 m to 40 m.
    const e = engine({ solids: [solid(box(-150, 20, 150, 20.5), 5)] });
    const s = await e.run(look({ eye: [0, 0, 10] }), false, breathe);
    const at = (y: number) => s.soil.seen[Math.floor((y + 200) / s.soil.cell) * s.soil.n + s.soil.n / 2];
    expect([at(10), at(18), at(24), at(38), at(44), at(100)]).toEqual([1, 1, 0, 0, 1, 1]);
  });
});

describe('trees, floors and what is drawn', () => {
  const crown = { at: [0, 12] as Pt, z: -6, height: 12, radius: 4, evergreen: false };
  it('without leaves a tree filters the view, in leaf it closes it', async () => {
    const e = engine({ trees: [crown] });
    const [on, off] = [await e.run(look(), false, breathe), await e.run(look({ leaf: false }), false, breathe)];
    expect(on.shares.arbre / off.shares.arbre).toBeCloseTo(0.97 / 0.5, 1);
    expect(KINDS[on.level.end[0]]).toBe('arbre');
    expect(north(on, 0)).toBeGreaterThan(7.9);
    expect(north(on, 0)).toBeLessThan(12);
    expect(KINDS[off.level.end[0]]).toBe('loin');
    expect(off.panorama.px.includes(KINDS.indexOf('nu'))).toBe(true);
  });
  it('from a floor, only the side of the façade is seen, and higher floors see farther', async () => {
    const e = engine({ solids: [solid(box(-60, -30, 60, -20), 8)] }, [solid(box(-5, -5, 5, 5), 15, 'projet')]);
    const [low, high] = [await e.run(look({ eye: [0, -5.1, 1.6], n: [0, -1] }), false, breathe), await e.run(look({ eye: [0, -5.1, 13.6], n: [0, -1] }), false, breathe)];
    expect(low.shares.projet).toBe(0);
    expect(total(low)).toBeCloseTo(1, 5);
    expect(low.soil.area).toBeLessThan(high.soil.area);
    expect(isovist(low, [0, -5.1]).every((p) => p[1] <= -5.09)).toBe(true);
    expect(north(low, 180)).toBeCloseTo(14.9, 2);
  });
  it('sees the project from the street, and not when it is left out', async () => {
    const e = engine({}, [solid(box(-5, 10, 5, 20), 15, 'projet')]);
    expect((await e.run(look(), true, breathe)).shares.projet).toBeGreaterThan(0.05);
    expect((await e.run(look({ project: false }), true, breathe)).shares.projet).toBe(0);
  });
  it('says why nobody can stand there', () => {
    const e = engine({ solids: [solid(box(5.1, -5, 15, 5), 9)] }, [solid(box(-5, -5, 5, 5), 9, 'projet')]);
    expect(e.refuse(look({ eye: [10, 0, 1.6] }))).toMatch(/dans un bâtiment/);
    expect(e.refuse(look({ eye: [5.15, 0, 1.6], n: [1, 0] }))).toMatch(/collé/);
    expect(e.refuse(look({ eye: [0, -9, 1.6], n: [0, -1] }))).toMatch(/plus là/);
    expect(e.refuse(look({ eye: [0, -5.1, 1.6], n: [0, -1] }))).toBe('');
  });
  it('finds the floor under the pointer, and the ground', () => {
    const e = engine({}, [solid(box(-5, -5, 5, 5), 9, 'projet')]);
    const hit = e.pick([0, -50, 4.5], [0, 1, 0], true)!;
    expect([hit.kind, hit.band, Math.round(hit.n[1])]).toEqual(['projet', 1, -1]);
    expect(hit.at[1]).toBeCloseTo(-5, 3);
    expect(e.pick([0, -50, 55], [0, Math.SQRT1_2, -Math.SQRT1_2], true)!.kind).toBe('toit');
    expect(e.pick([0, -90, 50], [0, Math.SQRT1_2, -Math.SQRT1_2], true)!.at[1]).toBeCloseTo(-40, 3);
    expect(e.pick([0, -50, 4.5], [0, 1, 0], false)).toBeNull();
  });
  it('a bank of earth stops the view like a wall', async () => {
    const n = 161;
    const g: Ground = { n, half: 200, source: 'essai', z: Float32Array.from({ length: n * n }, (_, i) => (200 - Math.floor(i / n) * 2.5 >= 50 ? 10 : 0)) };
    const s = await engine({ ground: g }).run(look(), false, breathe);
    expect(KINDS[s.level.end[0]]).toBe('sol');
    expect(north(s, 0)).toBeGreaterThan(47);
    expect(north(s, 0)).toBeLessThan(50.5);
  });
});

describe('the plan', () => {
  it('is at a round scale, in millimetres, and dashes the edge of the model', async () => {
    const s = await engine({ solids: [solid(box(-400, 7, 400, 17), 15), solid(box(-400, -17, 400, -7), 15)] }).run(look(), false, breathe);
    const shape = isovist(s, [0, 0]);
    expect(scaleFor(shape)).toBe(2000);
    expect(scaleFor(box(-20, -10, 20, 10))).toBe(200);
    const svg = planSvg({ seen: s, eye: [0, 0], parcel: box(-5, -5, 5, 5), buildings: [], project: [], title: 'Vue <essai>', notes: ['une note'] }, true);
    expect(svg).toContain('width="297mm"');
    expect(svg).toContain('1:2000');
    expect(svg).not.toContain('<essai>');
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});
