import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { reviewBrief } from '../agent/review';
import { blankBrief } from '../brief/brief';
import { buildFeasibilityConfig } from '../brief/feasibilityConfig';
import { choicesOf, forZone, withChoices } from '../kb/choices';
import { rulesText } from '../map-layers/boards';
import { factsOf } from '../map-layers/facts';
import { readProjectFile } from '../project/file';
import { buildDossier, toMarkdown, toPrintHtml } from '../report/dossier';
import { siteSynthesis } from '../site/synthesis';
import { blankRuleSet } from './catalog';
import type { ParcelDossier } from './fetch';
import { isUsableForLogic } from './rules';
import { cannotType, checkTyped as check, fromFile, hasException, judgeTyped, loadTyped, readTyped, rulesOf, saveTyped, scanText, SCANNED, toFile, TYPED, type KeptRule, type TypedFields } from './typed';
import { toFeasibilityPluRules } from './trust';
import { withholdFigures } from './unchecked';

const FILL = 'Le présent règlement s’applique à toutes les constructions de la commune, sans autre indication. ';
const PAGES = [
  '', // a cover
  `DISPOSITIONS APPLICABLES À LA ZONE UC\n${FILL}\nARTICLE UC 10\nLa hauteur maximale des construc-\ntions est fixée à 12,50 mètres à l’égout du toit.\nToutefois, elle est portée à 15 m sur l’avenue.`,
  `${FILL}\n« L’emprise au sol » ne peut excéder 60 % de la superficie du terrain. Un recul de trois mètres au moins est exigé. La construction est limitée à R+3 au plus. Une surface de 1 200 m² est admise.\nLes commerces et les bureaux sont autorisés dans cette zone.`,
  'Planche 4',
];
const TEXT = PAGES.join('\f');
const AFTER = "Exception ou condition juste après la citation : « Toutefois, elle est portée à 15 m sur l'avenue ».";
const checkTyped = (f: TypedFields, text: string | undefined, zoneCode = 'UC', more: object = {}, zones?: object[]) => check(f, text, { tierA: { zoneCode, prescriptions: [], ...more }, zones } as never);
/** What must be ticked, in one string. */
const asked = (c: { ticks: { said: string }[] }) => c.ticks.map((t) => t.said).join(' | ');
const height: TypedFields = { key: 'hauteur_max_m', value: '12,5', unit: 'm', article: 'UC 10', page: '2', quote: 'La hauteur maximale des constructions est fixée à 12,50 mètres à l\'égout du toit.' };
const p3 = (key: string, value: string, unit: string, quote: string): TypedFields => ({ key, value, unit, article: '9', page: '3', quote });
const errs = (f: Partial<TypedFields>, text: string | undefined = TEXT) => checkTyped({ ...height, ...f }, text).errors;

