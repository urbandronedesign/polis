import { describe, expect, it } from 'vitest';
import { checkRetained, rereadZone, restoreRules } from './reread';
import type { ParcelDossier } from './fetch';
import { toFeasibilityPluRules } from './trust';
import { READER_VERSION, type Reading } from './readings';
import type { PluRule } from './rules';

const nantes = { parcel: { codeInsee: '44109' } } as unknown as ParcelDossier;
const read = (value: number, more: Partial<Reading> = {}): Reading => ({ key: 'hauteur_max_m', kind: 'value', value, quote: `texte ${value}`, article: 'UB 10', ...more });
const retained = (value: number, readings: Reading[]): PluRule => ({
  key: 'hauteur_max_m', label: 'Hauteur', tier: 'B', value, provenance: 'confirmed', confirmed: true, citation: { quote: `texte ${value}`, article: 'UB 10' }, readings,
});

describe('values retained from an older reading', () => {
  it('withdraws a value the reader no longer offers, and says which', () => {
    const [r] = checkRetained([retained(0.4, [read(0.4)])], [read(15)]);
    expect(r).toMatchObject({ value: null, confirmed: false, provenance: 'undetermined', review: { value: 0.4, article: 'UB 10' } });
  });
  it('withdraws one now known to be for another sector, but not one retained knowing that', () => {
    const now = [read(14, { otherSector: true })];
    expect(checkRetained([retained(14, [read(14)])], now)[0].value).toBeNull();
    expect(checkRetained([retained(14, [read(14, { otherSector: true })])], now)[0].value).toBe(14);
  });
  it('keeps a value still offered, and one that never came from the reader', () => {
    expect(checkRetained([retained(15, [read(15)])], [read(15)])[0].confirmed).toBe(true);
    expect(checkRetained([retained(9, [])], [read(15)])[0].confirmed).toBe(true);
  });
  it('without the text, or when already current, leaves everything and does not claim to be current', () => {
    const rules = [retained(0.4, [read(0.4)])];
    expect(rereadZone(nantes, rules, undefined, undefined, 'UB')).toEqual({ rules, readerVersion: undefined });
    expect(rereadZone(nantes, rules, READER_VERSION, 'x', 'UB').rules).toBe(rules);
  });
});

describe('a parcel opened again', () => {
  const at = (documentType: string, id = '44109 EO 0071') => ({ parcel: { id, codeInsee: id.startsWith('75') ? '75056' : '44109' }, tierA: { documentType, zoneCode: 'US' } }) as unknown as ParcelDossier;
  const kept: PluRule[] = [retained(12, [read(12)]), { ...retained(9, []), key: 'recul_voie_m' }];
  it('in a PSMV, a value confirmed before no longer counts: with or without the text, at any version of the reader', () => {
    for (const version of [undefined, 5, READER_VERSION]) for (const text of [undefined, 'x']) {
      const { rules } = restoreRules(at('PSMV'), kept, version, text);
      expect(rules.map((r) => [r.value, r.confirmed, r.readings, r.review?.value])).toEqual([[null, false, undefined, 12], [null, false, undefined, 9]]);
      expect(toFeasibilityPluRules(rules)).toEqual(toFeasibilityPluRules([]));
    }
    expect(kept[0].value).toBe(12); // what is stored is not touched
  });
  it('elsewhere, and in the Marais, it stays', () => {
    expect(restoreRules(at('PLUi'), kept, READER_VERSION, undefined).rules).toBe(kept);
    expect(restoreRules(at('PSMV', '75104 AB 0001'), kept, READER_VERSION, undefined).rules).toBe(kept);
  });
});
