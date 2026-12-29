/** What reads the volumes when they stand at several levels: the table of design/platforms-plan.md §5, line by line. */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import * as THREE from 'three';
import { around } from '../analysis/windfield/around';
import { projectSolidsOf } from '../simulation/shapes';
import type { SiteNow } from '../simulation/simulation';
import { floorsOf, lowOf, settle, signedLevel, standsAt, uneven, type Block } from './blocks';
import { overGround } from './clear';
import { differences } from './compare';
import { planMasse, siteSection, type DrawingInput } from './drawings';
import { siteDxf } from '../dxf/site';
import { makeFrame, type Pt } from './frame';
import { eavesOf, heightOf, testLevels, type Project } from './model';
import { blockGeometry } from './pitch-geo';
import { projectSolids } from './shade';
import { sliceSite } from './section';
import type { Ground } from './site3d';

const box = (x: number, w = 10): Pt[] => [[x, 0], [x + w, 0], [x + w, 10], [x, 10]];
const vol = (id: number, x: number, from = 0, more: Partial<Block> = {}): Block => ({ id, outline: box(x), holes: [], from, levels: 2, floorH: 3, ...more });
const on = { ground: true as const };
/** At −3, 0 and +3; 4 stands on 1, 5 hangs in the air over 3, its foot 4 m above that platform. */
const row = (): Block[] => [vol(1, 0, -3, on), vol(2, 15, 0, on), vol(3, 30, 3, on), vol(4, 0, 3, { levels: 1 }), vol(5, 30, 13, { levels: 1, air: true })];
const project = (blocks: Block[], z = 100): Project => ({ blocks, baseZ: z, testRule: false, testSides: [] });
/** 20 % up towards the east: 97 at x = 5, 100 at 20, 103 at 35. */
const slope: Ground = { n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => 96 + 0.2 * (-200 + (i % 161) * 2.5)) };
const now = (blocks: Block[], models: SiteNow['models'] = []): SiteNow => ({ site: { neighbours: [], ground: slope } as unknown as SiteNow['site'], showExisting: false, baseZ: 100, blocks, models });
const flat = [vol(1, 0), vol(2, 15, 0.4), vol(3, 30, 6)];

describe('wind and water', () => {
  it('nothing passes under a volume on its platform, whatever its height; it does under one in the air', () => {
    expect(overGround(now(row())).blocks.map((b) => [b.base, b.top])).toEqual([[0, 6], [0, 6], [0, 6], [6, 9], [expect.closeTo(10, 1), expect.closeTo(13, 1)]]);
    expect(around(now(row()))!.project!.map((p) => p.base > 0)).toEqual([false, false, false, true, true]);
    expect(overGround(now(row(), [{ rings: [box(30)], base: 103.2, top: 110 }])).models[0]).toMatchObject({ base: 0, top: expect.closeTo(7, 1) });
  });
  const of = (l: { base: number; top: number }[]) => l.map((b) => [Math.round(b.base * 10) / 10, Math.round(b.top * 10) / 10]);
  it('all the layers of an imported model count from one ground', () => {
    const podium = { rings: [box(0, 40)], base: 96, top: 101, model: 'm', standing: true };
    const tower = { rings: [box(0)], base: 101, top: 130, model: 'm', standing: false };
    const deck = { rings: [box(20)], base: 110, top: 113, model: 'm', standing: false };
    // The ground under the middle of the podium is at 100.
    expect(of(overGround(now(row(), [podium, tower, deck])).models)).toEqual([[0, 1], [1, 30], [10, 13]]);
    expect(of(overGround(now(flat, [podium, tower, deck])).models)).toEqual([[0, 1], [1, 30], [10, 13]]);
  });
  it('what stands on a volume held in the air stays on it', () => {
    const l = [vol(1, 60, 9, on), { ...vol(2, 0, 4, { levels: 1, air: true }), outline: box(0, 40) }, vol(3, 0, 7), vol(4, 30, 7)];
    expect(of(overGround(now(l)).blocks)).toEqual([[0, 6], [4, 7], [7, 13], [7, 13]]);
  });
  it('no passage under a volume carried by two platforms at once', () => {
    const l = [vol(1, 0, -3, on), vol(2, 10, 0, { ...on, levels: 1 }), { ...vol(3, 0, 3, { levels: 1 }), outline: box(0, 20) }];
    expect(of(overGround(now(l)).blocks)).toEqual([[0, 6], [0, 3], [3, 9]]);
  });
  it('a single level is read as before', () => {
    expect(overGround(now(flat, [{ rings: [box(50)], base: 101, top: 105 }]))).toMatchObject({ blocks: [{ base: 0, top: 6 }, { base: 0, top: 6.4 }, { base: 6, top: 12 }], models: [{ base: 1, top: 5 }] });
  });
});

