import { describe, it, expect } from 'vitest';
import { filetFacts, heightFacts, parisParcelKey, parisPlan, toWkt, ecmFact, withoutTwins } from './parisHeights';
import type { PlanFact } from './parisHeights';
import { planText } from '../plu/planText';
import { besideRules } from '../plu/trust';

describe('Paris plan heights', () => {
  it('lists every ceiling touching the parcel, and the HMC reference level', () => {
    const f = heightFacts([{ hauteur: 31 }, { hauteur: 25 }, { hauteur: 31 }], [{ hmc: 'NGF', ht_hmc: 85 }]);
    expect(f.map((x) => x.value)).toEqual(['25 m / 31 m', '85 m NGF']);
  });
  it('says so when no ceiling is found', () => {
    expect(heightFacts([], [])[0].value).toContain('aucun plafond');
  });
  it('writes every height found beside the rule, never an absent one (75109 AE 0084: ceiling 25 m and 3 m on an emprise)', () => {
    const gpu = [{ key: 'hauteur_max_m' as const, text: 'Hauteur plafond' }, { key: 'hauteur_max_m' as const, text: 'Hauteur maximale des constructions-85.0NGF' }];
    const said = (facts: PlanFact[]) => planText(besideRules(withoutTwins(gpu, facts), facts), 'hauteur_max_m')!;
    const t = said([...heightFacts([{ hauteur: 25 }], []), ecmFact([{ emprise: 0, hauteur: 3 }])]);
    expect(t).toContain('Plafond des hauteurs : 25 m');
    expect(t).toContain('« 3 m »');
    expect(t).not.toContain('Hauteur plafond');
    expect(t).toContain('85.0NGF'); // the city gave no HMC here: the GPU's stays
    expect(said(heightFacts([{ hauteur: 31 }], [{ hmc: 'NGF', ht_hmc: 85 }])).match(/85/g)).toHaveLength(1);
    expect(said(heightFacts([], []))).toContain('Hauteur plafond');
    expect(said(heightFacts([], []))).not.toContain('aucun plafond');
  });
  it('does nothing outside Paris', async () => {
    expect(await parisPlan({ id: 'x', section: 'A', numero: '1', codeInsee: '69383', contenanceM2: 1, geometry: { type: 'Polygon', coordinates: [] } })).toBeNull();
  });
  it('builds the City parcel key from the cadastre id', () => {
    expect(parisParcelKey('75111000BL0057')).toBe('11-BL-0057');
    expect(parisParcelKey('69383000BL0057')).toBeNull();
  });
  it('groups filets and says when there is none', () => {
    const f = filetFacts([{ haut: 'N', cour: 'X', lengthM: 10 }, { haut: 'N', cour: 'X', lengthM: 6 }]);
    expect(f).toHaveLength(1);
    expect(f[0].value).toContain('verticale 20 m');
    expect(f[0].value).toContain('16 m');
    expect(filetFacts([])[0].value).toContain('aucun filet');
  });
  it('writes WKT', () => {
    expect(toWkt({ type: 'Polygon', coordinates: [[[1, 2], [3, 4], [1, 2]]] })).toBe('POLYGON((1 2,3 4,1 2))');
  });
});

describe('emprises constructibles maximales', () => {
  it('quote their height, and never read 0 as a height (75115 AJ 0087: 3 m)', () => {
    expect(ecmFact([{ emprise: 0, hauteur: 3 }]).value).toMatch(/^1 emprise sur la parcelle : hauteur maximale inscrite au plan « 3 m »\. .*UG\.3\.2\.7, p\. 81/);
    const both = ecmFact([{ emprise: 50, hauteur: 0 }, { emprise: 0, hauteur: 13.5 }]).value;
    expect(both).toContain('« 13,5 m » ; hauteur non inscrite dans les données (1 emprise) ; emprise au sol maximale inscrite « 50 % »');
    expect(both).not.toMatch(/\b0 (m|%)/);
    expect(ecmFact([{ emprise: 0, hauteur: 0 }]).beside).toEqual(['hauteur_max_m']);
  });
});
