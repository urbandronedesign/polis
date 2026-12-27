import { describe, expect, it } from 'vitest';
import { findZoneChapter } from '../kb/chunk';
import { locateQuote, rulesFromExtraction } from './extract';
import { parisCalculations } from './parisRules';
import { readChapter } from './readings';
import type { RuleKey } from './rules';

/** What the user can retain as this zone's own rule. */
const offered = (text: string, zone: string, key: RuleKey) =>
  readChapter(text, zone).readings.filter((r) => r.key === key && r.kind === 'value' && !r.otherSector && !r.detail).map((r) => r.value);

describe('only the parcel’s own sector (wording of real règlements)', () => {
  const arcachon = `Article UP 10 : Hauteur maximale des constructions
I – DANS LES SECTEURS UP1, UP2 ET UP3
La hauteur maximale des constructions ne doit pas excéder 8,50m au faîtage et 6,50m à l’égout du toit.
II – DANS LE SECTEUR UP4
La hauteur maximale des constructions ne doit pas excéder 11,50m au faîtage et 9m à l’égout.
IV – DANS LE SECTEUR UP9
La hauteur maximale des constructions ne doit pas excéder 14,50m au faîtage et 12m à l’égout du toit.`;
  it('parts titled "II – DANS LE SECTEUR UP4"', () => {
    expect(offered(arcachon, 'UP4', 'hauteur_max_m')).toEqual([11.5, 9]);
    expect(offered(arcachon, 'UP2', 'hauteur_max_m')).toEqual([8.5, 6.5]);
    expect(offered(arcachon, 'UP7', 'hauteur_max_m')).toEqual([]);
  });
  it('a part holds for the lines below it', () => {
    const t = 'Article UP 6 : Implantation par rapport aux voies\nI – DANS LE SECTEUR UP1\nLes constructions seront implantées :\n- en retrait de 6m.\nII – DANS LE SECTEUR UP4\nLes constructions seront implantées :\n- en retrait de 4m.';
    expect(offered(t, 'UP4', 'recul_voie_m')).toEqual([4]);
  });
  it('the sector in a sub-article title (Versailles)', () => {
    const t = 'Article UC 10 – Hauteur maximale des constructions\n10.2.1 – Dispositions applicables au secteur UCa\nLa hauteur maximale ne doit pas excéder 15 mètres.\n10.2.4 – Dans le secteur UCd\nLa hauteur maximale d’une construction ne doit pas excéder 9 mètres à l’égout.';
    expect(offered(t, 'UCd', 'hauteur_max_m')).toEqual([9]);
  });
  it('"SAUF DANS LE SECTEUR UCA" (Colmar)', () => {
    const t = 'Article 9 - UC - Emprise au sol\nDANS TOUTE LA ZONE, SAUF DANS LE SECTEUR UCA\n1. L’emprise au sol des constructions atteindra au maximum 50 %.\nDANS LE SECTEUR UCA\n3. L’emprise au sol des constructions atteindra au maximum 30 %.';
    expect(offered(t, 'UCa', 'ces')).toEqual([0.3]);
    expect(offered(t, 'UC', 'ces')).toEqual([0.5]);
  });
  it('the sector after the figure (Ajaccio) and at the head of a table row (Saint-Malo)', () => {
    const t = 'ARTICLE UC 10 - Hauteur maximum des constructions\nLa hauteur est limitée à :\n- 22 mètres et 7 niveaux dans la zone UC.\n- 16 mètres et 5 niveaux dans le secteur UCa.\n- 35 mètres et 9 niveaux dans le secteur UCb.';
    expect(offered(t, 'UCa', 'hauteur_max_m')).toEqual([16]);
    const row = '2.1.3 Emprise au sol\nEmprise au sol maximale des constructions (ES)\nUR1+ ES ≤ 40 %\nUR2, UR 3 ES ≤ 50 %\nUR4 ES ≤ 60 %';
    expect(offered(row, 'UR3', 'ces')).toEqual([0.5]);
  });
  it('a title does not swallow the first sector under it (Lyon)', () => {
    const t = '2.2.1.2 - Implantation par rapport aux limites séparatives\na. Dans le secteur UCe1a\nLe retrait est au moins égal à 2 mètres.\nb. Dans le secteur UCe1b\nLe retrait est au moins égal à 4 mètres.';
    expect(offered(t, 'UCe1b', 'retrait_limites_m')).toEqual([4]);
  });
});