describe('sun, and faces picked in 3D', () => {
  const lowest = (t: Float32Array) => Math.min(...t.filter((_, i) => i % 3 === 2));
  const down = (t: Float32Array) => { let n = 0; for (let k = 0; k < t.length; k += 9) { const c = (t[k + 3] - t[k]) * (t[k + 7] - t[k + 1]) - (t[k + 4] - t[k + 1]) * (t[k + 6] - t[k]); if (c < -1e-6) n++; } return n; };
  it('a volume on any platform goes into its ground; the others have an underside', () => {
    const roofed = row().map((b): Block => (b.id === 3 || b.id === 5 ? { ...b, roof: { slopes: 2, way: 0, by: 'angle', value: 30 } } : b));
    for (const l of [row(), roofed]) {
      const s = projectSolidsOf(l, 100).map((x) => x.tri);
      expect(s.map((t) => lowest(t))).toEqual([96, 99, 102, 103, 113]);
      expect(s.map((t) => down(t) > 0)).toEqual([false, false, false, true, true]);
    }
    expect(down(projectSolidsOf([vol(1, 0, 0, { air: true })], 100)[0].tri)).toBeGreaterThan(0);
  });
  it('the volume drawn says if its last faces are an underside', () => {
    const count = (g: THREE.BufferGeometry) => g.attributes.position.count;
    const [a, b] = [true, false].map((u) => blockGeometry(row()[0], 0, u));
    expect([a.userData.under, b.userData.under, count(a) > count(b)]).toEqual([true, false, true]);
  });
});

describe('heights and floors', () => {
  it('are counted from the lowest platform, and each volume from its own', () => {
    expect([lowOf(row()), heightOf(project(row())), eavesOf(project(row())), uneven(row())]).toEqual([-3, 19, 19, true]);
    expect([...standsAt(row())].sort((a, b) => a[0] - b[0])).toEqual([[1, -3], [2, 0], [3, 3], [4, -3]]);
    expect([lowOf(flat), heightOf(project(flat)), uneven(flat), heightOf(project([]))]).toEqual([0, 12, false, 0]);
    // All at one level that is not ±0,00.
    const one = [vol(1, 0, -2, on), vol(2, 15, -2, on)];
    expect([heightOf(project(one)), uneven(one), floorsOf(one).map((f) => f.name)]).toEqual([6, false, ['RDC', 'R+1']]);
  });
  it('floors are named by their height as soon as two platforms differ, even when they fall in line', () => {
    const l = settle([vol(1, 0, 0, on), vol(2, 15, 3, on)]);
    expect(floorsOf(l).map((f) => f.name)).toEqual(['±0,00 m (RDC du volume 1)', '+3,00 m (RDC du volume 2)', '+6,00 m']);
    expect(floorsOf([vol(1, 0, -1.5, on), vol(2, 15, -1.5, on), vol(3, 30, 0, on)])[0].name).toBe('−1,50 m (RDC des volumes 1 et 2)');
    expect(floorsOf([vol(1, 0), vol(2, 15, 1)]).map((f) => f.name)).toEqual(['+0,00 m', '+1,00 m', '+3,00 m', '+4,00 m']);
    expect([signedLevel(0.001), signedLevel(-0.55), signedLevel(1234.5)]).toEqual(['±0,00', '−0,55', expect.stringMatching(/^\+1\s234,50$/)]);
  });
  it('the test rule counts H from the lowest platform', () => {
    const p = (blocks: Block[]): Project => ({ ...project(blocks), testRule: true, testSides: [0] });
    const set = (blocks: Block[]) => testLevels(p(blocks), box(-50, 200)).map((t) => t.setback);
    expect(Math.max(...set([vol(1, 0, -3, on), vol(2, 15, 3, on)]))).toBe(6); // 12 m from −3 to +9
    expect(Math.max(...set([vol(1, 0), vol(2, 15, 3)]))).toBe(4.5);
  });
});

it('the section knows which volumes stand on the ground', () => {
  const { own } = sliceSite({ a: [-5, 5], b: [45, 5] }, [0, 50], [], project(row()), slope);
  expect(own.map((b) => [b.z0, b.foot])).toEqual([[97, true], [100, true], [103, true], [103, false], [113, false]]);
});

