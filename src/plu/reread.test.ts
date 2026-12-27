import { describe, expect, it } from 'vitest';
import { choicesOf, forZone, withChoices } from '../kb/choices';
import { reviewText } from '../ui/render';
import { checkRetained, restoreRules, WAITS_WHY } from './reread';
import type { ParcelDossier } from './fetch';
import { toFeasibilityPluRules } from './trust';
import { READER_VERSION, type Reading } from './readings';
import type { PluRule } from './rules';

const read = (value: number, more: Partial<Reading> = {}): Reading => ({ key: 'hauteur_max_m', kind: 'value', value, quote: `texte ${value}`, article: 'UB 10', page: 9, ...more });
const retained = (value: number, readings: Reading[], more: Partial<PluRule> = {}): PluRule => ({
  key: 'hauteur_max_m', label: 'Hauteur', tier: 'B', value, provenance: 'confirmed', confirmed: true, citation: { quote: `texte ${value}`, article: 'UB 10', page: 3 }, readings, ...more,
});
const CHAPTER = 'UB 10 texte 0.4 puis texte 9 puis texte 14 puis texte 15';

describe('a retained value, set against the official chapter of its zone', () => {
  const no = (r: PluRule[]) => r[0].value === null && r[0].review?.why;
  it('is withdrawn when the reader no longer offers it, and says which', () => {
    const [r] = checkRetained([retained(0.4, [read(0.4)])], [read(15)], CHAPTER);
    expect(r).toMatchObject({ value: null, confirmed: false, provenance: 'undetermined', review: { value: 0.4, article: 'UB 10' } });
    expect(no(checkRetained([retained(0.4, [])], [read(15)], CHAPTER))).toContain('plus lu'); // its old reading is gone: its page tells it came from the reader
  });
  it('is withdrawn when it is now known to be for another sector, but not when kept knowing that', () => {
    const now = [read(14, { otherSector: true })];
    expect(no(checkRetained([retained(14, [read(14)])], now, CHAPTER))).toContain('autre secteur');
    expect(no(checkRetained([retained(14, [read(14, { otherSector: true })])], now, CHAPTER))).toContain('autre secteur'); // never ticked
    expect(checkRetained([retained(14, [], { special: true })], now, CHAPTER)[0]).toMatchObject({ value: 14, special: true });
  });
  it('takes its quote, page and link from the official text', () => {
    const [r] = checkRetained([retained(15, [read(15)])], [read(15, { page: 97 })], CHAPTER, { url: 'https://official/r.pdf' });
    expect(r).toMatchObject({ confirmed: true, value: 15, citation: { quote: 'texte 15', page: 97, url: 'https://official/r.pdf' } });
  });
  it('is withdrawn when the figure is now read in other words, but not when its passage is only cut elsewhere', () => {
    const now = (quote: string) => [read(15, { quote })];
    expect(no(checkRetained([retained(15, [], { citation: { quote: 'puis texte 14', article: 'UB 10', page: 9 } })], now('texte 15'), CHAPTER))).toContain('autre passage');
    expect(checkRetained([retained(15, [])], now('puis texte 15'), CHAPTER)[0]).toMatchObject({ value: 15, citation: { quote: 'puis texte 15' } });
  });
  it('is withdrawn when its quote is not in the chapter, even with the right figure and article', () => {
    const blog = { citation: { quote: 'un blog dit texte 15', article: 'UB 10', page: 3 } };
    expect(no(checkRetained([retained(15, [read(15, { quote: 'un blog dit texte 15' })], blog)], [read(15)], CHAPTER))).toContain('n’est pas dans le chapitre');
    expect(no(checkRetained([retained(45, [])], [read(15)], CHAPTER))).toContain('n’est pas dans le chapitre');
  });
  it('without a reading that offers its figure, is withdrawn, even in official words that hold it (from the former local model)', () => {
    const model = (value: number, quote: string) => retained(value, [], { citation: { quote, article: 'UB 10' } });
    expect(no(checkRetained([model(9, 'puis texte 9')], [read(15)], CHAPTER))).toContain('plus lu');
    expect(no(checkRetained([model(14, 'puis texte 14')], [read(14, { otherSector: true })], CHAPTER))).toContain('autre secteur');
  });
});

describe('a value kept in Nantes or Paris, without the official text', () => {
  const FULL = `Sommaire\fDISPOSITIONS APPLICABLES À LA ZONE UA\nARTICLE UA 10 - HAUTEUR MAXIMALE DES CONSTRUCTIONS\nLa hauteur maximale des constructions est fixée à 12 mètres au faîtage.\n${'Texte du règlement. '.repeat(60)}\fSuite du chapitre.`;
  const at = (insee: string) => ({ parcel: { id: `${insee} AB 0001`, codeInsee: insee }, tierA: { documentType: 'PLU', zoneCode: 'UA', partition: 'DU', citation: { url: 'https://official/r.pdf' } } }) as unknown as ParcelDossier;
  const rule = (value: number, quote = `La hauteur maximale des constructions est fixée à ${value} mètres au faîtage.`): PluRule => {
    const citation = { quote, article: 'UA 10', page: 2, url: 'https://official/r.pdf' };
    return { ...retained(value, []), citation, readings: [{ key: 'hauteur_max_m', kind: 'value', value, quote, article: 'UA 10', page: 2 }] };
  };
  it('waits, unused, whatever the version of the reader; it is not lost, and returns when its quote is found', () => {
    for (const insee of ['44109', '75111']) for (const version of [undefined, READER_VERSION]) {
      const { rules } = restoreRules(at(insee), [rule(12)], version, undefined);
      expect(rules[0]).toMatchObject({ value: null, confirmed: false, review: { value: 12, why: WAITS_WHY } });
      expect(rules[0].readings).toBeUndefined(); // nothing to retain from an unknown text
      expect(toFeasibilityPluRules(rules)).toEqual({});
      expect(reviewText(rules[0])).toContain('Cliquez « Récupérer via le GPU » : Polis vérifiera vos règles retenues.');
      // Stored while it waits, then opened with the text.
      const stored = withChoices(forZone(rules), choicesOf(rules));
      expect(restoreRules(at(insee), stored, version, FULL).rules[0]).toMatchObject({ value: 12, confirmed: true, citation: { page: 2 }, review: undefined });
    }
  });
  it('a figure that is not in the official text never returns', () => {
    for (const kept of [rule(45), rule(12, 'Un blog dit que la hauteur est de 12 mètres.')]) {
      const { rules } = restoreRules(at('44109'), restoreRules(at('44109'), [kept], READER_VERSION, undefined).rules, READER_VERSION, FULL);
      expect(rules[0]).toMatchObject({ value: null, confirmed: false });
      expect(rules[0].review!.why).not.toBe(WAITS_WHY);
      expect(rules[0].readings!.map((r) => r.value)).toEqual([12]);
    }
  });
  it('another parcel of the zone gets it back unconfirmed', () => {
    const { rules } = restoreRules(at('44109'), [rule(12)], READER_VERSION, undefined);
    expect(restoreRules(at('44109'), forZone(rules), READER_VERSION, FULL).rules[0]).toMatchObject({ value: 12, confirmed: false });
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
  it('in the Marais it waits for the text, as in Paris', () => {
    expect(restoreRules(at('PSMV', '75104 AB 0001'), kept, READER_VERSION, undefined).rules[0].review!.why).toBe(WAITS_WHY);
  });
});
