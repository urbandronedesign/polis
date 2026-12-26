import { describe, it, expect } from 'vitest';
import { readChapter, retainReading, withReadings, type Reading } from './readings';
import { articlesForZone, splitArticles } from './articles';
import { findZoneChapter } from '../kb/chunk';
import { coerceValue, valueInQuote } from './extract';
import { pageItemsToText, joinPages, pageAt } from './pdfText';
import { blankRuleSet } from './catalog';
import { isUsableForLogic } from './rules';

// Excerpts copied from the published règlements (pdf.js text, line breaks kept).
const ANGERS_UA = `ARTICLE UA 6 EMPRISE AU SOL DES CONSTRUCTIONS
Article non réglementé.
ARTICLE UA 7 HAUTEUR MAXIMALE DES CONSTRUCTIONS
ARTICLE UA 7.3 : Au-delà de la bande E* :
Les constructions doivent en tout point respecter les hauteurs définies par le document
graphique 5.2.3 « plan des hauteurs ».
ARTICLE UA 9 OBLIGATIONS IMPOSÉES EN MATIÈRE D’ESPACES LIBRES ET
DE PLANTATIONS
Dans le secteur indicé « p » :
- Une surface minimale d’espaces libres* doit être réservée à hauteur de 50% de la
surface totale de l’unité foncière* classée dans la zone ;
- Une surface minimale de pleine terre* doit être réservée à hauteur de 30%
de la surface totale de l’unité foncière.
ARTICLE UA 13 OBLIGATIONS IMPOSÉES EN MATIÈRE D’AIRES DE
STATIONNEMENT
Les obligations en matière de stationnement sont fixées dans les dispositions générales
(titre II, chapitre 5).`;

const BAYONNE_UB = `UB 7 - IMPLANTATIONS DES CONSTRUCTIONS PAR RAPPORT AUX LIMITES SÉPARATIVES
7.1. Règle générale
Secteur UBf : Toute construction doit être implantée à, au moins, 3m des limites séparatives
(modifié le 22 juillet 2011)
UB 9 - EMPRISE AU SOL
9.2. Règles générales
Zone UB (sauf UBc, UBe et UBg):
Le coefficient d’emprise au sol ne doit pas dépasser 0,4.
Dans le secteur à plan de masse « site Paul Pras », le coefficient d’emprise au sol n’est pas
réglementé.
Secteurs UBc, UBe et UBg : non réglementé
UBp 9 - EMPRISE AU SOL
Le coefficient d’emprise au sol ne doit pas dépasser 0,6.`;

const LYON_URM1 = `2.2 - Implantation des constructions par rapport aux limites séparatives
Le retrait* est au moins égal au tiers de la hauteur de façade* de la construction
(R ≥ Hf/3), avec un minimum de 4 mètres, sans toutefois qu’il puisse être exigé un
retrait* supérieur à 12 mètres.
2.4 - Emprise au sol des constructions
2.4.1 - Règle générale
a. L'emprise au sol* des constructions n'est pas réglementée.
2.5 - Hauteur des constructions
2.5.1.1 – La hauteur de façade des constructions
bande de constructibilité secondaire
URm1 Hauteur graphique
URm1a 22 mètres 16 mètres
URm1b 19 mètres 13 mètres`;

const pick = (rs: Reading[], key: string) => rs.filter((r) => r.key === key && !r.otherSector);
const vals = (rs: Reading[], key: string) => pick(rs, key).filter((r) => r.kind === 'value').map((r) => r.value);

