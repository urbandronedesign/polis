import { describe, expect, it } from 'vitest';
import { plumRulesZone, withoutPlumHeritage } from './nantes';
import { readChapter } from './readings';
import type { RuleKey } from './rules';
import { withoutRunningLines } from './runningLines';

/**
 * Short extracts of the PLUm of Nantes Métropole (DU_244400404), written règlement, text of 6 February 2026,
 * with the line breaks and the page headers as the PDF gives them.
 */
const HEAD = 'PLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT761. LES ZONES URBAINES\n2E PARTIE RÉGLEMENT DE ZONES\nUM\napprouvé par modification simplifiée n°4 | 06 février 2026';

const read = (text: string, zone: string, key: RuleKey) => readChapter(`${HEAD}\n${text}`, zone, 76).readings.filter((r) => r.key === key);
const own = (text: string, zone: string, key: RuleKey) => read(text, zone, key).filter((r) => !r.otherSector && !r.detail);
const values = (text: string, zone: string, key: RuleKey) => own(text, zone, key).filter((r) => r.kind === 'value').map((r) => r.value);

const RECUL = `B.1.1.1 Implantation des constructions* par rapport aux emprises publiques et aux voies*
Secteur UMb
Sauf indication contraire figurant au règlement graphique,
l’implantation des constructions n’est pas réglementée.
> Sous-secteur UMb3a :
Les constructions peuvent s’implanter :
■ Soit en respectant un recul minimum de 3 mètres par
rapport à l’emprise publique ou à la voie*.
Secteur UMc
Les constructions doivent être implantées en respectant
un recul* de 5 mètres minimum par rapport à l’emprise
publique ou à la voie.`;

const RETRAIT = `B.1.1.2 Implantation des constructions* par rapport aux limites séparatives*
Secteur UMb
Les constructions peuvent être implantées soit en limites
séparatives soit en respectant un retrait minimum de
3 mètres par rapport aux limites séparatives latérales et de
fond de parcelle.
> Sous-secteur UMb2
Les constructions peuvent être implantées :
■ Soit en retrait des limites séparatives latérales et de
fond de parcelle, dans ce cas le retrait est au moins
égal à la moitié de la hauteur de la construction à
édifier.
Secteur UMd
> Sous-secteur UMd1
Dans la bande constructible* secondaire, les constructions
doivent être implantées :
■ En retrait d’au moins 8 mètres par rapport aux limites
séparatives de fond de parcelle.
Dans le cas où il n’y a pas de bande constructible secondaire,
les constructions doivent être implantées en retrait des
limites séparatives de fond de parcelle ; ce retrait est au
moins égal à 3 mètres.`;

const HAUTEUR = `ARTICLE B.1 – Implantation et volumétrie des constructions*
B.1.2 Hauteur et volumétrie des constructions*
B.1.2.1 Hauteur des constructions*
Secteurs UMb
La hauteur maximale est définie au plan des hauteurs
(pièce n°4-2-3) avec les précisions suivantes :
Dans le sous-secteur UMb1, et par dérogation au plan
des hauteurs (pièce n°4-2-3), la hauteur des construc-
tions à usage de bureaux est limitée à 24 mètres.
Secteurs UMd et UMe
La hauteur maximale des constructions est limitée à :
■ Dans la bande constructible* principale : à une
construction à rez-de-chaussée, un niveau en
étage et un couronnement* (R+1+couronnement*),
correspondant à 9 mètres ;
■ Dans la bande constructible* secondaire : à une
construction à rez-de-chaussée et un couronnement*
(R+C), correspondant à 6,50 mètres. Cette hauteur
maximale est également applicable aux extensions
limitées* de constructions existantes.
B.1.2.2 Volumétrie des constructions*
Secteur UMa
Une césure d’une largeur au moins égale à 6 mètres est imposée.`;

