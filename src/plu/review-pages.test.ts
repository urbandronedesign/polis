import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findZoneChapter } from '../kb/chunk';
import { readChapter, type Reading } from './readings';
import type { RuleKey } from './rules';

/**
 * Second independent check (27 December 2026). Whole pages of the official documents, exactly as the PDF gives them
 * (`__fixtures__/pages`): a shortened extract had hidden these errors. A page number inside a file is counted from its first page.
 */
const page = (name: string) => readFileSync(new URL(`./__fixtures__/pages/${name}.txt`, import.meta.url), 'utf8');
const all = (name: string, zone: string, key?: RuleKey) => readChapter(page(name), zone, 1).readings.filter((r) => !key || r.key === key);
const own = (name: string, zone: string, key?: RuleKey) => all(name, zone, key).filter((r) => !r.otherSector && !r.detail);
const flat = (s?: string) => (s ?? '').replace(/\s+/g, ' ');
const said = (r: Reading) => `${flat(r.scope)} ${flat(r.quote)}`;
const values = (name: string, zone: string, key: RuleKey) => own(name, zone, key).filter((r) => r.kind === 'value').map((r) => r.value);
const having = (list: Reading[], re: RegExp) => list.filter((r) => re.test(flat(r.quote)));

describe('Nantes, zones UM (p. 71 to 89)', () => {
  it('S2: the 3 m of UMb3b carries boulevard Charles Gautier and the small setbacks', () => {
    const [three] = own('nantes-um', 'UMb3b', 'recul_voie_m').filter((r) => r.value === 3);
    expect(flat(three.quote)).toMatch(/recul minimum de 3 mètres.*boulevard Charles Gautier.*50 %.*reculs ponctuels et limités/);
    expect(page('nantes-um')).toContain(three.quote);
    const [a] = own('nantes-um', 'UMb3a', 'recul_voie_m').filter((r) => r.value === 3);
    expect(flat(a.quote)).toMatch(/3 mètres.*reculs ponctuels et limités/);
    expect(flat(a.quote)).not.toMatch(/Gautier/);
  });
  it('S7: a share of a façade is not a share of green ground (UMcp, UMap)', () => {
    const corner = having(own('nantes-um', 'UMcp', 'pleine_terre_pct'), /40 % du périmètre/);
    expect(corner).toHaveLength(1);
    expect(flat(corner[0].quote)).toMatch(/^Dans le cas de terrains d’angle.*aucune pleine terre\* n’est exigée/);
    const street = having(own('nantes-um', 'UMap', 'recul_voie_m'), /70 % du linéaire/);
    expect(street.map((r) => r.kind)).toEqual(['a_lire']);
  });
  it('S7: each sub-sector is sent to the general provisions', () => {
    expect(having(own('nantes-um', 'UMb3a', 'recul_voie_m'), /UMb3a et UMb3b peut être imposée/).map((r) => r.kind)).toEqual(['renvoi']);
    for (const z of ['UMd1', 'UMd2']) expect(having(own('nantes-um', z, 'retrait_limites_m'), /^(Secteur UMd )?En UMd1 et UMd2, une implantation différente/).map((r) => r.kind), z).toEqual(['renvoi']);
    expect(having(own('nantes-um', 'UMc', 'retrait_limites_m'), /En UMd1 et UMd2/)).toEqual([]);
  });
});

describe('Nantes, zone UE (p. 97 to 99)', () => {
  it.each(['UEi', 'UEm', '1AUEi'])('S3: %s, no biotope coefficient without its condition', (z) => {
    const cbs = having(own('nantes-ue', z, 'pleine_terre_pct'), /CBS\*?\s+de\s+0/);
    expect(cbs.length).toBeGreaterThan(2);
    for (const r of cbs.filter((x) => /CBS\* de 0,[12]/.test(flat(x.quote)))) expect(said(r)).toMatch(/extensions créant au moins 1 000 m2/);
    expect(having(cbs, /CBS\* de 0,1.*aggrave l’artificialisation.*CBS\* de 0,2/)).toHaveLength(1);
    const four = having(cbs, /0,4/);
    expect(four).toHaveLength(1);
    expect(said(four[0])).toMatch(/pôles de services.*Artisanat et commerce de détail.*périmètres tertiaires.*Bureau/);
    expect(flat(having(cbs, /0,3/)[0].quote)).toMatch(/Tout projet de construction neuve/);
  });
});