describe('sector names of more towns', () => {
  const laval = `2.2. Implantation des constructions par rapport aux limites séparatives
En secteur UA-1
Les constructions doivent être implantées sur au moins une des limites séparatives avec une accroche minimale de 5 mètres.
Lorsqu'une construction ne joint pas la limite séparative, la distance comptée horizontalement ne sera pas inférieure à 3 mètres.
En secteur UA-2, UA-2+, UA-3 et UA-3+
Non réglementé
2.5. Hauteur des constructions
En secteur UA-2
La hauteur maximale autorisée est fixée à 15 mètres.
En secteur UA-2+
La hauteur maximale autorisée est fixée à 20 mètres.`;
  it('UA-2 and UA-2+ are two sectors, and a part without a colon holds for its next sentences', () => {
    expect(offered(laval, 'UA-2', 'hauteur_max_m')).toEqual([15]);
    expect(offered(laval, 'UA-2+', 'hauteur_max_m')).toEqual([20]);
    expect(offered(laval, 'UA-1', 'hauteur_max_m')).toEqual([]);
    expect(offered(laval, 'UA-1', 'retrait_limites_m')).toEqual([3]);
    expect(offered(laval, 'UA-2', 'retrait_limites_m')).toEqual([]);
  });
  it('finds the chapter of a zone called "UA-2+"', () => {
    const page = 'Règlement de la zone UA\n' + 'Texte de la zone. '.repeat(400) + '\n';
    expect(findZoneChapter(page + '\fRèglement de la zone UB\nautre', 'UA-2+')).toMatchObject({ matchedCode: 'UA', whole: false });
  });
  it.each([['CHAPITRE 5 : LA ZONE UF', 'UF'], ['Dispositions applicables aux zones urbaines de centre élargi (UB)', 'UB']])('chapter title "%s"', (title, code) => {
    expect(findZoneChapter(`${title}\n${'Texte de la zone. '.repeat(400)}`, code).matchedCode).toBe(code);
  });
  it('"la zone UB et le secteur UB2" leaves out UB1 (Valence)', () => {
    const t = '4.1 Principe d’implantation des constructions par rapport aux voies\nDans la zone UB et le secteur UB2 :\nLes constructions doivent être implantées avec un retrait minimum de 2 m. des voies.\nDans le secteur UB1 :\nLes constructions doivent être implantées à l’alignement des voies.';
    expect(offered(t, 'UB1', 'recul_voie_m')).toEqual([]);
    expect(offered(t, 'UB2', 'recul_voie_m')).toEqual([2]);
    expect(offered(t, 'UB', 'recul_voie_m')).toEqual([2]);
  });
  it('"UC-ARTICLE 9" and "LES SECTEURS UCA, ET UCD" (Tours)', () => {
    const t = 'UC-ARTICLE 9 : EMPRISE AU SOL\n9.1.1 DANS LES SECTEURS UCA, ET UCD\nL’emprise au sol de l’ensemble des constructions peut atteindre 60% de la surface totale du terrain.';
    expect(offered(t, 'UCd', 'ces')).toEqual([0.6]);
    expect(offered(t, 'UCb', 'ces')).toEqual([]);
  });
  it('"5/ Hauteur" is cited with its article, and a limit in storeys is read (Bourg)', () => {
    const t = 'ARTICLE 3 : VOLUMETRIE ET IMPLANTATION DES CONSTRUCTIONS\n1/ Implantation par rapport aux voies publiques et privées\nLes constructions nouvelles doivent être implantées soit à l’alignement, soit en recul inférieur ou égal à 5 mètres.\n5/ Hauteur\nLa hauteur maximale des constructions est limitée, sur leur partie aérienne, à 5 niveaux.';
    expect(readChapter(t, 'UB').readings.find((r) => r.key === 'niveaux_max')).toMatchObject({ value: 5, article: '3, 5/' });
    expect(offered(t, 'UB', 'recul_voie_m')).toEqual([]);
  });
});

