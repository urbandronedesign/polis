import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHECKED_TOWNS, CITIES, isCheckedTown, NOT_VERIFIED } from '../data/cities';
import { findZoneChapter } from '../kb/chunk';
import { factsOf } from '../map-layers/facts';
import { buildDossier, toMarkdown } from '../report/dossier';
import { siteSynthesis } from '../site/synthesis';
import { connectPolis } from '../chat/mcp';
import { createTools } from '../chat/tools';
import { blankRuleSet } from './catalog';
import type { ParcelDossier } from './fetch';
import { READER_VERSION, readChapter, retainReading, withReadings, type Reading } from './readings';
import { restoreRules } from './reread';
import { confirmRule, isUsableForLogic, type PluRule } from './rules';
import { toFeasibilityPluRules } from './trust';
import { NO_FIGURES, NO_FIGURES_WHY, readFor } from './unchecked';

const page = (name: string) => readFileSync(new URL(`./__fixtures__/pages/${name}.txt`, import.meta.url), 'utf8');
const at = (codeInsee: string, over: Partial<ParcelDossier['tierA']> = {}): ParcelDossier => ({
  parcel: { id: `${codeInsee} AB 0001`, codeInsee, section: 'AB', numero: '0001', contenanceM2: 500, geometry: { type: 'Point', coordinates: [4.9, 44.9] } } as unknown as ParcelDossier['parcel'],
  terrainAreaM2: 500, geometryAreaM2: 500,
  tierA: { documentType: 'PLU', zoneCode: 'UC1b', gpuDocId: 'doc', partition: `DU_${codeInsee}`, prescriptions: [], servitudes: [], isRnu: false, citation: { quote: 'z', url: 'https://example.org/r.pdf' }, ...over },
  rules: blankRuleSet(),
});
const VALENCE = at('26362');
const flat = (s: string) => s.replace(/\s+/g, ' ');

/** As the app stored them before: read with figures, one retained by the user, one confirmed from the local AI. */
function kept(): PluRule[] {
  const rules = withReadings(blankRuleSet(), readChapter(page('valence-uc'), 'UC1b', 70).readings);
  return rules.map((r) => {
    if (r.key === 'hauteur_max_m') return retainReading(r, r.readings!.findIndex((x) => x.kind === 'value' && !x.otherSector));
    if (r.key === 'recul_voie_m') return confirmRule({ ...r, value: 77, provenance: 'confirmed', citation: { quote: 'soixante-dix-sept', article: 'UC 6' } });
    return r;
  });
}

describe('the list of checked towns', () => {
  it('is Paris and the 24 communes of Nantes Métropole, nobody else', () => {
    expect(CHECKED_TOWNS.map((t) => t.name)).toEqual(['Paris', 'Nantes Métropole']);
    expect(CHECKED_TOWNS[1].communes).toHaveLength(24);
    expect(CHECKED_TOWNS[1].communes).toEqual(CITIES[0].communes);
    for (const c of ['75056', '75104', '44109', '44198']) expect(isCheckedTown(c), c).toBe(true);
    for (const c of ['69123', '33063', '26362', '64102', '44184', '7505', '']) expect(isCheckedTown(c), c).toBe(false);
  });
  it('is the only door: nothing in the app reads a chapter without it', () => {
    const src = new URL('../', import.meta.url);
    const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
    const callers = files.filter((f) => /\breadChapter\b/.test(readFileSync(new URL(f.replace(/\\/g, '/'), src), 'utf8'))).map((f) => f.replace(/\\/g, '/')).sort();
    expect(callers).toEqual(['plu/readings.ts', 'plu/unchecked.ts']);
  });
});

describe('a town outside the list', () => {
  const zones: [string, string][] = [['valence-uc', 'UC1b'], ['valence-ue', 'UEb'], ['biarritz-uc', 'UC'], ['biarritz-ud', 'UDa'], ['saintmalo-uh', 'UH1'], ['aix-2au', '2AU'], ['nantes-n', 'N']];
  it.each(zones)('%s, %s: articles to read, no figure, no formula, no "non réglementé"', (name, zone) => {
    const { readings } = readFor(VALENCE, `${page(name)}\f`, zone, 1); // a page break: the page is known
    expect(readings.length).toBeGreaterThan(0);
    for (const r of readings) {
      expect(r.kind).toBe('a_lire');
      expect(r).not.toHaveProperty('value');
      expect(r.article).toBeTruthy();
      expect(r.page).toBeGreaterThan(0);
      expect(flat(page(name))).toContain(flat(r.quote));
    }
    const rules = withReadings(blankRuleSet(), readings);
    for (const rule of rules) for (let i = 0; i < (rule.readings?.length ?? 0); i++) expect(retainReading(rule, i, {}, true)).toBe(rule);
  });
  it('keeps the figures inside the quote', () => {
    const heights = readFor(VALENCE, page('valence-uc'), 'UC1b', 70).readings.filter((r) => r.key === 'hauteur_max_m');
    expect(flat(heights.map((r) => r.quote).join(' '))).toMatch(/UC1b et UC1c : R\+1 dans la limite de 9 mètres/);
  });
  it('a checked town is read as before', () => {
    for (const [code, name, zone] of [['44109', 'nantes-um', 'UMb3b'], ['75056', 'paris-n', 'N']]) expect(readFor(at(code), page(name), zone, 1)).toEqual(readChapter(page(name), zone, 1));
  });
});

