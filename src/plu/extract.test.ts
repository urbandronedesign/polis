import { describe, it, expect } from 'vitest';
import { quoteIsGrounded, rulesFromExtraction, windowCharsForCtx, extractionWindows, type ExtractedRule } from './extract';

const REGLEMENT = `
ARTICLE UA 9 - EMPRISE AU SOL
L'emprise au sol des constructions ne peut excéder 50 % de la superficie du terrain.

ARTICLE UA 10 - HAUTEUR MAXIMALE DES CONSTRUCTIONS
La hauteur maximale des constructions est fixée à 12 mètres au faîtage.

ARTICLE UA 13 - ESPACES LIBRES ET PLANTATIONS
20 % au moins de la superficie du terrain doit être traité en pleine terre.
`;

describe('quote grounding', () => {
  it('accepts a verbatim quote present in the text', () => {
    expect(quoteIsGrounded('la hauteur maximale des constructions est fixée à 12 mètres', REGLEMENT)).toBe(true);
  });

  it('is tolerant of whitespace and accents', () => {
    expect(quoteIsGrounded('EMPRISE AU SOL des   constructions ne peut exceder 50 %', REGLEMENT)).toBe(true);
  });

  it('rejects a fabricated quote not in the text', () => {
    expect(quoteIsGrounded('la hauteur maximale est fixée à 25 mètres', REGLEMENT)).toBe(false);
  });

  it('rejects a too-short quote', () => {
    expect(quoteIsGrounded('12 m', REGLEMENT)).toBe(false);
  });
});

describe('adaptive windowing by context size', () => {
  it('CPU context (4096) → modest windows', () => {
    expect(windowCharsForCtx(4096)).toBeGreaterThan(8000);
    expect(windowCharsForCtx(4096)).toBeLessThan(12000);
  });
  it('GPU context (32768) → whole-chapter windows', () => {
    expect(windowCharsForCtx(32768)).toBeGreaterThan(100000);
  });
  it('a 93k chapter fits one window at 32768 ctx, many at 4096', () => {
    const chapter = 'x'.repeat(93000);
    expect(extractionWindows(chapter, windowCharsForCtx(32768)).length).toBe(1);
    expect(extractionWindows(chapter, windowCharsForCtx(4096)).length).toBeGreaterThan(8);
  });
});

describe('rulesFromExtraction', () => {
  it('keeps grounded rules and drops ungrounded ones', () => {
    const extracted: ExtractedRule[] = [
      { key: 'ces', value: 0.5, quote: "L'emprise au sol des constructions ne peut excéder 50 %", article: 'UA 9', page: 12 },
      { key: 'hauteur_max_m', value: 12, quote: 'La hauteur maximale des constructions est fixée à 12 mètres', article: 'UA 10' },
      // hallucinated — quote absent from the règlement
      { key: 'sdp_max_m2', value: 3000, quote: 'La surface de plancher maximale est de 3000 m²', article: 'UA 14' },
    ];
    const rules = rulesFromExtraction(extracted, REGLEMENT, { documentTitle: 'PLU UA' });
    const byKey = Object.fromEntries(rules.map((r) => [r.key, r]));

    expect(byKey.ces.provenance).toBe('confirmed');
    expect(byKey.ces.value).toBe(0.5);
    expect(byKey.hauteur_max_m.value).toBe(12);
    // hallucinated rule was never grounded → stays not determined
    expect(byKey.sdp_max_m2.provenance).toBe('undetermined');
    expect(byKey.sdp_max_m2.value).toBeNull();
    // nothing is auto-confirmed — the user must still accept each rule
    expect(byKey.ces.confirmed).toBe(false);
  });

  it('normalises key aliases and coerces numeric string values', () => {
    const extracted: ExtractedRule[] = [
      // model used "hauteur" instead of "hauteur_max_m", value as a string with unit
      { key: 'hauteur', value: '12 mètres', quote: 'La hauteur maximale des constructions est fixée à 12 mètres', article: 'UA 10' },
    ];
    const rules = rulesFromExtraction(extracted, REGLEMENT);
    const h = rules.find((r) => r.key === 'hauteur_max_m')!;
    expect(h.provenance).toBe('confirmed');
    expect(h.value).toBe(12);
  });

  it('drops placeholder values ("nombre") that a constrained model may emit', () => {
    const extracted: ExtractedRule[] = [
      { key: 'hauteur_max_m', value: 'nombre', quote: 'La hauteur maximale des constructions est fixée à 12 mètres', article: 'UA 10' },
    ];
    const rules = rulesFromExtraction(extracted, REGLEMENT);
    expect(rules.find((r) => r.key === 'hauteur_max_m')!.provenance).toBe('undetermined');
  });

  it('finds the article itself when the model gives none, still to be confirmed (Tier B)', () => {
    const extracted: ExtractedRule[] = [
      { key: 'hauteur_max_m', value: 12, quote: 'La hauteur maximale des constructions est fixée à 12 mètres' },
    ];
    const rules = rulesFromExtraction(extracted, REGLEMENT);
    const h = rules.find((r) => r.key === 'hauteur_max_m')!;
    expect(h.citation?.article).toBe('UA 10');
    expect(h.confirmed).toBe(false);
  });
});