describe('a rule typed by hand: the proof', () => {
  it('finds the words on the page through line breaks, hyphenation, spaces and typographic signs', () => {
    expect(checkTyped(height, TEXT)).toMatchObject({ errors: {}, value: 12.5 });
    expect(checkTyped({ ...height, quote: 'La  hauteur maximale des\nconstruc­tions est fixée à 12,50 mètres à l’égout du toit.' }, TEXT).errors).toEqual({});
  });
  it('says what follows the quote when it changes the rule', () => {
    expect(asked(checkTyped(height, TEXT))).toContain('juste après la citation');
    expect(asked(checkTyped({ ...height, quote: PAGES[1].slice(PAGES[1].indexOf('La hauteur')) }, TEXT))).toContain('dans la citation');
  });
  it('refuses the wrong page, and names the right one', () => {
    expect(errs({ page: '3' }).page).toMatch(/pas à la page 3 du PDF\. Elle est à la page 2/);
    expect(errs({ page: '40' }).page).toContain('4 pages');
  });
  it('names the page of the parcel’s own zone, and refuses the page of another', () => {
    const rule = 'Le coefficient de pleine terre est au minimum de 25 %.';
    const chapter = (z: string) => `DISPOSITIONS APPLICABLES À LA ZONE ${z}\n${FILL.repeat(4)}\n${rule}`;
    const text = ['Sommaire', chapter('UA'), chapter('UB'), chapter('UC'), FILL].join('\f');
    const typed = (page: string) => checkTyped({ key: 'pleine_terre_pct', value: '25', unit: '%', article: '3', page, quote: rule }, text, 'UB');
    expect(typed('5').errors.page).toMatch(/à la page 3\.$/);
    expect(typed('3')).toMatchObject({ errors: {}, notes: [], value: 0.25 });
    expect(typed('4').errors.page).toBe('La page 4 est dans le chapitre de la zone UC, pas de la zone UB.');
    const twice = checkTyped({ key: 'pleine_terre_pct', value: '25', unit: '%', article: '3', page: '5', quote: rule }, text, 'UE');
    expect(twice.errors.page).toContain('aux pages 2, 3 et 4');
  });
  it('refuses words that are nowhere', () => expect(errs({ quote: 'La hauteur maximale des constructions est fixée à 12,50 mètres au faîtage.' }).quote).toContain('Recopiez les mots exacts'));
  it('refuses a figure that is not in the quote, or only in its article number', () => {
    for (const value of ['12', '50', '15', '22']) expect(errs({ value }).value, value).toContain('n’est pas dans la citation');
    expect(checkTyped({ ...height, value: '10', quote: 'ARTICLE UC 10 La hauteur maximale des constructions est fixée' }, TEXT).errors.value).toBeTruthy();
  });
  it('refuses a quote that cuts a number', () => {
    expect(checkTyped(p3('sdp_max_m2', '200', 'm²', '200 m² est admise. Les commerces et les bureaux sont autorisés'), TEXT).errors.quote).toContain('coupe un nombre');
    expect(checkTyped(p3('sdp_max_m2', '200', 'm²', 'Une surface de 1 200 m² est admise.'), TEXT).errors.value).toBeTruthy();
    expect(checkTyped(p3('sdp_max_m2', '1200', 'm²', 'Une surface de 1 200 m² est admise.'), TEXT)).toMatchObject({ errors: {}, value: 1200 });
  });
  it('reads per cent, storeys and simple numbers in words', () => {
    expect(checkTyped(p3('ces', '60', '%', '"L\'emprise au sol" ne peut excéder 60% de la superficie du terrain.'), TEXT)).toMatchObject({ errors: {}, value: 0.6 });
    expect(checkTyped(p3('recul_voie_m', '3', 'm', 'Un recul de trois mètres au moins est exigé.'), TEXT)).toMatchObject({ errors: {}, value: 3 });
    expect(checkTyped(p3('niveaux_max', '3', 'R+', 'La construction est limitée à R+3 au plus.'), TEXT)).toMatchObject({ errors: {}, value: 4 });
    expect(checkTyped(p3('niveaux_max', '3', 'niveaux', 'La construction est limitée à R+3 au plus.'), TEXT).errors.value).toBeTruthy();
    expect(checkTyped(p3('recul_voie_m', '1', 'm', 'Un recul de trois mètres au moins est exigé.'), TEXT).errors.value).toBeTruthy();
  });
  it('takes a text only in the words of the quote', () => {
    const q = 'Les commerces et les bureaux sont autorisés dans cette zone.';
    expect(checkTyped(p3('destinations_autorisees', 'commerces, bureaux', 'texte', q), TEXT)).toMatchObject({ errors: {}, value: ['commerces', 'bureaux'] });
    expect(checkTyped(p3('destinations_autorisees', 'commerces, logements', 'texte', q), TEXT).errors.value).toContain('logements');
  });
  it('asks for every field, each error beside its field', () => {
    expect(Object.keys(checkTyped({ key: '', value: '', unit: '', article: '', page: '', quote: '' }, TEXT).errors).sort()).toEqual(['article', 'key', 'page', 'quote', 'value']);
    expect(errs({ quote: '12,50 mètres' }).quote).toContain('trop courte');
    expect(errs({ quote: 'x '.repeat(900) }).quote).toContain('trop longue');
    expect(errs({ article: '<img src=x onerror=1>' }).article).toBeTruthy();
    expect(errs({ value: 'douze' }).value).toContain('seulement un nombre');
  });
  it('refuses a page without text when others have some; without the document, nothing', () => {
    expect(checkTyped({ ...height, page: '4' }, TEXT).errors.page).toContain('n’a pas de texte lisible');
    expect(checkTyped(height, undefined).errors.quote).toContain('récupérez d’abord');
  });
  it('a scanned document gives a note, not a rule, and its pages are counted right', () => {
    for (const [n, kept] of [[1, '1'], [2, '2'], [80, '80']] as const) {
      const text = scanText('d', { getItem: () => kept } as never)!;
      expect(checkTyped({ ...height, page: String(n) }, text)).toMatchObject({ errors: {}, scan: true });
      expect(checkTyped({ ...height, page: String(n + 1) }, text).errors.page).toContain(`${n} pages`);
      const d = open({ ...kept_(), page: '1', ticks: ['Hauteur mesurée à l’égout du toit.'] }, dossier(), text);
      expect(d.typed![0]).toMatchObject({ scan: true, why: SCANNED, entry: { confirmed: false } });
      expect(d.typed![0].rule).toBeUndefined();
      expect(value(d)).toBeUndefined();
      expect(rulesOf(d).some((r) => isUsableForLogic(r))).toBe(false);
    }
  });
  it('knows an exception when a fold hides one', () => {
    expect(hasException('… 12 m. Toute-\nfois, en secteur a')).toBe(true);
    expect(hasException('12 m, sauf en limite')).toBe(true);
    expect(hasException('Cette disposition n’est pas\napplicable aux annexes')).toBe(true);
    expect(hasException('La hauteur est de 12 m.')).toBe(false);
  });
});

