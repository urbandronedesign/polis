import { afterEach, describe, expect, it, vi } from 'vitest';
import { nantesPlan, plumFacts } from '../data/nantesPlan';
import { cityOf } from '../data/cities';
import { planText } from './planText';
import { readChapter } from './readings';
import type { RuleKey } from './rules';

/**
 * Errors found by an independent check of Nantes against the PDF (27 December 2026). Real extracts of the PLUm,
 * text of 6 February 2026, with the line breaks of the PDF.
 */
const HEAD = 'PLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT76';
const all = (text: string, zone: string, key: RuleKey) => readChapter(`${HEAD}\n${text}`, zone, 76).readings.filter((r) => r.key === key);
const own = (text: string, zone: string, key: RuleKey) => all(text, zone, key).filter((r) => !r.otherSector && !r.detail);
const flat = (s: string) => s.replace(/\s+/g, ' ');

const A = `3.1 Dispositions applicables à la zone A
Outre les règles énoncées ci-après, les constructions* doivent
respecter les dispositions prévues en 1re partie « Les
dispositions communes à toutes les zones ».
CHAPITRE A
ARTICLE A.1 – Interdiction de certains usages et affectations
Sont interdits les dépôts.
ARTICLE B.1 – Implantation et volumétrie des constructions*
B.1.2 Volumétrie des constructions*
B.1.2.1 Hauteur* des constructions*
Dans toute la zone A à l’exception des sous-secteurs
Acl :
Sauf règle graphique différente, la hauteur des
constructions* n’est pas limitée.
Pour la sous-destination Logement* :
La hauteur de l’extension d’une construction existante*
à la date d’approbation du PLUm est limitée à la hauteur
de la construction existante* hors sur-élévation.
Dans les sous-secteurs Acl :
Sauf règle graphique différente, la hauteur maximale des
constructions* est limitée dans les conditions suivantes :
■ Dans le sous-secteur Acl1 : à la hauteur*
de la construction existante* ;
■ Dans le sous-secteur Acl2 : à 6,50 mètres ;`;

describe('H1: zone A, a sector code alone at the head of a line', () => {
  it('"n’est pas limitée" is for zone A except Acl, not for Acl', () => {
    for (const z of ['Acl1', 'Acl2']) expect(own(A, z, 'hauteur_max_m').some((r) => /n’est pas limitée/.test(r.quote)), z).toBe(false);
    expect(own(A, 'Ad', 'hauteur_max_m').some((r) => /n’est pas limitée/.test(r.quote))).toBe(true);
    expect(own(A, 'Acl2', 'hauteur_max_m').filter((r) => r.kind === 'value').map((r) => r.value)).toEqual([6.5]);
  });
  it('Acl1 is limited to the height of what exists: said, to be read', () => {
    expect(own(A, 'Acl1', 'hauteur_max_m').some((r) => r.kind === 'a_lire' && /Acl1 : à la hauteur/.test(r.quote))).toBe(true);
    expect(own(A, 'Ad', 'hauteur_max_m').some((r) => /Acl1/.test(r.quote))).toBe(false);
  });
});

const RECUL = `ARTICLE B.1 – Implantation et volumétrie des constructions*
B.1.1.1 Implantation des constructions* par rapport aux emprises publiques et aux voies*
Secteur UMa
Une implantation différente de celle définie ci-dessus
peut être admise dans les hypothèses prévues à
l’article B.1.1.1 de la 1re partie au 4.2 « Les autres
dispositions communes à toutes les zones ».
Secteur UMb
Sauf indication contraire figurant au règlement graphique,
l’implantation des constructions n’est pas réglementée.
> Sous-secteur UMb3a :
Les constructions peuvent s’implanter :
■ Soit en limite d’emprise publique ou de voie* pour au
moins 60 % du linéaire cumulé de la façade du projet ;
■ Soit en respectant un recul minimum de 3 mètres
par rapport à l’emprise publique ou à la voie*.
Secteur UMc
Les constructions doivent être implantées en respectant
un recul* de 5 mètres minimum par rapport à l’emprise
publique ou à la voie.
Une implantation différente de celle définie ci-dessus
peut être imposée ou admise dans les hypothèses pré-
vues à l’article B.1.1.1 de la 1re partie au 4.2 « Les autres
dispositions communes à toutes les zones ».
Secteur UMd
> Sous-secteur UMd2
Les constructions doivent être implantées en respectant
un recul* de 5 mètres minimum par rapport à l’emprise
publique ou à la voie*.
Au-delà de cette bande constructible* principale, il s’agit
de la bande constructible* secondaire dans laquelle les
constructions nouvelles sont interdites à l’exception des
annexes*, des extensions limitées*, des réhabilitations
et des surélevations des constructions existantes.`;