describe('Nantes, zones US, 2AU and N', () => {
  it.each(['US', 'USgv', '1AUS'])('S4: %s is sent to the general provisions for parking and height', (z) => {
    const sent = own('nantes-us', z).filter((r) => r.kind === 'renvoi' && /dispositions communes à toutes les zones/i.test(flat(r.quote)));
    expect(sent.map((r) => r.key)).toEqual(expect.arrayContaining(['stationnement_per_logement', 'hauteur_max_m']));
    expect(readChapter(page('nantes-us'), z, 1).missing).not.toContain('stationnement');
  });
  it('S6: 2AU, an extension keeps the setback of the building', () => {
    expect(having(own('nantes-2au', '2AU', 'recul_voie_m'), /recul\* au minimum égal à celui de la construction existante/).map((r) => r.kind)).toEqual(['a_lire']);
  });
  it.each(['NclGo', 'Ncl1', 'Nn', 'Nl'])('S6: %s, the height of an extension is not under "Ncl Gohards"', (z) => {
    const ext = having(own('nantes-n', z, 'hauteur_max_m'), /hauteur de l’extension/);
    expect(ext).toHaveLength(2);
    for (const r of ext) expect(flat(r.scope)).not.toMatch(/Gohards/);
  });
});

describe('Valence', () => {
  it('UC1b and UC1c: 9 m, not the 11 m of UC', () => {
    for (const z of ['UC1b', 'UC1c']) expect(values('valence-uc', z, 'hauteur_max_m'), z).toEqual([9]);
    for (const z of ['UC', 'UC1a', 'UC2']) expect(values('valence-uc', z, 'hauteur_max_m'), z).toEqual([11]);
  });
  it('UEb, UEc and UEt have a maximum; UEc1 and UEi1 have none', () => {
    const nr = (z: string) => own('valence-ue', z, 'hauteur_max_m').filter((r) => r.kind === 'non_reglemente').length;
    expect(['UEb', 'UEc', 'UEt', 'UEc1', 'UEi1', 'UE'].map((z) => [z, nr(z), values('valence-ue', z, 'hauteur_max_m')])).toEqual([
      ['UEb', 0, [15]], ['UEc', 0, [10]], ['UEt', 0, [12]], ['UEc1', 1, []], ['UEi1', 1, []], ['UE', 1, []],
    ]);
  });
  it('UA: "hauteur relative non réglementée" is not "hauteur non réglementée"', () => {
    const h = own('valence-ua', 'UA', 'hauteur_max_m');
    expect(h.filter((r) => r.kind === 'non_reglemente')).toEqual([]);
    expect(h.some((r) => r.kind === 'a_lire')).toBe(true);
    expect(values('valence-ua', 'UA', 'hauteur_max_m')).toEqual([17]);
  });
  it('the 60 % of the exceptions is not the rule', () => {
    expect(values('valence-uc', 'UC', 'ces')).toEqual([0.4]);
  });
});

describe('Biarritz', () => {
  it('"9, 50 m" is not 50 m', () => {
    expect(all('biarritz-ua', 'UA').filter((r) => r.value === 50)).toEqual([]);
    expect(having(all('biarritz-ua', 'UA', 'hauteur_max_m'), /9, 50 m/).every((r) => r.kind === 'a_lire')).toBe(true);
  });
  it('UC has its own height; UC* and UCc have theirs', () => {
    expect(values('biarritz-uc', 'UC', 'hauteur_max_m')).toEqual([12, 18]);
    expect(values('biarritz-uc', 'UC*', 'hauteur_max_m')).toEqual([8.5, 14]);
    expect(having(own('biarritz-uc', 'UC', 'hauteur_max_m'), /secteur UC\*, la hauteur des constructions est limitée/)).toEqual([]);
  });
  it('UCc is drawn on a plan: no figure of UC is offered for it', () => {
    for (const k of ['hauteur_max_m', 'ces', 'recul_voie_m', 'retrait_limites_m'] as const) expect(values('biarritz-uc', 'UCc', k), k).toEqual([]);
  });
  it('UDa: 25 % to be read, never the 15 % of UDs; the heights of UDc stay with UDc', () => {
    expect(values('biarritz-ud', 'UDa', 'ces')).toEqual([]);
    expect(having(own('biarritz-ud', 'UDa', 'ces'), /25 %/).map((r) => r.kind)).toEqual(['a_lire']);
    expect(values('biarritz-ud', 'UDs', 'ces')).toEqual([0.15]);
    expect(values('biarritz-ud', 'UDa', 'hauteur_max_m')).toEqual([6, 9.5]);
    expect(values('biarritz-ud', 'UDb', 'hauteur_max_m')).toEqual([9, 12.5]);
  });
});