const dossier = (insee = '69386', over: object = {}): ParcelDossier => ({
  parcel: { id: `${insee} AK 0102`, codeInsee: insee, section: 'AK', numero: '0102', contenanceM2: 500 }, terrainAreaM2: 500, rules: blankRuleSet(),
  tierA: { documentType: 'PLUi', zoneCode: 'UC', gpuDocId: 'doc1', partition: 'DU_1', citation: { quote: 'z', url: 'https://x.fr/r.pdf' }, prescriptions: [], servitudes: [], isRnu: false }, ...over,
}) as unknown as ParcelDossier;
const kept: KeptRule = { ...height, key: 'hauteur_max_m', documentId: 'doc1', zoneCode: 'UC', confirmed: true, ticks: ['Hauteur mesurée à l’égout du toit.', AFTER] };
function kept_() { return kept; }
const open = (entry: KeptRule = kept, d = dossier(), text: string | undefined = TEXT) => { d.typed = judgeTyped(d, [entry], text); return d; };
const value = (d: ParcelDossier) => toFeasibilityPluRules(rulesOf(d)).hauteur_max_m;

describe('a rule typed by hand: its place', () => {
  it('counts on its parcel, and leaves the rules of Polis and of the zone untouched', () => {
    const d = open();
    expect(value(d)).toBe(12.5);
    expect(d.rules).toEqual(blankRuleSet());
    const all = rulesOf(d);
    expect(choicesOf(all)).toEqual({});
    expect(forZone(all).every((r) => r.value === null && !r.typed && !r.citation)).toBe(true);
    expect(withChoices(blankRuleSet(), { hauteur_max_m: all.find((r) => r.typed)! }).every((r) => r.value === null)).toBe(true);
  });
  it('is not used when the document, the zone or the town is another, or the text is missing', () => {
    for (const d of [open({ ...kept, documentId: 'doc0' }), open({ ...kept, zoneCode: 'UB' }), open(kept, dossier('75111')), open(kept, dossier('44109')), open(kept, dossier(), ''),
      open({ ...kept, page: '3' }), open({ ...kept, value: '22' }), open({ ...kept, confirmed: false })]) {
      expect(value(d)).toBeUndefined();
      expect(rulesOf(d).some((r) => isUsableForLogic(r))).toBe(false);
    }
    expect(open({ ...kept, documentId: 'doc0' }).typed![0].why).toContain('a changé');
  });
  it('is offered only outside the checked towns, and never in a PSMV or without a document', () => {
    expect(cannotType(dossier())).toBeNull();
    const a = dossier().tierA;
    for (const d of [dossier('75111'), dossier('44109'), dossier('69386', { tierA: { ...a, documentType: 'PSMV' } }), dossier('69386', { tierA: { ...a, isRnu: true } }), dossier('69386', { tierA: { ...a, gpuDocId: undefined } })]) expect(cannotType(d)).toBeTruthy();
  });
  it('the withdrawal of old values stays, with its message, beside it', () => {
    const old = blankRuleSet().map((r) => (r.key === 'ces' || r.key === 'hauteur_max_m' ? { ...r, value: 1, provenance: 'confirmed' as const, confirmed: true, citation: { quote: 'q', article: '1' } } : r));
    const d = open(kept, dossier('69386', { rules: withholdFigures(old) }));
    expect(toFeasibilityPluRules(rulesOf(d))).toEqual({ hauteur_max_m: 12.5 });
    expect(rulesOf(d).find((r) => r.key === 'ces')!.review).toBeTruthy();
    expect(d.rules.find((r) => r.key === 'hauteur_max_m')!.review).toBeTruthy();
  });
});