describe('H2, H3, M5: distance to the street in zone UM', () => {
  it('H2: the general provisions are sent to for the parcel’s sector too, not only for the first one', () => {
    expect(own(RECUL, 'UMc', 'recul_voie_m').map((r) => r.kind)).toEqual(['value', 'renvoi']);
    expect(own(RECUL, 'UMa', 'recul_voie_m').map((r) => r.kind)).toEqual(['renvoi']);
  });
  it('H3: UMb3a does not keep "non réglementée" of UMb, and says both choices', () => {
    const r = own(RECUL, 'UMb3a', 'recul_voie_m');
    expect(r.map((x) => x.kind)).toEqual(['a_lire', 'value']);
    expect(flat(r[0].quote)).toMatch(/^■ Soit en limite d’emprise publique/);
    expect(own(RECUL, 'UMb', 'recul_voie_m').map((x) => x.kind)).toEqual(['non_reglemente']);
  });
  it('M5: UMd2 may not build new in the second strip: said among the heights', () => {
    expect(own(RECUL, 'UMd2', 'hauteur_max_m').map((r) => flat(r.quote))).toEqual([expect.stringContaining('constructions nouvelles sont interdites')]);
    expect(own(RECUL, 'UMd1', 'hauteur_max_m')).toEqual([]);
  });
});

const UE = `1.2 Dispositions applicables à la zone UE
Les constructions* doivent respecter les conditions
prévues dans la 1re partie « Les dispositions communes
à toutes les zones », complétées par les dispositions
suivantes.
ARTICLE B.1 – Implantation et volumétrie des constructions*
B.1.1.2 Implantation des constructions par rapport aux
limites séparatives* latérales et de fond de terrain
Les constructions peuvent être implantées soit en limite,
soit en retrait* de 4 mètres minimum de toutes les limites
séparatives du terrain d’assiette* du projet.
En cas de terrain contigu au secteur UMd, le retrait* doit
être au moins égal à la moitié de la hauteur de la construc-
tion avec un minimum de 4 mètres.
B.1.2 Hauteur* et Volumétrie des constructions*
B.1.2.1 Hauteur* des constructions
Sauf indication figurant au règlement graphique, la hau-
teur* des constructions n’est pas limitée.
Toutefois, en cas de terrain contigu aux secteurs UMd et
UMe, la hauteur de la construction est limitée à 18 mètres.
ARTICLE B.3 – Traitement environnemental et paysager des espaces non bâtis
B.3.1 Coefficient de biotope par surface*
Dans toute la zone UE :
■ CBS de 0,3 ;
■ Ou CBS de 0,2 si le projet comporte une part
minimale de surface de toiture accueillant un dispositif
de production d’énergie solaire. Cette part minimale
est de :
- 40 % pour une toiture à pente(s)
- 60 % pour une toiture terrasse`;

describe('H6, M2, M3, M4: zone UE', () => {
  it('H6: next to UMd or UMe is a case of this very parcel', () => {
    const h = own(UE, 'UEm', 'hauteur_max_m').find((r) => r.value === 18);
    expect(h?.quote).toContain('terrain contigu aux secteurs UMd et');
    expect(own(UE, 'UEm', 'retrait_limites_m').some((r) => r.kind === 'formula' && /contigu au secteur UMd/.test(r.quote))).toBe(true);
  });
  it('M2: the share of a roof with solar panels is not pleine terre; the CBS is to be read', () => {
    const r = own(UE, 'UEm', 'pleine_terre_pct');
    expect(r.some((x) => /^- \d+ %/.test(x.quote))).toBe(false);
    expect(r.every((x) => x.kind === 'a_lire')).toBe(true);
    expect(r[0].quote).toBe('■ CBS de 0,3 ;');
  });
  it('M3, M4: no parking article in the zone: the general provisions are, and they complete the height', () => {
    const ch = readChapter(`${HEAD}\n${UE}`, 'UEm', 94);
    const p = ch.readings.filter((r) => r.key === 'stationnement_per_logement');
    expect(p.map((r) => [r.kind, r.article, r.page])).toEqual([['renvoi', 'préambule de la zone', 94]]);
    expect(p[0].quote).toContain('1re partie');
    expect(ch.missing).not.toContain('stationnement');
    expect(own(UE, 'UEm', 'hauteur_max_m').some((r) => r.kind === 'renvoi')).toBe(true);
    expect(own(A, 'Ad', 'stationnement_per_logement').map((r) => r.kind)).toEqual(['renvoi']);
  });
});