describe('a side figure is never the rule', () => {
  it.each<[string, RuleKey, string]>([
    ['façade length', 'retrait_limites_m', 'UB 7 - IMPLANTATION PAR RAPPORT AUX LIMITES SÉPARATIVES\nDes interruptions peuvent être acceptées si la façade sur rue de l’Unité Foncière est au moins égale à 15 mètres.'],
    ['terrace supplement', 'hauteur_max_m', 'UB 10 - HAUTEUR\nPour les couvertures en terrasses, une hauteur de 1,00m en supplément à l’acrotère peut être accordée.'],
    ['basement footprint', 'ces', 'UB 9 - EMPRISE AU SOL\nL’emprise des constructions en sous-sol peut être supérieure de 50% de l’emprise autorisée au sol.'],
    ['bicycles', 'stationnement_per_logement', 'UB 12 - STATIONNEMENT\n12.3. Stationnement des vélos\nIl est exigé 2 places par logement.'],
    ['bicycles in a sentence', 'stationnement_per_logement', 'UB 12 - STATIONNEMENT\nUn nombre de vélos correspondant au minimum à 2 places par logement.'],
    ['height near a boundary', 'hauteur_max_m', 'ZONE UC - ARTICLE 6 - HAUTEUR MAXIMALE\nSi la hauteur du plan vertical est inférieure ou égal à 3 m au droit de la limite.'],
    ['road classes', 'recul_voie_m', 'UA 6 - IMPLANTATION PAR RAPPORT AUX VOIES\nRecul Route Nationale 50 m 35 m Autres routes 35 m 25 m Départementales 15 m'],
    ['distance between two buildings', 'hauteur_max_m', 'UA 8 - HAUTEUR\nLes façades en vis-à-vis doivent être édifiées de telle manière que la distance de l\'une d\'elle au point le plus proche d\'une autre soit au moins égale à 6m.'],
    ['return on a side street', 'hauteur_max_m', 'UA 8 - HAUTEUR\nLes hauteurs les plus élevées peuvent être maintenues sur un retour de 15 m.'],
    ['height on the boundary', 'hauteur_max_m', 'UC 10 - HAUTEUR\nLa hauteur des constructions autorisées en limites séparatives ne peut excéder 6 mètres.\nCette hauteur de 6 mètres peut être dépassée.'],
    ['height on the boundary, under a title with a depth', 'hauteur_max_m', 'UM-ARTICLE 10 : HAUTEUR MAXIMALE\n10.4 HAUTEURS AU-DELÀ DE LA BANDE DE 15 MÈTRES\nLa hauteur des constructions autorisées en limites séparatives ne peut excéder 3,50 mètres.'],
    ['one side of one street', 'ces', 'UM-ARTICLE 9 : EMPRISE AU SOL\nL’emprise au sol des constructions sur les parcelles situées à l’Ouest de la rue Saint François peut atteindre 100% de la surface du terrain.'],
    ['playground', 'pleine_terre_pct', 'UA 14 - ESPACES LIBRES\n20% au minimum de la surface du terrain doivent être aménagés en aires de jeux, dont 10% en pleine terre.'],
    ['student housing', 'stationnement_per_logement', 'UB 12 - STATIONNEMENT\nRésidence étudiante 1 place de stationnement par logement.'],
    ['garden shed', 'hauteur_max_m', 'UA 10 - HAUTEUR\nLa hauteur maximale des abris de jardin ne doit pas excéder 2,60 mètres.'],
  ])('%s', (_, key, text) => expect(offered(text, 'UB', key)).toEqual([]));

  it('a low part keeps its setback, without the length and the height beside it (Colmar)', () => {
    const t = 'UC 7 - IMPLANTATION PAR RAPPORT AUX LIMITES SÉPARATIVES\n4. Les constructions ou parties de construction n’excédant pas 3.50 mètres de hauteur* peuvent être implantés soit sur la limite séparative*, soit à une distance au moins égale à 3 mètres. Toutefois, la longueur sur limite séparative* ne peut excéder 10 mètres sur une limite et 17 mètres mesurés sur toutes les limites séparatives.';
    expect(offered(t, 'UC', 'retrait_limites_m')).toEqual([3]);
  });
  it('pleine terre without its bonuses', () => {
    const t = 'UC 13 - ESPACES LIBRES\nAu moins 30 % de la superficie présenteront des espaces en pleine terre. Pour chaque façade végétalisée, un bonus de 0,5 % sera ajouté. Il est de 2 % par toiture.';
    expect(offered(t, 'UC', 'pleine_terre_pct')).toEqual([0.3]);
  });
  it('Paris: "4° et 7° ci-avant" on a new line does not end the special provisions', () => {
    const t = 'UG.3.1.2 Implantation par rapport aux limites séparatives\n9° Dispositions particulières applicables dans certains secteurs\nPar exception aux paragraphes\n4° et 7° ci-avant, la façade doit être implantée à une distance minimale de 2 mètres.';
    expect(offered(t, 'UG', 'retrait_limites_m')).toEqual([]);
  });
});

