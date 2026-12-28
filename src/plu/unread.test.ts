import { expect, it } from 'vitest';
import { blankRuleSet } from './catalog';
import type { ParcelDossier } from './fetch';
import { readChapter } from './readings';
import { notReadYet } from './unread';

const at = (over: object = {}) => ({ parcel: { id: '75111000BL0012' }, tierA: { gpuDocId: 'x', isRnu: false, documentType: 'PLU' }, rules: blankRuleSet(), ...over }) as unknown as ParcelDossier;

it('is unread until the règlement was looked at', () => {
  expect(notReadYet(at())).toBe(true);
  expect(notReadYet(at({ rules: blankRuleSet().map((r, i) => (i ? r : { ...r, readings: [{ key: r.key, kind: 'a_lire', quote: 'q', article: 'UA 1' }] })) }))).toBe(false);
  expect(notReadYet(at({ tierA: { isRnu: false, documentType: 'PLU' } }))).toBe(false); // no document to read
});

const parking = (line: string) => readChapter(`ARTICLE UA 12 - Stationnement des véhicules\n${line}\nNon réglementé.\n`, 'UA').readings.filter((r) => r.key === 'stationnement_per_logement').map((r) => r.kind);
it('« Non réglementé » for shops is not said of housing', () => {
  expect(parking('Constructions à destination de commerce et de bureaux :')).not.toContain('non_reglemente');
  expect(parking('Constructions à destination d’habitation :')).toContain('non_reglemente');
});