it('plan and section carry one level mark for each platform; with one level, nothing more', () => {
  const o = (blocks: Block[]): DrawingInput => ({ format: 'A3', scale: 500, label: 'x', parcel: [box(-5, 55)], project: project(blocks), solids: [], decor: null, trees: [], ground: slope, sun: [0, -0.7, 0.7], hour: 'x' });
  const cut = { a: [-15, 5] as Pt, b: [60, 5] as Pt };
  const [plan, section] = [planMasse(o(row())), siteSection(o(row()), cut, 1)];
  for (const t of ['97,00 (−3,00)', '100,00 (±0,00)', '103,00 (+3,00)']) for (const svg of [plan, section]) expect(svg.split(t).length - 1).toBe(2); // a mark is its outline, then its ink
  expect(plan).toContain('+16,00');
  expect(section).toContain('19,00 m');
  expect(section.replace(/<[^>]+>/g, ' ')).toMatch(/depuis la\s+plateforme/);
  if (process.env.SHOW) { fs.writeFileSync(`${process.env.SHOW}/plan.svg`, plan); fs.writeFileSync(`${process.env.SHOW}/coupe.svg`, section); }
  const [p1, s1] = [planMasse(o(flat)), siteSection(o(flat), cut, 1)];
  for (const svg of [p1, s1]) expect(svg).not.toMatch(/±0,00\)|plateforme/);
  expect(s1).toContain('12,00 m');
});

it('a line that meets only an overhang still measures from the platform that carries it', () => {
  const over = { ...vol(2, 0, -4, { levels: 1 }), outline: [[0, 0], [10, 0], [10, 20], [0, 20]] as Pt[] };
  const o = (blocks: Block[]): DrawingInput => ({ format: 'A3', scale: 500, label: 'x', parcel: [box(-5, 55)], project: project(blocks), solids: [], decor: null, trees: [], ground: slope, sun: [0, -0.7, 0.7], hour: 'x' });
  const at = (y: number) => siteSection(o([vol(1, 0, -10, on), over]), { a: [-15, y], b: [60, y] }, 1);
  for (const y of [5, 15]) { expect(at(y)).toContain('9,00 m'); expect(at(y)).not.toMatch(/>[-−]1,00 m/); }
});

it('a floor of one volume is not called the ground floor of another', () => {
  const l = [vol(1, 0, -3, on), vol(2, 15, 0, on)];
  expect(floorsOf(l).map((f) => f.plain)).toEqual(['−3,00 m', '±0,00 m', '+3,00 m']);
  expect(floorsOf(l)[1].name).toBe('±0,00 m (RDC du volume 2)');
  expect(floorsOf([vol(1, 0)]).map((f) => f.plain)).toEqual(['RDC', 'R+1']);
});

it('behind the cut, a volume on a high platform goes down into the ground, one in the air does not', () => {
  const up = (blocks: Block[]) => projectSolids(project(blocks)).map((s) => [s.base, s.aloft]).sort((a, b) => Number(a[0]) - Number(b[0]) || Number(a[1]) - Number(b[1]));
  expect(up(row())).toEqual([[97, false], [100, false], [103, false], [103, true], [113, true]]);
  expect(up([vol(1, 0), vol(2, 15, 6)])).toEqual([[100, false], [106, true]]);
});

it('the DXF file names each platform once', () => {
  const file = (blocks: Block[]) => siteDxf({ parcelId: '75111 000 AB 0012', frame: makeFrame(2.37896, 48.85911), parcel: [{ ring: box(-5, 55), holes: [] }], site: { neighbours: [], ground: slope }, project: project(blocks), date: new Date('2026-12-30T12:00') });
  const text = file(row());
  for (const t of ['97,00 NGF ', '100,00 NGF ', '103,00 NGF ']) expect(text.split(t).length - 1).toBe(1);
  expect(text).toContain('19,00 m depuis la plateforme la plus basse');
  expect(file(flat)).not.toMatch(/plateforme/i);
});

it('comparing A and B says how many levels, and the lowest', () => {
  const b = [vol(1, 0)];
  const rows = differences({ ...project(row()), variants: { on: 0, names: ['A', 'B'], other: b } as Project['variants'] }, [row(), b], [box(-50, 200)], () => null).rows;
  const get = (s: string) => rows.filter((r) => r.label.startsWith(s)).map((r) => [r.label, r.a, r.b]);
  expect(get('Hauteur')).toEqual([['Hauteur, depuis la plateforme la plus basse', 19, 6]]);
  expect(get('Plateforme')).toEqual([['Plateforme la plus basse', 97, 100]]);
  expect(get('Niveaux')).toEqual([['Niveaux de plateforme', 3, 1]]);
  const plain = differences({ ...project(flat), variants: { on: 0, names: ['A', 'B'], other: b } as Project['variants'] }, [flat, b], [box(-50, 200)], () => null).rows;
  expect(plain.map((r) => r.label)).toEqual(['Hauteur', 'Emprise', 'Somme des planchers', 'Soleil au sol, parcelle', 'Soleil au sol, autour']);
});