describe('readChapter on real règlements', () => {
  it('Angers UA: not regulated / on the plan / general provisions are answers, not numbers', () => {
    const { readings } = readChapter(ANGERS_UA, 'UA');
    expect(pick(readings, 'ces').map((r) => r.kind)).toEqual(['non_reglemente']);
    expect(pick(readings, 'hauteur_max_m').map((r) => r.kind)).toContain('plan');
    expect(vals(readings, 'hauteur_max_m')).toEqual([]);
    expect(pick(readings, 'stationnement_per_logement').map((r) => r.kind)).toEqual(['renvoi']);
  });

  it('never offers "espaces libres" as pleine terre', () => {
    expect(vals(readChapter(ANGERS_UA, 'UA').readings, 'pleine_terre_pct')).toEqual([0.3]);
  });

  it('Bayonne UB: 0.4 applies to UB; neither UBp’s 0.6 nor UBf’s 3 m does', () => {
    const { readings } = readChapter(BAYONNE_UB, 'UB');
    expect(vals(readings, 'ces')).toEqual([0.4]);
    expect(pick(readings, 'ces').map((r) => r.kind)).toEqual(['value']); // not the Paul Pras site's "non réglementé"
    expect(readings.some((r) => r.value === 0.6)).toBe(false);
    expect(vals(readings, 'retrait_limites_m')).toEqual([]);
  });

  it('Bayonne UBc: excluded by "(sauf UBc…)", so 0.4 is not offered as its rule', () => {
    const { readings } = readChapter(BAYONNE_UB, 'UBc');
    expect(vals(readings, 'ces')).toEqual([]);
    expect(pick(readings, 'ces').map((r) => r.kind)).toEqual(['non_reglemente']);
  });

  it('Lyon: URm1 is on the plan, URm1a is 22 / 16 m; setback stays a formula', () => {
    expect(vals(readChapter(LYON_URM1, 'URm1').readings, 'hauteur_max_m')).toEqual([]);
    const a = readChapter(LYON_URM1, 'URm1a').readings;
    expect(vals(a, 'hauteur_max_m')).toEqual([22, 16]);
    expect(pick(a, 'retrait_limites_m').map((r) => r.kind)).toEqual(['formula']);
    expect(pick(a, 'ces').map((r) => r.kind)).toEqual(['non_reglemente']);
  });

  it('every quote is an exact slice of the source', () => {
    for (const [t, z] of [[ANGERS_UA, 'UA'], [BAYONNE_UB, 'UB'], [LYON_URM1, 'URm1']]) {
      for (const r of readChapter(t, z).readings) expect(t).toContain(r.quote);
    }
  });
});

describe('retaining a reading', () => {
  it('nothing is usable until the user retains a value, then it is cited', () => {
    const rules = withReadings(blankRuleSet(), readChapter(BAYONNE_UB, 'UB').readings);
    const ces = rules.find((r) => r.key === 'ces')!;
    expect(isUsableForLogic(ces)).toBe(false);
    const kept = retainReading(ces, ces.readings!.findIndex((r) => r.value === 0.4));
    expect(isUsableForLogic(kept)).toBe(true);
    expect(kept.citation?.article).toBe('9.2');
  });
  it('a "non réglementé" reading cannot become a number', () => {
    const rules = withReadings(blankRuleSet(), readChapter(ANGERS_UA, 'UA').readings);
    expect(retainReading(rules.find((r) => r.key === 'ces')!, 0).value).toBeNull();
  });
});

describe('zone navigation', () => {
  it('finds a zone by its running page header and reports the PDF page', () => {
    const pg = (z: string, body: string) => `REGLEMENT – PARTIE II Zone ${z}\n${body}`;
    const doc = joinPages(['SOMMAIRE\nZone URm1 p. 3', pg('UCe 4', 'x'), pg('URm 1', 'un'), pg('URm 1', 'deux'), pg('URm 1', 'trois'), pg('URm 2', 'autre')]);
    const c = findZoneChapter(doc, 'URm1');
    expect(c).toMatchObject({ whole: false, matchedCode: 'URm1', firstPage: 3 });
    expect(c.text).toContain('trois');
    expect(c.text).not.toContain('autre');
  });
  it('wrapped body text starting with "zone UC…" does not end the chapter', () => {
    const c = findZoneChapter('DISPOSITIONS APPLICABLES A LA ZONE UA\nen limite de la\nzone UC sont admises\nsuite\nDISPOSITIONS APPLICABLES A LA ZONE UC\nfin', 'UA');
    expect(c.text).toContain('suite');
    expect(c.text).not.toContain('fin');
  });
  it('drops articles of a different zone in the same chapter', () => {
    expect(articlesForZone(splitArticles(BAYONNE_UB), 'UB').some((a) => /p/i.test(a.ref))).toBe(false);
  });
  it('keeps lines and pages from PDF items', () => {
    const t = joinPages([pageItemsToText([{ str: 'a', hasEOL: true }, { str: 'b' }]), 'c']);
    expect(t).toBe('a\nb\fc');
    expect(pageAt(t, t.indexOf('c'))).toBe(2);
  });
});