describe('H7: zone 2AU', () => {
  const T = `2.2 Dispositions applicables à la zone 2AU
La zone 2AU correspond aux espaces naturels destinés
à recevoir une urbanisation dans le cadre d’un projet
d’ensemble qui n’est pas encore défini.
La zone est inconstructible ; son ouverture à l’urbani-
sation suppose préalablement la mise en œuvre d’une
procédure de modification ou de révision du PLUm.
ARTICLE B.1 – Implantation et volumétrie des constructions*
B.1.2 Hauteur* et Volumétrie des
constructions*
Sauf indication figurant au règlement graphique, la hauteur
des constructions n’est pas réglementée.
Toutefois, la hauteur* de l’extension d’une construction
existante* est limitée à celle de la construction existante*.`;
  it('keeps the limit of an extension, and quotes that the zone cannot be built on', () => {
    const h = own(T, '2AU', 'hauteur_max_m').map((r) => flat(r.quote));
    expect(h.some((q) => /^Toutefois, la hauteur\* de l’extension/.test(q))).toBe(true);
    expect(h.some((q) => /^La zone est inconstructible/.test(q))).toBe(true);
  });
});

describe('M2 and Low: zone UM', () => {
  it('small plots and the CBS are listed, never as a value', () => {
    const t = `ARTICLE B.3 – Traitement environnemental et paysager des espaces non bâtis
B.3.1 Coefficient de biotope par surface (CBS)*
En secteur UMa
Ainsi, pour les terrains existants
à la date d’approbation du PLUm dont la surface est :
■ Inférieure à 300 m2, un CBS de 0,2 est exigé, sans
pourcentage de pleine terre imposé;`;
    expect(own(t, 'UMa', 'pleine_terre_pct').map((r) => r.kind)).toEqual(['a_lire']);
    expect(own(t, 'UMc', 'pleine_terre_pct')).toEqual([]);
  });
  it('"en l’absence de précision sur le plan" is a written rule, not a pointer to the plan', () => {
    const t = `ARTICLE B.1 – Implantation et volumétrie
B.1.2.1 Hauteur des constructions*
Secteurs UMd et UMe
La hauteur maximale est applicable aux extensions.
En l’absence de précision sur le plan des hauteurs le
couronnement* est constitué soit d’un comble* soit d’un
attique* tels que définis au lexique.`;
    expect(own(t, 'UMd1', 'hauteur_max_m').map((r) => r.kind)).toEqual(['a_lire']);
  });
});

describe('zones A and N of a town nobody has checked', () => {
  const t = `ARTICLE N 10 - Hauteur maximale des constructions
Secteur Na : 8 mètres.
La hauteur est limitée à 25 mètres.
ARTICLE N 9 - Emprise au sol
Non réglementée.`;
  it('no figure and no "non réglementé": the article, to be read in the document', () => {
    for (const z of ['N', 'Na', 'Nh', 'A', 'Ap']) {
      const r = readChapter(t, z, 131).readings;
      expect(r.map((x) => [x.key, x.kind, x.value]), z).toEqual([['hauteur_max_m', 'a_lire', undefined], ['ces', 'a_lire', undefined]]);
      expect(r[0].quote, z).toBe('ARTICLE N 10 - Hauteur maximale des constructions');
      expect(r[0].scope, z).toMatch(/à lire dans le document/);
    }
  });
  it('zones AU and U are read as before', () => {
    expect(readChapter(t.replace(/N (\d)/g, 'AU $1'), 'AU', 131).readings.some((r) => r.value === 25)).toBe(true);
  });
});

describe('M1: the PSMV of Nantes is not read', () => {
  it('its articles are named, without a value, so that values saved before are withdrawn too', () => {
    const t = 'PSMV Nantes - Règlement MODIFICATION N°1 DU PSMV33\nARTICLE US.10. HAUTEUR* MAXIMALE DES CONSTRUCTIONS*\nLa hauteur est limitée à 12 mètres.';
    expect(readChapter(t, 'US', 33).readings.map((r) => [r.kind, r.value])).toEqual([['a_lire', undefined]]);
  });
});

