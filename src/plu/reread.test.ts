import { describe, expect, it } from 'vitest';
import { checkRetained, rereadZone } from './reread';
import { READER_VERSION, type Reading } from './readings';
import type { PluRule } from './rules';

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
    expect(rereadZone(rules, undefined, undefined, 'UB')).toEqual({ rules, readerVersion: undefined });
    expect(rereadZone(rules, READER_VERSION, 'x', 'UB').rules).toBe(rules);
  });
});