describe('sectors of zones A and N', () => {
  // The same words in a zone U: figures of zones A and N stay off until a town is checked (readings.ts, A_OR_N).
  it('a share of the existing building is not a share of the plot (Tours)', () => {
    const t = 'UB-ARTICLE 9 : EMPRISE AU SOL DES CONSTRUCTIONS\nL\'extension des constructions à usage d\'habitation est autorisée dans la limite de 40% de l\'emprise au sol du bâtiment existant sans toutefois dépasser 100m².';
    expect(offered(t, 'UBp', 'ces')).toEqual([]);
  });
  it('a title that ends with "secteur UBp" is not for UBl, nor is a worked example (after Bayonne, N 10)', () => {
    const t = 'UB 10 - HAUTEUR MAXIMUM DES CONSTRUCTIONS\n10.2. Règle de hauteur secteur UBp\nLa hauteur au-dessus de la ligne de flottaison ne pourra dépasser 6m.\nArticle 10 : Hauteur des toitures\nExemple zone UB, article 10.4.2. La hauteur ne peut dépasser 3 m.';
    expect(offered(t, 'UBl', 'hauteur_max_m')).toEqual([]);
    expect(offered(t, 'UBp', 'hauteur_max_m')).toEqual([6]);
  });
});

describe('the chapter, not the contents page', () => {
  const body = (z: string) => `DISPOSITIONS APPLICABLES A LA ZONE ${z}\n${'Texte du règlement de la zone. '.repeat(250)}\n`;
  it.each([['ellipses', '………………'], ['a bare page number', ' 45'], ['nothing', '']])('entries followed by %s', (_, tail) => {
    const toc = ['UA', 'UP', 'UQ'].map((z) => `DISPOSITIONS APPLICABLES A LA ZONE ${z}${tail}\n`).join('');
    const c = findZoneChapter(toc + body('UA') + body('UP') + body('UQ'), 'UP4');
    expect(c.matchedCode).toBe('UP');
    expect(c.text.length).toBeGreaterThan(5000);
    expect(c.text).not.toContain('ZONE UQ');
  });
  it('keeps the first real chapter when a later part names the zone again', () => {
    const c = findZoneChapter(`${body('UA')}PREMIER\n${body('UB')}${body('UA')}${body('UA')}`, 'UA');
    expect(c.text).toContain('PREMIER');
  });
});

describe('the AI route cites the règlement, not the model', () => {
  const doc = 'UA 7 - LIMITES\nTexte.\nUA 10 - HAUTEUR\nLa hauteur  maximale\nest fixée à 12 mètres.';
  const said = { key: 'hauteur_max_m', value: 12, quote: 'la hauteur maximale est fixee a 12 metres', article: 'UB 99', page: 777 };
  it('takes the quote and the article where they are printed', () => {
    const c = rulesFromExtraction([said], doc).find((r) => r.key === 'hauteur_max_m')!.citation!;
    expect(c).toMatchObject({ quote: 'La hauteur  maximale\nest fixée à 12 mètres', article: 'UA 10' });
    expect(c.page).toBeUndefined();
    expect(locateQuote('une phrase absente', doc)).toBeNull();
  });
  it('an article the text does not print gives no rule', () => {
    expect(rulesFromExtraction([said], 'La hauteur maximale est fixée à 12 mètres.').find((r) => r.key === 'hauteur_max_m')!.value).toBeNull();
  });
});

it('Paris: the 25 m ceiling is not opposed to the filets', () => {
  const plan = { facts: [], plafonds: [25], filets: [{ haut: 'L', cour: 'L', lengthM: 10, line: [] }], hmc: false, ecm: false, moderne: false, sectors: [], greenShare: 0 };
  const say = (plafonds: number[]) => parisCalculations('UG', 500, { ...plan, plafonds } as never, 12)[0].detail;
  expect(say([25])).toContain('ne s’applique pas en bordure');
  expect(say([31])).not.toContain('ne s’applique pas');
});


describe('a table with one "non réglementé" cell', () => {
  it('is not "non réglementé" for the zone: it is read in the document (Saint-Malo, UR 2.3)', () => {
    const t = 'UR-ARTICLE 13 : ESPACES LIBRES\nPart de pleine terre\nS ≤ 200 m² Non réglementé\n201 ≤ S ≤ 500 m²\n40 %\ndont la moitié\nen pleine terre\n30 %\ndont la moitié\nen pleine terre\n30 % 15 % 15 %';
    const kinds = readChapter(t, 'UR').readings.filter((r) => r.key === 'pleine_terre_pct').map((r) => r.kind);
    expect(kinds).toContain('a_lire');
    expect(kinds).not.toContain('non_reglemente');
  });
});