describe('PLUm of Nantes Métropole: a sector reads its own part', () => {
  it('distance to the street', () => {
    expect(values(RECUL, 'UMc', 'recul_voie_m')).toEqual([5]);
    expect(own(RECUL, 'UMb', 'recul_voie_m').map((r) => r.kind)).toEqual(['non_reglemente']);
    expect(values(RECUL, 'UMb3a', 'recul_voie_m')).toEqual([3]);
    expect(values(RECUL, 'UMa', 'recul_voie_m')).toEqual([]);
  });
  it('a sub-sector with its own rule does not keep the one of its sector', () => {
    expect(values(RETRAIT, 'UMb', 'retrait_limites_m')).toEqual([3]);
    expect(values(RETRAIT, 'UMb2', 'retrait_limites_m')).toEqual([]);
    expect(own(RETRAIT, 'UMb2', 'retrait_limites_m').map((r) => r.kind)).toEqual(['formula']);
  });
  it('joins "… de fond de parcelle ;" and "ce retrait est …", and says where each distance applies', () => {
    const r = own(RETRAIT, 'UMd1p', 'retrait_limites_m').filter((x) => x.kind === 'value');
    expect(r.map((x) => x.value)).toEqual([8, 3]);
    expect(r[0].scope).toMatch(/UMd1.*bande constructible\* secondaire/s);
    expect(r[1].quote).toMatch(/^Dans le cas où il n’y a pas de bande/);
    expect(r[1].scope).not.toMatch(/bande constructible/);
  });
  it('9 m and 6.50 m in UMd and UMe, "voir le plan" in UMb, never the gap of a façade', () => {
    for (const zone of ['UMd1', 'UMd2p', 'UMe', 'UMep']) expect(values(HAUTEUR, zone, 'hauteur_max_m')).toEqual([9, 6.5]);
    const umb = own(HAUTEUR, 'UMb', 'hauteur_max_m');
    expect(umb.map((r) => r.kind)).toEqual(['plan']);
    expect(umb[0].quote).toContain('pièce n°4-2-3');
    expect(values(HAUTEUR, 'UMa', 'hauteur_max_m')).toEqual([]);
  });
  it('the width of the street limits the height too: a formula beside the plan', () => {
    const t = `ARTICLE B.1 – Implantation et volumétrie\nB.1.2.1 Hauteur des constructions*\nSecteurs UMa et UMc\n2. Dans l’objectif d’éviter tout effet de corridor, la hauteur\ndes constructions édifiées le long des voies et emprises\npubliques, ne peut être supérieure à la largeur de la\nvoie le long de laquelle elles s’implantent augmentée\nde la hauteur du rez-de-chaussée sous plafond ; cette règle ne s’applique\npas si la hauteur est définie par un épannelage*.`;
    expect(own(t, 'UMa', 'hauteur_max_m').map((r) => r.kind)).toEqual(['formula']);
  });
  it('zone 1AU follows the zone U of the same name', () => {
    expect(plumRulesZone('1AUMc')).toBe('UMc');
    expect(plumRulesZone('2AU')).toBe('2AU');
    expect(values(RECUL, '1AUMc', 'recul_voie_m')).toEqual([5]);
  });
});

describe('PLUm of Nantes Métropole: what is not a value', () => {
  it('a share of the biotope coefficient is not a share of the plot', () => {
    const t = `B.3.1 Coefficient de biotope par surface (CBS)*
En secteur UMa
Tout projet de construction neuve et d’extension doit inté-
grer des surfaces éco-aménagées* dont un minimum de
10 % de surface de pleine terre permettant d’atteindre un
CBS* de 0,4.`;
    const r = own(`ARTICLE B.3 – Traitement environnemental et paysager des espaces non bâtis\n${t}`, 'UMa', 'pleine_terre_pct');
    expect(r.map((x) => x.kind)).toEqual(['a_lire']);
  });
  it('the share of the spaces built inside the volume is not the parking norm, which is on a plan', () => {
    const t = `ARTICLE B.4 – Stationnement
B.4.1 Stationnement des véhicules à moteur
Le nombre total de places à réaliser est défini au règlement
graphique (cf. Plan de la norme plancher logements
collectifs, pièce n° 4-2-5-1).
- Dans les secteurs où la norme est de :
■ 1 place par logement : 50 % minimum des places
de stationnement exigées doit être réalisé dans
le volume construit*.`;
    const r = own(t, 'UMa', 'stationnement_per_logement');
    expect(r.map((x) => x.kind)).toEqual(['plan']);
    expect(r[0].quote).toContain('4-2-5-1');
  });
});