describe('Saint-Malo: a table with one column, or one group of rows, per sector', () => {
  it('UH1: three heights side by side are to be read', () => {
    for (const z of ['UH1', 'UH2', 'UH3']) {
      expect(values('saintmalo-uh', z, 'hauteur_max_m'), z).toEqual([]);
      expect(own('saintmalo-uh', z, 'hauteur_max_m').some((r) => r.kind === 'a_lire'), z).toBe(true);
    }
    expect(values('saintmalo-uh', 'UH1', 'ces')).toEqual([0.5]);
  });
  it('UAp and UApm: the 70 % of the rows above is to be read', () => {
    for (const z of ['UAp', 'UApm']) {
      expect(values('saintmalo-ua', z, 'ces'), z).toEqual([]);
      expect(all('saintmalo-ua', z, 'ces').some((r) => r.kind === 'a_lire'), z).toBe(true);
    }
  });
});

describe('Aix', () => {
  it('zone 2AU ends where the rules of zones A and N begin', () => {
    const c = findZoneChapter(`${page('aix-2au')}`, '2AU');
    expect(c.text).toMatch(/2AU4\.5/);
    expect(c.text).not.toMatch(/STECAL/);
    const r = readChapter(c.text, '2AU', 1).readings;
    expect(r.filter((x) => x.kind === 'value' && !x.otherSector).map((x) => [x.key, x.value])).toEqual([['recul_voie_m', 4], ['retrait_limites_m', 4], ['hauteur_max_m', 7.5]]);
  });
});

describe('Paris, zone N (p. 208 to 212, 222)', () => {
  it('is read: 2 m from the street and from the neighbour', () => {
    expect(values('paris-n', 'N', 'recul_voie_m')).toEqual([2]);
    expect(values('paris-n', 'N', 'retrait_limites_m')).toEqual([2]);
    expect(own('paris-n', 'N').filter((r) => r.kind === 'plan').map((r) => r.key)).toEqual(['recul_voie_m', 'retrait_limites_m', 'hauteur_max_m']);
  });
  it('"un tiers de l’emprise au sol" is not a height: the limits on height are to be read', () => {
    const h = own('paris-n', 'N', 'hauteur_max_m');
    expect(h.filter((r) => r.kind === 'formula' || r.kind === 'value')).toEqual([]);
    const read = h.filter((r) => r.kind === 'a_lire').map((r) => flat(r.quote)).join(' ');
    expect(read).toMatch(/hauteur des constructions existantes ne doit pas être augmentée/);
    expect(read).toMatch(/plus d’un rez-de-chaussée et un étage/);
  });
});

describe('found again while comparing the two versions', () => {
  it('Biarritz: a height along one avenue is not the rule of the sector', () => {
    const avenue = having(all('biarritz-ug', 'UGi'), /avenue de la Milady/).filter((r) => r.key === 'hauteur_max_m');
    expect(avenue.length).toBeGreaterThan(0);
    expect(avenue.filter((r) => r.kind === 'value' && !r.otherSector)).toEqual([]);
  });
  it('Saint-Malo: "entre 0,60 et 1 mètre" is not a share of the ground', () => {
    expect(having(all('saintmalo-uc', 'UC', 'ces'), /0,60 et 1 mètre/)).toEqual([]);
  });
  it('Paris, zone N: an article without a figure is named, to be read', () => {
    const key: RuleKey[] = ['ces', 'pleine_terre_pct', 'stationnement_per_logement'];
    for (const k of key) expect(all('paris-n', 'N', k).some((r) => r.kind === 'a_lire' || r.kind === 'plan' || r.kind === 'non_reglemente'), k).toBe(true);
  });
});
