import { describe, it, expect } from 'vitest';
import { crownRadius, filetText, parisCalculations, selcMin, wallHeight } from './parisRules';
import { readDefinitions } from './definitions';
import type { ParisPlan } from '../data/parisHeights';

const plan = (p: Partial<ParisPlan> = {}): ParisPlan => ({
  facts: [], plafonds: [31], filets: [], hmc: false, ecm: false, moderne: false, sectors: [], greenShare: 0, ...p,
});
const filet = (haut: string, cour: string) => ({ haut, cour, lengthM: 10, line: [] });

describe('Paris UG formulas', () => {
  it('H = P + 25 % P, rounded up to the decimetre, max 28 m', () => {
    expect(wallHeight(12)).toBe(15);
    expect(wallHeight(12.1)).toBe(15.2); // 15.125
    expect(wallHeight(40)).toBe(28);
  });
  it('r = 25 % P between 3 and 7 m', () => {
    expect([8, 12, 14.1, 20, 40].map(crownRadius)).toEqual([3, 3, 3.6, 5, 7]);
  });
  it('free space table, both sectors and every threshold', () => {
    expect(selcMin(149, false)).toBeNull();
    expect(selcMin(150, false)).toBe(29);
    expect(selcMin(999, false)).toBe(250);
    expect(selcMin(1000, false)).toBe(250);
    expect(selcMin(3500, false)).toBe(1925);
    expect(selcMin(500, true)).toBe(140);
    expect(selcMin(1000, true)).toBe(300);
    expect(selcMin(4000, true)).toBe(2400);
  });
  it('never invents a street width or an existing façade height', () => {
    expect(parisCalculations('UG', 500, plan(), null)[0].value).toBeNull();
    expect(parisCalculations('UG', 500, plan({ filets: [filet('M', 'X')] }), 12)[0].value).toBeNull();
    expect(parisCalculations('UG', 500, plan({ filets: [filet('N', 'X')] }), null)[0].value).toBeNull();
  });
  it('a filet replaces the street formula', () => {
    const c = parisCalculations('UG', 500, plan({ filets: [filet('N', 'X')] }), 12);
    expect(c[0].value).toBe('verticale 20 m, sommet 23 m');
    expect(parisCalculations('UG', 500, plan({ filets: [filet('V', 'P')] }), null)[0].value).toBe('verticale 10 m, sommet 10 m');
    expect(parisCalculations('UG', 500, plan(), 12)[0].value).toBe('verticale 15 m, sommet 18 m');
  });
  it('refuses when an exception may apply', () => {
    for (const p of [{ hmc: true }, { ecm: true }, { moderne: true }, { sectors: [{ name: 'Hébert', articles: 'UG.3.2.4' }] }]) {
      expect(parisCalculations('UG', 500, plan(p), 12)[0].value).toBeNull();
    }
    expect(parisCalculations('UG', 500, plan({ greenShare: 0.4 }), 12)[1].value).toBeNull();
    expect(parisCalculations('UV', 500, plan(), 12)).toEqual([]);
  });
  it('unknown codes go back to the plan', () => {
    expect(filetText({ haut: 'Z', cour: 'X' })).toContain('à lire au plan');
  });
});

describe('general provisions', () => {
  it('quotes a definition, without the next entry or the page header', () => {
    const t = 'x\fRÈGLEMENT TOME 1 DISPOSITIONS GÉNÉRALES\nPLU DE PARIS 34 / 250 DÉCEMBRE 2025\n' +
      'Prospect (UG.2.1.6, UG.3.1.2, UG.3.1.3, UGSU.3.2)\nEn chaque point du périmètre de construction, le prospect désigne la mesure de\n' +
      'l’horizontale perpendiculaire au périmètre en ce point.\n(voir figure 6)\nPleine terre\nVoir « Espaces de pleine terre »\n';
    const d = readDefinitions(t);
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ term: 'Prospect', page: 2 });
    expect(d[0].text.endsWith('(voir figure 6)')).toBe(true);
  });
});