describe('values kept before, in a town outside the list', () => {
  const opened = (version: number | undefined, text?: string) => {
    const d = at('26362');
    d.rules = restoreRules(d, kept(), version, text).rules;
    return d;
  };
  it('are withdrawn at any version, with or without the text, and the reason is given', () => {
    const before = kept();
    expect(before.filter((r) => r.confirmed)).toHaveLength(2);
    for (const version of [undefined, 7, READER_VERSION]) for (const text of [undefined, page('valence-uc')]) {
      const { rules } = opened(version, text);
      expect(rules.every((r) => r.value === null && !r.confirmed)).toBe(true);
      expect(rules.filter((r) => r.review).map((r) => [r.key, r.review!.value, r.review!.why])).toEqual([['hauteur_max_m', 9, NO_FIGURES_WHY], ['recul_voie_m', 77, NO_FIGURES_WHY]]);
      expect(rules.flatMap((r) => r.readings ?? []).every((r) => r.kind === 'a_lire')).toBe(true);
    }
    expect(restoreRules(at('44109'), before, READER_VERSION, undefined).rules).toBe(before);
  });
  it('do not feed the brief and feasibility', () => {
    const d = opened(7);
    expect(toFeasibilityPluRules(kept())).toMatchObject({ hauteur_max_m: 9, recul_voie_m: 77 });
    expect(toFeasibilityPluRules(d.rules)).toEqual({});
    expect(d.rules.some(isUsableForLogic)).toBe(false);
    const said = siteSynthesis(d, null).find((p) => p.label === 'Règles')!.text;
    expect(said).toContain('aucune règle retenue');
    expect(said).toContain('2 valeurs retirées');
  });
  it('do not feed the chat, which says why', async () => {
    const d = opened(7);
    const host = await connectPolis(createTools({ dossier: () => d, site: () => null, workshop: () => null, reglementText: async () => undefined, geocode: async () => [], openParcel: async () => {}, approve: async () => false }));
    const r = await host.call('regles_plu', { regle: 'recul_voie_m' }, new AbortController().signal);
    const said = JSON.parse(r.text);
    expect(said.sans_chiffres).toContain(NO_FIGURES);
    expect(said.regles[0]).toMatchObject({ valeur: 'non déterminé', a_revoir: expect.stringContaining(NO_FIGURES_WHY) });
    expect(r.text).not.toContain('77');
    expect(JSON.stringify(r.sources)).not.toContain('77');
  });
  it('do not feed the map', () => {
    const fact = (d: ParcelDossier) => factsOf(d, null).find((f) => f.id === 'regles')!;
    expect(fact({ ...at('44109'), rules: kept() }).value).toMatch(/^2 sur/);
    expect(fact(opened(7))).toMatchObject({ value: expect.stringMatching(/^0 sur/), state: 'none' });
    expect(fact(opened(7, page('valence-uc'))).detail).toContain('à lire dans le règlement');
  });
  it('do not feed the exports', () => {
    const md = (d: ParcelDossier) => toMarkdown(buildDossier(d, null));
    expect(md({ ...at('44109'), rules: kept() })).toContain('77');
    const out = md(opened(7, page('valence-uc')));
    expect(out).not.toContain('77');
    expect(out).toContain('Aucune règle confirmée');
    expect(out).toContain(NO_FIGURES);
    expect(out).not.toContain('« non réglementé »');
  });
});

describe('a chapter ends where another zone begins', () => {
  const refs = (r: Reading[]) => [...new Set(r.map((x) => x.article))];
  it('Troyes: 1AUAA stops before zones 2AU and NE', () => {
    const c = findZoneChapter(page('troyes-1au'), '1AUAA');
    expect(page('troyes-1au')).toMatch(/ARTICLE 2AU 1[\s\S]*ARTICLE NE 10/);
    expect(c.text).not.toMatch(/ZONE 2AU|ARTICLE 2AU|ARTICLE NE/);
    const read = refs(readFor(VALENCE, c.text, '1AUAA', 237).readings);
    expect(read).toContain('AU 10');
    expect(read.every((a) => a.startsWith('AU'))).toBe(true);
  });
  it('Colmar: 1AUc stops before zone 1AUY', () => {
    const c = findZoneChapter(page('colmar-1au'), '1AUc');
    expect(page('colmar-1au')).toMatch(/Article 1 - 1AUY/);
    expect(c.text).toMatch(/Article 10 - 1AU -/);
    expect(c.text).not.toMatch(/1AUY - |zone 1AUY/);
  });
});

it('"Lecture non vérifiée" is one sentence, whatever the town', () => {
  expect(CITIES[0].documentNotes(undefined, undefined)[0]).toBe(NOT_VERIFIED);
  expect(NOT_VERIFIED).not.toMatch(/Nantes/);
});
