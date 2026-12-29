import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import type { Ground } from '../site3d';
import { grade, plotOf } from './grade';
import { RULES, SOIL_IDS } from './part';
import { both } from './risks';
import { atLimit, bankHeights, checks, held, kindOf, LIMITS_OF, SOILS, SOURCES, type Known, type SiteRisks } from './rules';

const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const flat = plotOf(ground(() => 100), [box(-40, -40, 80, 80)])!;
const house = [box(-5, -5, 10, 10)];
const none: Known = { is: 'hors', text: 'rien' };
const quiet: SiteRisks = { clay: { is: 'non-couvert', text: 'rien' }, caves: none, flood: none, water: none };
const of = (list: ReturnType<typeof checks>) => Object.fromEntries(list.map((c) => [c.id, c.result]));

describe('limits and their sources', () => {
  it('each one names a source; what was not read is a hypothesis', () => {
    for (const s of Object.values(SOURCES)) {
      expect(s.name.length).toBeGreaterThan(10);
      expect(s.on).toMatch(/^\d{4}-\d\d-\d\d$/);
      if (s.read) expect(s.url).toMatch(/^https:/);
      else expect(kindOf(s)).toBe('hypothèse');
    }
    for (const l of [...Object.values(LIMITS_OF), ...SOIL_IDS.map((s) => SOILS[s].bank)]) {
      expect(Object.values(SOURCES)).toContain(l.source);
      expect(l.value).toBeGreaterThan(0);
    }
  });
  it('the soil holds the banks back, never the other way', () => {
    expect(held(RULES, undefined)).toBe(RULES);
    expect(held({ margin: 1, fill: 0.5, cut: 0.5 }, 'argile')).toEqual({ margin: 1, fill: 3, cut: 3 });
    // Fill above rock is loose earth.
    expect(held({ margin: 1, fill: 0.5, cut: 0.5 }, 'rocher')).toEqual({ margin: 1, fill: 1.5, cut: 1 });
    const gentle = { margin: 1, fill: 5, cut: 4 };
    expect(held(gentle, 'sable')).toBe(gentle);
  });
});

describe('what is measured', () => {
  it('a bank is as high as the platform is far from the natural ground', () => {
    for (const [level, side, other] of [[96.7, 'cut', 'fill'], [102.9, 'fill', 'cut']] as const) for (const r of [RULES, { margin: 1.3, fill: 1.5, cut: 1 }]) {
      const got = bankHeights(grade(flat, house, level, r)!, r);
      expect(got[side].high).toBeCloseTo(Math.abs(level - 100), 1);
      // The ring is put on the last corner that counts, near the top.
      expect(Math.abs(got[side].at!.z - 100)).toBeLessThan(0.7);
      expect(got[other].high).toBe(0);
    }
  });
  it('on a slope, the bank dug is above the building and the one brought below', () => {
    const r = { margin: 0, fill: 2, cut: 2 };
    const got = bankHeights(grade(plotOf(ground((x) => 100 + 0.1 * x), [box(-40, -40, 80, 80)])!, house, 100, r)!, r);
    // Up: 0.5 e = 0.5 + 0.1 e, so e = 1.25 and 0.625 m, of which the last few centimetres of earth are not counted; the same below.
    for (const h of [got.cut.high, got.fill.high]) expect(Math.abs(h - 0.6)).toBeLessThan(0.08);
    expect(got.cut.at!.p[0]).toBeGreaterThan(5);
    expect(got.fill.at!.p[0]).toBeLessThan(-5);
  });
  it('earth moved far from the building is measured by itself, and ground only smoothed is no bank', () => {
    // A terrace at 108 m, 25 m from the house: the bank only shaves its edge.
    const far = plotOf(ground((x) => (x >= 25 ? 108 : 100)), [box(-40, -40, 80, 80)])!;
    expect(bankHeights(grade(far, house, 100, RULES)!, RULES).cut.high).toBeLessThan(1);
    // A slope as steep as the bank: a few centimetres over a great length.
    const along = plotOf(ground((x) => 100 + 0.5 * Math.max(0, x - 6.9)), [box(-40, -40, 80, 80)])!;
    expect(bankHeights(grade(along, house, 100, RULES)!, RULES).cut.high).toBeLessThan(0.3);
  });
  it('finds what is dug and what is brought along the limit', () => {
    const plot = plotOf(ground(() => 100), [box(-10, -10, 20, 20)])!;
    const at = [box(4, -5, 5, 10)];
    const down = atLimit(grade(plot, at, 97, RULES)!);
    expect(down.dug.high).toBeCloseTo(3, 1);
    expect(down.dug.at!.p[0]).toBeCloseTo(10, 5);
    expect(down.dug.at!.z).toBeCloseTo(100, 3);
    expect(down.brought.length).toBe(0);
    const up = atLimit(grade(plot, at, 102, RULES)!);
    expect(up.brought.high).toBeCloseTo(2, 1);
    expect(up.dug.length).toBe(0);
  });
});

