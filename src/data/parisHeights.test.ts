import { describe, it, expect } from 'vitest';
import { filetFacts, heightFacts, parisParcelKey, parisPlan, toWkt } from './parisHeights';

describe('Paris plan heights', () => {
  it('lists every ceiling touching the parcel, and the HMC reference level', () => {
    const f = heightFacts([{ hauteur: 31 }, { hauteur: 25 }, { hauteur: 31 }], [{ hmc: 'NGF', ht_hmc: 85 }]);
    expect(f.map((x) => x.value)).toEqual(['25 m / 31 m', '85 m NGF']);
  });
  it('says so when no ceiling is found', () => {
    expect(heightFacts([], [])[0].value).toContain('aucun plafond');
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
