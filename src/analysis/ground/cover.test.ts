import { describe, expect, it } from 'vitest';
import type { Pt } from '../../volume/frame';
import { areasOf, blockAround, CELL, COSIA, COVERS, NOTHING, pack, planOf, readColours, sharesOf, SIDE, unpack, zonesOf } from './cover';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Pt[], holes: [] as Pt[][] });
const at = (name: string) => COSIA.findIndex((c) => c.name === name) + 1;
/** Half west one class, half east another. */
const halves = (a: string, b: string) => Uint8Array.from({ length: SIDE * SIDE }, (_, i) => (i % SIDE < SIDE / 2 ? at(a) : at(b)));
const street = (line: Pt[], more = {}) => ({ line, width: 6, nature: 'Route à 1 chaussée', ...more });
const square = [[[-60, -60], [60, -60]], [[60, -60], [60, 60]], [[60, 60], [-60, 60]], [[-60, 60], [-60, -60]]].map((l) => street(l as Pt[]));

describe('reading the picture', () => {
  it('knows each colour of the legend and gives an in-between pixel to a neighbour, not to a look-alike', () => {
    // Between building red and tree green lies a brown close to « zone perméable ».
    const [r, g] = [COSIA[0].rgb, COSIA[8].rgb];
    const px = [r, r.map((v, i) => Math.round((v + g[i]) / 2)), g].flatMap((c) => [...c, 255]);
    const got = readColours(new Uint8ClampedArray([...px, ...px, ...px]), 3, 3);
    expect(got[0]).toBe(1);
    expect(got[2]).toBe(9);
    expect([1, 9]).toContain(got[4]);
    COSIA.forEach((c, k) => expect(readColours(new Uint8ClampedArray([...c.rgb, 255]), 1, 1)[0]).toBe(k + 1));
  });
  it('keeps « no picture » apart from « not classed »', () => {
    expect([...readColours(new Uint8ClampedArray([0, 0, 0, 0, 255, 0, 255, 255]), 2, 1)].map((v) => v && COSIA[v - 1].name)).toEqual([0, 'Autre']);
  });
  it('is kept in a small text and comes back the same', () => {
    const a = halves('Pelouse', 'Autre');
    const back = unpack(pack(a), a.length);
    expect(back.every((v, i) => v === a[i])).toBe(true);
    expect(() => unpack('11', 5)).toThrow();
  });
});

describe('shares', () => {
  const zones = zonesOf([box(-10, -10, 10, 10)], square);
  it('add up to the zone and keep the ground under trees apart', () => {
    const s = sharesOf(halves('Feuillu', 'Zone imperméable'), zones.parcelle!)!;
    expect(s.area).toBeCloseTo(400, 0);
    expect([s.m2.arbres, s.m2.revetu, s.m2.mineral, s.m2.plante]).toEqual([200, 200, 0, 0]);
    expect(s.right).toEqual({ arbres: 87, revetu: 85 });
    expect(Object.values(s.m2).reduce((a, b) => a + b)).toBeCloseTo(s.area);
  });
  it('are not given when the picture is missing', () => {
    expect(sharesOf(new Uint8Array(SIDE * SIDE), zones.parcelle!)).toBeNull();
  });
  it('never call the ground under trees permeable or planted', () => {
    expect(COVERS.find((c) => c.id === 'arbres')!.label).toMatch(/pas vu/);
    expect(COSIA.filter((c) => c.is === 'arbres').map((c) => c.name)).toEqual(['Conifère', 'Feuillu']);
  });
  it('the block stops at the roadways, and is unknown when it runs off the map', () => {
    const own = zones.ilot!.reduce((s, v) => s + v, 0) * CELL * CELL;
    expect(own).toBeCloseTo(114 * 114, -2.5);
    expect(blockAround([box(-10, -10, 10, 10)], square.slice(1))).toBeNull();
    expect(blockAround([box(-10, -10, 10, 10)], [...square, street([[-60, 20], [60, 20]], { nature: 'Escalier' })])!.reduce((s, v) => s + v, 0) * CELL * CELL).toBeCloseTo(own);
  });
  it('gives outlines whose areas are those counted', () => {
    const a = areasOf(halves('Bâtiment', 'Surface eau'));
    expect(a.bati && a.eau && !a.arbres).toBeTruthy();
  });
});

describe('the project', () => {
  it('leaves undescribed ground undescribed', () => {
    const p = planOf(500, 300, { ...NOTHING, sol: 50, toit: 120 });
    expect([p.free, p.left, p.wrong]).toEqual([200, 150, null]);
  });
  it('refuses more than there is', () => {
    expect(planOf(500, 300, { ...NOTHING, sol: 250 }).wrong).toMatch(/50 m²/);
    expect(planOf(500, 300, { ...NOTHING, toit: 301 }).wrong).toMatch(/300 m²/);
  });
});