describe('floods', () => {
  it('known to one source is known; silence of one is never « no risk »', () => {
    const k = (is: Known['is']): Known => ({ is, text: is });
    expect(both(k('non-couvert'), k('zone')).is).toBe('zone');
    expect(both(k('zone'), k('fail')).is).toBe('zone');
    expect(both(k('hors'), k('fail')).is).toBe('fail');
    expect(both(k('fail'), k('non-couvert')).is).toBe('fail');
    expect(both(k('hors'), k('non-couvert')).is).toBe('hors');
  });
});

describe('the list', () => {
  const g = grade(flat, house, 98, held(RULES, 'sable'))!;
  const list = (soil: Parameters<typeof checks>[2], risks: SiteRisks | null) => of(checks(g, held(RULES, soil), soil, risks));
  it('says « plausible » only when nothing stands against it', () => {
    expect(list('sable', quiet)).toMatchObject({ cut: 'plausible', high: 'plausible', clay: 'non déterminé', caves: 'non déterminé', flood: 'non déterminé', water: 'non déterminé' });
    for (const s of ['argile', 'marne', 'rocher'] as const) expect(list(s, quiet)).toMatchObject({ cut: 'à justifier', high: 'à justifier' });
    expect(list(undefined, quiet)).toMatchObject({ cut: 'non déterminé', high: 'non déterminé' });
    expect(list('sable', null)).toMatchObject({ cut: 'non déterminé', caves: 'non déterminé' });
    for (const k of ['clay', 'caves', 'flood', 'water'] as const) {
      expect(list('sable', { ...quiet, [k]: { is: 'fail', text: '' } })).toMatchObject({ cut: 'non déterminé', [k]: 'non déterminé' });
      expect(list('sable', { ...quiet, [k]: { is: 'zone', text: 'x', ...(k === 'clay' && { clay: 'fort' }) } })).toMatchObject({ cut: 'à justifier', high: 'à justifier', [k]: 'à justifier' });
    }
    // The decree speaks of medium and high exposure.
    expect(list('sable', { ...quiet, clay: { is: 'zone', text: 'x', clay: 'faible' } })).toMatchObject({ cut: 'plausible', clay: 'non déterminé' });
  });
  it('never has a word for what conforms', () => {
    for (const s of [undefined, ...SOIL_IDS]) for (const c of checks(g, held(RULES, s), s, quiet)) expect(`${c.title} ${c.measure} ${c.why}`).not.toMatch(/conforme|stable\b|DTU/i);
  });
  it('asks for a study above 3 m, whatever the soil', () => {
    const deep = grade(flat, house, 96, held(RULES, 'sable'))!;
    for (const s of [undefined, 'sable'] as const) expect(of(checks(deep, held(RULES, 'sable'), s, quiet)).high).toBe('à justifier');
  });
  it('warns of digging at the neighbour’s as soon as a wall holds the limit', () => {
    const plot = plotOf(ground(() => 100), [box(-10, -10, 20, 20)])!;
    const low = checks(grade(plot, [box(4, -5, 5, 10)], 98, RULES)!, RULES, 'sable', quiet);
    expect(of(low)).toMatchObject({ wall: 'à justifier', dig: 'à justifier' });
    expect(low.find((c) => c.id === 'wall')!.title).toBe('Mur de soutènement');
    expect(checks(grade(plot, [box(4, -5, 5, 10)], 96.5, RULES)!, RULES, 'sable', quiet).find((c) => c.id === 'wall')!.title).toBe('Mur de soutènement haut');
    expect(of(checks(grade(plot, [box(4, -5, 6, 10)], 98, RULES)!, RULES, 'sable', quiet)).against).toBe('à justifier');
    expect(of(checks(grade(plot, [box(4, -5, 5, 10)], 101.5, RULES)!, RULES, 'sable', quiet))).toMatchObject({ raise: 'à justifier' });
  });
});