const surf = (lib_val9: string, libelle: string, more: object = {}) => ({ libelle, lib_val9, ...more });
const at = (facts: { label: string; value: string }[], label: string) => facts.filter((f) => f.label.startsWith(label)).map((f) => f.value);

describe('the plans of Nantes', () => {
  it('H4: "<10" is the highest point, "9" the average', () => {
    const v = at(plumFacts([surf('39-00', 'hauteur de référence', { txt: '<10', lib_val10: '9', share: 1 })], [], []), 'Hauteur au plan des hauteurs, îlot')[0];
    expect(v).toBe('hauteur maximale hors tout « <10 » (m) ; hauteur de référence, moyenne du projet « 9 » (m) (toute la parcelle)');
  });
  it('H4: the same words of the GPU are put right', () => {
    const fix = cityOf('44109')!.officialText!;
    expect(fix('hauteur de référence (<10) — 3 % de la parcelle')).toBe('hauteur maximale hors tout « <10 » (m), avec une hauteur de référence (moyenne) à lire au plan — 3 % de la parcelle');
    expect(fix('hauteur par niveaux, hors tout (R+1+C)')).toBe('hauteur par niveaux, hors tout (R+1+C)');
  });
  it('H5: a setback drawn on the plan is shown beside both setbacks, never as a value', () => {
    const f = plumFacts([], [surf('15-01', 'recul / retrait minimal', { txt: '3.00' }), surf('15-01', 'recul / Retrait minimal', { txt: null })], []);
    const line = f.find((x) => x.label.startsWith('Recul ou retrait minimal au plan'))!;
    expect(line.value).toBe('« 3.00 » / valeur non publiée ; remplace la règle écrite ; voir au plan de quelle limite');
    expect(line.beside).toEqual(['recul_voie_m', 'retrait_limites_m']);
    const rules = [{ key: 'recul_voie_m' as const, text: `${line.label} : ${line.value}`, said: true as const }];
    expect(planText(rules, 'recul_voie_m')).toBe('Recul ou retrait minimal au plan : « 3.00 » / valeur non publiée ; remplace la règle écrite ; voir au plan de quelle limite. À vérifier au plan.');
  });
  it('M6: no height published is said', () => {
    expect(at(plumFacts([], [], []), 'Hauteur au plan des hauteurs')).toEqual(['aucune hauteur publiée sur la parcelle']);
  });
  it('Low: in Nantes the norm also holds for a single house', () => {
    const rows = [surf('44-01', 'norme plancher', { lib_val10: '0,6' })];
    expect(plumFacts(rows, [], [], undefined, true).map((f) => f.label)).toContain('Stationnement au plan, logement collectif et individuel (norme plancher, places par logement)');
    expect(plumFacts(rows, [], []).map((f) => f.label)).toContain('Stationnement au plan, logement collectif (norme plancher, places par logement)');
  });
});

describe('asking for the setback lines', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('H5: lines 15-01 are asked for', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => { asked.push(decodeURIComponent(url)); return Response.json(url.includes('/records') ? { total_count: 0, results: [] } : {}); });
    await nantesPlan({ id: 'x', idu: '44109000ZZ0001', section: 'ZZ', numero: '0001', codeInsee: '44109', contenanceM2: 1, geometry: { type: 'Polygon', coordinates: [[[-1.565, 47.223], [-1.564, 47.223], [-1.564, 47.224], [-1.565, 47.223]]] } });
    expect(asked.find((u) => u.includes('prescription-lin/records'))).toMatch(/startswith\(lib_val9,\+?\s?"15-"\)/);
  });
});

describe('dates of the document', () => {
  const c = cityOf('44109')!;
  const id = '00d5d5935bba6df9b11602134164c02a';
  it('says what was checked, for that very document only', () => {
    expect(c.documentNotes(id, '244400404_PLUi_20261203', '20/07/2026')).toEqual([
      expect.stringMatching(/^Lecture non vérifiée/),
      'Règlement : texte du 6 février 2026 (modification simplifiée n°4). Document du GPU daté du 3 décembre 2026 (mise à jour n°10 : annexes seulement).',
      'Les données des plans (open data, 20/07/2026) sont plus anciennes que le document du GPU (03/12/2026).',
    ]);
    const other = c.documentNotes('another', '244400404_PLUi_20270401', '20/07/2027').join(' ');
    expect(other).not.toMatch(/6 février 2026|n°10|plus anciennes/);
    expect(other).toMatch(/document du GPU a changé/i);
  });
});