describe('a rule typed by hand: said everywhere', () => {
  it('in the exports, with article, page, quote and link', () => {
    for (const make of [toMarkdown, toPrintHtml]) {
      const out = make(buildDossier(open(), null));
      for (const s of [TYPED, 'UC 10', 'p. 2', '12,50 mètres', 'https://x.fr/r.pdf']) expect(out).toContain(s);
      expect(out).toContain('Exception ou condition');
      const waiting = make(buildDossier(open({ ...kept, confirmed: false }), null));
      expect(waiting).toContain('non utilisée');
      expect(waiting).not.toContain('12,5 m');
    }
  });
  it('escapes what was typed', () => {
    const quote = 'La hauteur est de <script>alert(1)</script> 12,5 mètres au faîtage.';
    const out = toPrintHtml(buildDossier(open({ ...kept, quote, ticks: ['Hauteur mesurée au faîtage.', AFTER] }, dossier(), TEXT.replace('La hauteur', `${quote}\nLa hauteur`)), null));
    expect(out).toContain('&lt;script&gt;');
    expect(out).not.toContain('<script>');
  });
  it('in the synthesis of the site and of the brief, and on the map', () => {
    expect(siteSynthesis(open(), null).at(-1)!.text).toContain('dont 1 saisie par une personne');
    expect(factsOf(open(), null).find((f) => f.id === 'regles')).toMatchObject({ value: '1 sur 12', detail: expect.stringContaining('confirmée sur cet ordinateur, dont 1 saisie par une personne') });
    const [line] = rulesText(open()).filter((x) => x.startsWith('✓'));
    for (const s of [TYPED, '12,50 mètres', 'https://x.fr/r.pdf', 'Exception ou condition']) expect(line).toContain(s);
  });
  it('in the brief review and in the file for the engine', () => {
    const d = open();
    const all = rulesOf(d);
    const rules = toFeasibilityPluRules(all);
    const brief = { ...blankBrief('x'), targetHeightM: 20 };
    const flag = reviewBrief({ brief, rules, all, tierA: d.tierA, terrainAreaM2: 500, site: null }).flags.find((f) => f.title.includes('Hauteur'))!;
    for (const s of [TYPED, 'UC 10', 'p. 2', '12,50 mètres', 'Exception ou condition']) expect(flag.detail).toContain(s);
    expect(buildFeasibilityConfig(rules, brief, 500, all)).toMatchObject({ plu: { hauteur_max_m: 12.5 }, plu_saisies: [{ regle: 'hauteur_max_m', origine: TYPED, article: 'UC 10', page: 2, a_verifier: expect.stringContaining('à l’égout du toit') }] });
    expect('plu_saisies' in buildFeasibilityConfig(rules, brief, 500)).toBe(false);
  });
});

describe('a rule typed by hand: kept and carried', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, key: () => null, get length() { return m.size; } } as unknown as Storage; };
  it('stays with its parcel in this browser', () => {
    const s = store();
    expect(saveTyped('A', [kept], s)).toBe(true);
    expect(loadTyped('A', s)).toEqual([kept]);
    expect(loadTyped('B', s)).toEqual([]);
    saveTyped('A', [], s);
    expect(loadTyped('A', s)).toEqual([]);
    s.setItem('polis.saisie.A', '[{"key":"hauteur_max_m"}]');
    expect(loadTyped('A', s)).toEqual([]);
  });
  const file = (typedRules: unknown) => JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: '69386 AK 0102', at: [4.8, 45.7] }, drawing: null, brief: null, streetWidthM: null, typedRules });
  it('goes through a .polis file, marked, and waits for a person where it is opened', () => {
    const [out] = toFile(open().typed!.map((t) => t.entry));
    expect(out.origin).toBe(TYPED);
    expect(out).not.toHaveProperty('confirmed');
    const back = readProjectFile(file([out])).typedRules!;
    expect(fromFile(back, [])).toEqual([{ ...kept, ticks: undefined, confirmed: false }]);
    expect(fromFile(back, [kept])).toEqual([kept]); // the very rule confirmed here
    expect(fromFile(back, [{ ...kept, value: '12' }])[0].confirmed).toBe(false);
  });
  it('a file cannot confirm its own rule, nor lie about the page', () => {
    const back = readProjectFile(file([{ ...kept, confirmed: true, atTable: true, unread: true, checked: true, scan: false, rule: {} }])).typedRules!;
    expect(back[0]).toEqual({ ...height, documentId: 'doc1', zoneCode: 'UC' });
    expect(value(open(fromFile(back, [])[0]))).toBeUndefined();
    const lie = readProjectFile(file([{ ...kept, quote: 'La hauteur maximale est fixée à 12,50 mètres partout et toujours' }])).typedRules!;
    expect(open({ ...lie[0], confirmed: true }).typed![0]).toMatchObject({ why: expect.stringContaining('n’est pas à la page') });
  });
  it.each<[string, unknown]>([['no list', {}], ['too many', Array(13).fill(kept)], ['twice the same', [kept, kept]], ['unknown rule', [{ ...kept, key: '__proto__' }]], ['long quote', [{ ...kept, quote: 'x'.repeat(1501) }]],
    ['long article', [{ ...kept, article: 'x'.repeat(61) }]], ['number for a value', [{ ...kept, value: 12 }]], ['no document', [{ ...kept, documentId: '' }]], ['control signs', [{ ...kept, article: 'a\u0000b' }]]])('refuses a file with %s', (_n, list) => {
    expect(() => readTyped(list)).toThrow();
    expect(() => readProjectFile(file(list))).toThrow(/abîmé \(règles saisies\)/);
  });
});