describe('PLUm of Nantes Métropole: zone N', () => {
  const N = `B.1.1.2 Implantation des constructions* par rapport aux limites séparatives*
Les constructions* peuvent être implantées soit en limite
séparative* soit en retrait* des limites séparatives ; en
cas de retrait* celui-ci doit alors être égal au moins à
la hauteur* hors tout de la construction* sans pouvoir
être inférieur à 3 mètres.
B.1.2 Volumétrie des constructions*
B.1.2.1 Emprise au sol* des constructions*
> Dans le secteur Nl :
L’emprise au sol* des constructions intégrant l’existant et
l’extension est limitée à 10 % de la superficie du terrain
d’assiette* du projet.
> Dans le sous–secteur Ncl Gohards :
L’emprise au sol* des constructions est limitée à 30 % de
la superficie du terrain d’assiette* du projet.
B.1.2.2 Hauteur* des constructions*
> Dans les secteurs Nn et Nf
Sauf règle graphique différente, la hauteur* des construc-
tions* n’est pas limitée à l’exception des constructions*
relevant de la destination Habitation* dont la hauteur est
limitée à 6,50 mètres.
> Dans le secteur Nl et Ncl4
Sauf règle graphique différente, la hauteur* maximale des
constructions* est limitée à 9 mètres.
> Dans les sous-secteurs Ncl excepté Ncl4 et Ncl
Gohards
Sauf règle graphique différente, la hauteur* maximale des
constructions* est limitée à 6,50 mètres.
> Dans le sous–secteur Ncl Gohards :
La hauteur* maximale des constructions est limitée à
20 mètres.`;
  it.each([['Nl', 9, 0.1], ['Ncl4', 9, undefined], ['Ncl2', 6.5, undefined], ['NclGo', 20, 0.3]])('%s', (zone, height, ces) => {
    expect(values(N, zone, 'hauteur_max_m')).toEqual([height]);
    expect(values(N, zone, 'ces')).toEqual(ces === undefined ? [] : [ces]);
  });
  it('a height for housing only is to be read, not a limit for all', () => {
    expect(own(N, 'Nn', 'hauteur_max_m').map((r) => r.kind)).toEqual(['a_lire']);
  });
  it('"égal au moins à la hauteur" is a formula, not 3 m', () => {
    expect(own(N, 'Nl', 'retrait_limites_m').map((r) => r.kind)).toEqual(['formula']);
  });
});

describe('PLUm of Nantes Métropole: the page around the text', () => {
  it('headers become spaces: same length, same breaks, never inside a quote', () => {
    const page = `${HEAD}Secteur UMa\nLe texte de la règle.\f${HEAD}\nSuite.`;
    const clean = withoutRunningLines(page);
    expect(clean).toHaveLength(page.length);
    expect(clean.replace(/[^\n\f]/g, '')).toBe(page.replace(/[^\n\f]/g, ''));
    expect(clean).not.toContain('février');
    expect(clean).toContain('Secteur UMa');
    expect(withoutRunningLines('Autre ville, 06 février 2026')).toBe('Autre ville, 06 février 2026');
  });
  it('the heritage part after the last zone is not part of zone N', () => {
    const t = `${HEAD}\nARTICLE B.1 zone N\f${HEAD}\n3E PARTIE RÈGLES APPLICABLES\nAU PATRIMOINE\nARTICLE A.2`;
    expect(withoutPlumHeritage(t)).not.toContain('PATRIMOINE');
    expect(withoutPlumHeritage('3E PARTIE RÈGLES APPLICABLES')).toContain('PARTIE');
  });
});