describe('AI values are never misread', () => {
  it('coerces only a single unambiguous number', () => {
    expect(coerceValue('retrait_limites_m', 'L = H/2 minimum 3 m')).toBeNull();
    expect(coerceValue('niveaux_max', 'R+3')).toBe(4);
    expect(coerceValue('stationnement_per_logement', '1 place pour 60 m²')).toBeNull();
    expect(coerceValue('ces', '60 %')).toBe(0.6);
    expect(coerceValue('hauteur_max_m', '12 mètres')).toBe(12);
  });
  it('requires the number to be printed in its own quote', () => {
    expect(valueInQuote('hauteur_max_m', 15, 'hauteur maximale de 12 mètres')).toBe(false);
    expect(valueInQuote('ces', 0.5, 'ne peut excéder 50 %')).toBe(true);
  });
});

// PLU de Paris (UG) and PSMV du Marais (US), same source as above.
const PARIS_UG = `UG.3 IMPLANTATION, HAUTEUR ET VOLUMÉTRIE DES CONSTRUCTIONS
UG.3.1.2 Implantation des constructions par rapport aux limites séparatives*
1° Dispositions générales
implanté à une distance minimale de 6 mètres par rapport à la limite séparative*.
UG.3.2 Hauteur et volumétrie des constructions
UG.3.2.1 Limitation générale des hauteurs
 sur les terrains* dont la superficie est supérieure à 4 000 mètres carrés ;
UG.3.2.2 Terrains* concernés par une Hauteur maximale des constructions
1° Dispositions générales
Les documents graphiques du règlement indiquent des prescriptions de HMC.
2° Dispositions particulières applicables dans certains secteurs
En bordure de l’esplanade, une verticale de hauteur égale à 15 mètres.
UG.3.2.4 Gabarit-enveloppe* en bordure de voie*
a - d’une verticale de hauteur H définie par l’expression H = P + (25 % x P), avec un maximum de 28 mètres ;
UG.4.1.1 Surface des espaces libres de construction*
SELC min = (ST × 0,26) - 10 SELC min = (ST × 0,32) - 20
UG.4.1.3 Caractéristiques des espaces végétalisés et des plantations
Type de sujet Distance minimale : non réglementé`;

describe('Paris', () => {
  it('finds UG and not UGSU by the "(UG)" page header', () => {
    const pg = (h: string) => `RÈGLEMENT TOME 1 ${h}\nPLU DE PARIS`;
    const doc = joinPages(['SOMMAIRE', ...Array(3).fill(pg('ZONE URBAINE GÉNÉRALE (UG)')), ...Array(4).fill(pg('ZONE URBAINE DE GRANDS SERVICES URBAINS (UGSU)'))]);
    const c = findZoneChapter(doc, 'UG');
    expect(c).toMatchObject({ whole: false, matchedCode: 'UG', firstPage: 2 });
    expect(c.text).not.toContain('UGSU');
  });
  it('reads areas, formulas and special sectors without inventing a height', () => {
    const { readings } = readChapter(PARIS_UG, 'UG');
    expect(vals(readings, 'hauteur_max_m')).toEqual([]); // 4 000 m² is no height; 15 m is one sector; 28 m caps a formula
    expect(pick(readings, 'hauteur_max_m').map((r) => r.kind)).toEqual(expect.arrayContaining(['plan', 'formula']));
    expect(vals(readings, 'retrait_limites_m')).toEqual([6]);
    expect(pick(readings, 'pleine_terre_pct').map((r) => r.kind)).toEqual(['formula']);
  });
  it('Marais: starts after the table of contents and reads broken words', () => {
    const doc = joinPages(['ARTICLE US.1 - OCCUPATIONS ...... 23', 'x', 'ARTI CLE US. 1 : OCCUP ATIONS\nARTI CLE US. 10 - HAUTEUR M AXIM ALE DES CONSTRUCTI ONS']);
    const c = findZoneChapter(doc, 'US');
    expect(c.firstPage).toBe(3);
    expect(splitArticles(c.text).map((a) => a.topic)).toContain('hauteur');
  });
});