it('no tool of the assistant or of MCP can write one', () => {
  for (const dir of ['src/chat', 'server']) for (const f of readdirSync(dir).filter((x) => /\.ts$/.test(x) && !/test/.test(x))) {
    expect(readFileSync(`${dir}/${f}`, 'utf8'), f).not.toMatch(/saveTyped|judgeTyped|onSaveTyped|onConfirmTyped|polis\.saisie|fromFile/);
  }
});

describe('what the review of 27 December 2026 got through', () => {
  const body = [
    `${'x '.repeat(30)}\nDISPOSITIONS APPLICABLES À LA ZONE UC`,
    `ARTICLE UC 10
En secteur UCa :
La hauteur est limitée à 9 mètres au plus.
Toutefois, la hauteur est portée à 15 mètres sur l’avenue du port.
ARTICLE UC 6
Les constructions sont implantées à 5 m au moins de l’alignement, et la surface de vente est de 300 m² par lot.
Un retrait minimal de 4 mètres est exigé en limite séparative.
${'La règle est complète '.repeat(30)}
La hauteur maximale est de 12 m au faîtage.`,
    `Sauf dans les secteurs UCb où elle est de 8 m. ${'z '.repeat(60)}`,
    `ARTICLE UC 9
L’emprise au sol des constructions doit être au plus égale à 75% de la superficie totale du terrain et de 60% dans le sous-secteur UCb1.
Il est fixé une emprise au sol minimale à respecter de 50% de l’unité foncière, sans excéder 70%.
La hauteur maximale des clôtures sur rue ou sur emprise publique sera de 2 m
5 mètres par rapport à l'alignement, lorsque la plate-forme de la voie est au moins égale à 10 mètres.
Une distance de 4 m est imposée le long des cours d'eau.
Un recul maximum de 6 m de l’alignement est admis.
La hauteur d'une construction ne peut excéder 4 niveaux et 12 mètres à l'égout de toiture, et 18 mètres au faîtage.
UC : 21 mètres de hauteur ; UCa : 13 mètres de hauteur ; UC+ : 27 mètres de hauteur
Une place de stationnement par tranche de 60 m² de surface de plancher est exigée.
Le recul est de 15 m 50 sur la voie de desserte.`,
    `${FILL}\nDISPOSITIONS APPLICABLES À LA ZONE UE\n${FILL}\nARTICLE UE 10\nLa hauteur des constructions de cette zone est de 30 mètres.`,
    `LEXIQUE\n${FILL}\nLa hauteur des constructions existantes est de 11 mètres.`,
  ].join('\f');
  const on = (key: string, v: string, unit: string, page: string, quote: string, article = 'UC 10', ...rest: [object?, object[]?]) => checkTyped({ key, value: v, unit, article, page, quote }, body, 'UC', ...rest);

  it.each<[string, ReturnType<typeof on>, RegExp]>([
    ['another sector’s figure', on('ces', '60', '%', '4', 'L’emprise au sol des constructions doit être au plus égale à 75% de la superficie totale du terrain et de 60% dans le sous-secteur UCb1.'), /secteur UCb1/],
    ['the figure of UC+', on('hauteur_max_m', '27', 'm', '4', 'UC : 21 mètres de hauteur ; UCa : 13 mètres de hauteur ; UC+ : 27 mètres de hauteur'), /secteur UC\+/],
    ['a minimum for a maximum', on('ces', '50', '%', '4', 'Il est fixé une emprise au sol minimale à respecter de 50% de l’unité foncière, sans excéder 70%.'), /est un minimum/],
    ['a maximum for a setback', on('recul_voie_m', '6', 'm', '4', 'Un recul maximum de 6 m de l’alignement est admis.'), /est un maximum/],
    ['a fence', on('hauteur_max_m', '2', 'm', '4', 'La hauteur maximale des clôtures sur rue ou sur emprise publique sera de 2 m'), /clôtures/],
    ['a stream', on('recul_voie_m', '4', 'm', '4', 'Une distance de 4 m est imposée le long des cours d\'eau.'), /cours d'eau/],
    ['the width of the road', on('recul_voie_m', '10', 'm', '4', '5 mètres par rapport à l\'alignement, lorsque la plate-forme de la voie est au moins égale à 10 mètres.'), /condition/],
    ['a setback for a height', on('hauteur_max_m', '5', 'm', '2', 'Les constructions sont implantées à 5 m au moins de l’alignement'), /la voie/],
    ['a side setback for the street', on('recul_voie_m', '4', 'm', '2', 'Un retrait minimal de 4 mètres est exigé en limite séparative.'), /des limites séparatives/],
    ['storeys as metres', on('hauteur_max_m', '4', 'm', '4', 'La hauteur d\'une construction ne peut excéder 4 niveaux et 12 mètres à l\'égout de toiture, et 18 mètres au faîtage.'), /pas suivi de « m »/],
    ['metres as storeys', on('niveaux_max', '12', 'niveaux', '4', 'La hauteur d\'une construction ne peut excéder 4 niveaux et 12 mètres à l\'égout de toiture, et 18 mètres au faîtage.'), /pas suivi de « niveaux »/],
    ['metres as a floor area', on('sdp_max_m2', '5', 'm²', '2', 'Les constructions sont implantées à 5 m au moins de l’alignement, et la surface de vente est de 300 m² par lot.'), /pas suivi de « m² »/],
    ['one place for 60 m² as for 100 m²', on('stationnement_per_100m2_sdp', '1', 'places pour 100 m²', '4', 'Une place de stationnement par tranche de 60 m² de surface de plancher est exigée.'), /^Cette norme ne peut pas être saisie ; notez-la dans le brief\.$/],
    ['15 m 50 as 15 m', on('recul_voie_m', '15', 'm', '4', 'Le recul est de 15 m 50 sur la voie de desserte.'), /pas suivi de « m »/],
    ['another zone’s chapter', on('hauteur_max_m', '30', 'm', '5', 'La hauteur des constructions de cette zone est de 30 mètres.'), /chapitre de la zone UE/],
    ['zero', on('hauteur_max_m', '0', 'm', '2', 'La hauteur est limitée à 9 mètres au plus.'), /n’est pas dans la citation/],
  ])('refuses %s', (_n, got, why) => {
    expect(Object.values(got.errors).join(' ')).toMatch(why);
    expect(got).toMatchObject({ ticks: [] });
    expect(got.value).toBeUndefined();
  });
  it('asks a tick for what only a person can say', () => {
    const next = on('hauteur_max_m', '12', 'm', '2', 'La hauteur maximale est de 12 m au faîtage.', 'UZ 99');
    expect(asked(next)).toContain('au début de la page suivante');
    expect(asked(next)).toContain('Hauteur mesurée au faîtage.');
    expect(asked(next)).toContain('« UZ 99 » ; il lit UC 6');
    const under = on('hauteur_max_m', '9', 'm', '2', 'La hauteur est limitée à 9 mètres au plus.');
    expect(under.ticks.find((t) => t.special)!.said).toContain('En secteur UCa');
    expect(asked(under)).not.toContain('numéro d’article');
    expect(asked(on('hauteur_max_m', '15', 'm', '2', 'Toutefois, la hauteur est portée à 15 mètres sur l’avenue du port.'))).toContain("près du nombre : « Toutefois, la hauteur est portée à 15 mètres sur l'avenue du port »");
    expect(asked(on('hauteur_max_m', '18', 'm', '4', 'La hauteur d\'une construction ne peut excéder 4 niveaux et 12 mètres à l\'égout de toiture, et 18 mètres au faîtage.'))).not.toContain('plusieurs nombres'); // not "several figures" too: the level tells it
    expect(asked(on('hauteur_max_m', '11', 'm', '6', 'La hauteur des constructions existantes est de 11 mètres.'))).toContain('n’est pas dans le chapitre de la zone UC');
    const other = on('hauteur_max_m', '12', 'm', '2', 'La hauteur maximale est de 12 m au faîtage.', 'UC 10', { prescriptions: ['OAP Garibaldi'], planRules: [{ key: 'hauteur_max_m', text: 'Max-25' }] }, [{ zoneCode: 'UC' }, { zoneCode: 'UPr' }, { zoneCode: 'N', limitOnly: true }]);
    for (const s of ['Max-25', 'OAP', '2 zones : UC, UPr.']) expect(asked(other)).toContain(s);
    expect(asked(checkTyped({ ...height, page: '2' }, TEXT, 'UZ'))).toBe('');
  });
  it('a rule counts only with every box ticked, and a sector’s rule says it everywhere', () => {
    const entry: KeptRule = { key: 'hauteur_max_m', value: '9', unit: 'm', article: 'UC 10', page: '2', quote: 'La hauteur est limitée à 9 mètres au plus.', documentId: 'doc1', zoneCode: 'UC', confirmed: true };
    expect(value(open(entry, dossier(), body))).toBeUndefined();
    const ticks = open(entry, dossier(), body).typed![0].ticks.map((t) => t.said);
    expect(value(open({ ...entry, ticks: ticks.slice(1) }, dossier(), body))).toBeUndefined();
    const d = open({ ...entry, ticks }, dossier(), body);
    expect(value(d)).toBe(9);
    expect(rulesOf(d).find((r) => r.typed)!.special).toBe(true);
    expect(toMarkdown(buildDossier(d, null))).toContain('secteur ou cas particulier');
    // The plan changed since: the question comes back.
    const later = dossier();
    later.tierA.planRules = [{ key: 'hauteur_max_m', text: 'Max-7' }];
    expect(value(open({ ...entry, ticks }, later, body))).toBeUndefined();
  });
});

describe('what the second review got through', () => {
  const pages = [
    `${FILL}\nDISPOSITIONS APPLICABLES À LA ZONE UH`,
    `ARTICLE UH 10
Hauteur maximale autorisée (H)*
UH1 UH2 UH3
Hauteur absolue (HA) ≤ 11 m (HA) ≤ 14 m (HA) ≤ 18 m
Hauteur au droit des limites (HD) ≤ 7 m (HD) ≤ 9 m
${FILL.repeat(5)}
Le stockage et le dépôt doivent être limités à une hauteur maximale de 4 mètres à compter du terrain naturel.
Les affouillements et exhaussements du sol sont limités à une hauteur de 2 mètres au plus.
La hauteur maximale des constructions annexes est fixée à 3,5 mètres au faîtage.
Les annexes sont implantées à 1 mètre au moins de la limite séparative.
La hauteur maximale des constructions, y compris les constructions annexes, est fixée à 13 mètres au faîtage.
${FILL.repeat(5)}
- UH : 14,00 mètres
- UH c : 19,40 mètres
- UH d : 11,30 mètres
${FILL.repeat(5)}
L’emprise au sol est limitée à 60 % du terrain. Ce maximum peut être porté à :
70% pour les constructions à usage exclusif de commerces ou d’équipements collectifs.
${FILL.repeat(5)}
Les hauteurs peuvent être majorées d’une hauteur maximale de 1,50 m sur la voie.
${FILL.repeat(5)}
Le retrait est au moins égal à la moitié de la hauteur de façade de la construction, avec un minimum de 2 mètres.
${FILL.repeat(5)}
Une place de stationnement est exigée par logement ou par tranche de 60 m² de surface.`,
    FILL,
  ].join('\f');
  const row = 'Hauteur absolue (HA) ≤ 11 m (HA) ≤ 14 m (HA) ≤ 18 m';
  const on = (key: string, v: string, unit: string, quote: string, zone = 'UH1') => checkTyped({ key, value: v, unit, article: 'UH 10', page: '2', quote }, pages, zone);
  const why = (c: ReturnType<typeof on>) => Object.values(c.errors).join(' ');

  it('the figures of stored soil, dug or raised ground and annexes are not those of the building', () => {
    expect(why(on('hauteur_max_m', '4', 'm', 'Le stockage et le dépôt doivent être limités à une hauteur maximale de 4 mètres à compter du terrain naturel.'))).toContain('parle d’autre chose (« stockage »)');
    expect(why(on('hauteur_max_m', '2', 'm', 'Les affouillements et exhaussements du sol sont limités à une hauteur de 2 mètres au plus.'))).toContain('affouillements');
    expect(why(on('hauteur_max_m', '3,5', 'm', 'La hauteur maximale des constructions annexes est fixée à 3,5 mètres au faîtage.'))).toContain('constructions annexes');
    expect(why(on('retrait_limites_m', '1', 'm', 'Les annexes sont implantées à 1 mètre au moins de la limite séparative.'))).toContain('annexes');
    expect(why(on('hauteur_max_m', '13', 'm', 'La hauteur maximale des constructions, y compris les constructions annexes, est fixée à 13 mètres au faîtage.'))).toBe('');
  });
  it('a figure that is raised, or for one use only, is an exception, in the words of the page', () => {
    expect(asked(on('ces', '70', '%', '70% pour les constructions à usage exclusif de commerces ou d’équipements collectifs.'))).toContain('Exception ou condition près du nombre : « Ce maximum peut être porté à : 70%');
    expect(asked(on('hauteur_max_m', '1,50', 'm', 'Les hauteurs peuvent être majorées d’une hauteur maximale de 1,50 m sur la voie.'))).toContain('peuvent être majorées');
    expect(asked(checkTyped(p3('ces', '60', '%', '« L’emprise au sol » ne peut excéder 60 % de la superficie du terrain.'), TEXT))).not.toContain('Exception');
  });
  it('a setback measured by the height is a setback', () => {
    expect(on('retrait_limites_m', '2', 'm', 'Le retrait est au moins égal à la moitié de la hauteur de façade de la construction, avec un minimum de 2 mètres.')).toMatchObject({ errors: {}, value: 2 });
  });
  it('a row of a table: each figure belongs to its column, and the right one is named', () => {
    expect(why(on('hauteur_max_m', '14', 'm', row))).toBe('Dans ce tableau, le nombre du secteur UH1 est 11, pas 14.');
    expect(why(on('hauteur_max_m', '18', 'm', row))).toContain('UH1 est 11');
    expect(asked(on('hauteur_max_m', '11', 'm', row))).toBe('Tableau : Polis lit 11 dans la colonne UH1.');
    expect(asked(on('hauteur_max_m', '18', 'm', row, 'UH3'))).toContain('colonne UH3');
    expect(why(on('hauteur_max_m', '14', 'm', 'absolue (HA) ≤ 11 m (HA) ≤ 14 m'))).toContain('UH1 est 11'); // a part of the row
    expect(why(on('hauteur_max_m', '11', 'm', row, 'UH4'))).toContain('n’a pas de colonne pour la zone UH4');
  });
  it('fewer figures than columns: the person says which, and only the parcel’s own column opens the button', () => {
    const c = on('hauteur_max_m', '9', 'm', 'Hauteur au droit des limites (HD) ≤ 7 m (HD) ≤ 9 m');
    expect(c.errors).toEqual({});
    expect(c.ticks.find((x) => x.choices)).toMatchObject({ choices: ['UH1', 'UH2', 'UH3'], answer: 'UH1' });
    expect(asked(c)).not.toContain('plusieurs nombres');
  });
  it('"UH c" is sector UHc', () => {
    const list = '- UH : 14,00 mètres\n- UH c : 19,40 mètres\n- UH d : 11,30 mètres';
    expect(why(on('hauteur_max_m', '19,40', 'm', list, 'UH'))).toContain('secteur UHc');
    expect(why(on('hauteur_max_m', '14', 'm', list, 'UH'))).toBe('');
    expect(why(on('hauteur_max_m', '19,40', 'm', list, 'UHc'))).toBe('');
    expect(why(on('hauteur_max_m', '19,40', 'm', list, 'UHd'))).toContain('secteur UHc');
  });
  it('a parking norm by area has no unit here: it goes to the brief', () => {
    const quote = 'Une place de stationnement est exigée par logement ou par tranche de 60 m² de surface.';
    expect(why(on('stationnement_per_100m2_sdp', '1', 'places pour 100 m²', quote))).toBe('Cette norme ne peut pas être saisie ; notez-la dans le brief.');
  });
});
