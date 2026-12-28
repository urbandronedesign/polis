import { describe, expect, it } from 'vitest';
import { DISCLAIMER } from '../plu/rules';
import { withText } from './draft';
import { docx, type Images } from './docx';
import { dossier, facts, NOTES, NOW, site } from './fixture';
import { buildDocument, greyed, type DocInput } from './model';
import { fitScaleOf, outlineOf } from './outline';
import { blankConclusion, blankSettings, type Settings } from './saved';
import { crc32, zip } from './zip';

const list = facts();
const rule = list.find((f) => f.rule)!;
const input = (settings: Partial<Settings> = {}, over: Partial<DocInput> = {}): DocInput => ({ dossier: dossier(), site: site(), settings: { ...blankSettings(), ...settings }, conclusion: blankConclusion(), pictures: [], student: NOTES, facts: list, maps: [], now: NOW, ...over });
const SHEET = '<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210"><rect width="10" height="10" fill="#2f5170"/></svg>';

describe('the parts', () => {
  it('follow the order and the choice of the person; every heading of the dossier has its place', () => {
    const parts = blankSettings().parts.map((p) => ({ ...p, on: p.id !== 'vent' })).reverse();
    const m = buildDocument(input({ parts }));
    const ids = m.parts.map((p) => p.id);
    expect(ids[0]).toBe('sources');
    expect(ids).not.toContain('vent');
    expect(ids).toEqual(expect.arrayContaining(['resume', 'relief', 'soleil', 'climat', 'acces', 'risques', 'zonage', 'reglement', 'releve']));
  });
  it('mark each part where a rule can be read', () => {
    const m = buildDocument(input());
    for (const id of ['resume', 'zonage', 'reglement']) expect(m.parts.find((p) => p.id === id)!.plu).toBe(true);
    expect(m.advice).toBe(DISCLAIMER);
  });
  it('list the sources of what is printed, and no others', () => {
    const only = (id: string) => blankSettings().parts.map((p) => ({ ...p, on: p.id === id || p.id === 'sources' }));
    const text = JSON.stringify(buildDocument(input({ parts: only('acces') })).parts.at(-1));
    expect(text).toContain('OpenStreetMap');
    expect(text).not.toMatch(/Géorisques|Météo-France/);
  });
  it('a map that was not drawn is said, with its reason', () => {
    const m = buildDocument(input({}, { maps: [{ id: 'x', title: 'Bruit', why: 'non récupéré (connexion impossible)' }, { id: 'y', title: 'Bâti', svg: SHEET, w: 297, h: 210, source: 'IGN', plu: false }] }));
    const p = m.parts.find((x) => x.id === 'cartes')!;
    expect(JSON.stringify(p)).toContain('Bruit : non récupéré (connexion impossible)');
    expect(p.blocks.filter((b) => b.kind === 'sheet')).toHaveLength(1);
  });
});

describe('the conclusion on paper', () => {
  it('prints the official words with the rule, and numbers the facts from 1', () => {
    const c = withText(blankConclusion(), 'contraintes', `Vous avez retenu une hauteur maximale de 18 m [${rule.n}].`, list);
    const p = buildDocument(input({}, { conclusion: c })).parts.find((x) => x.id === 'conclusion')!;
    expect(p.plu).toBe(true);
    const cited = p.blocks.find((b) => b.kind === 'cited')!;
    expect(cited.kind === 'cited' && cited.sentences[0].notes).toEqual([1]);
    expect(JSON.stringify(p)).toContain('fixée à 18 mètres');
  });
  it('never prints a rule that was not retained', () => {
    const c = withText(blankConclusion(), 'contraintes', 'La hauteur maximale est de 25 m.', list);
    c.seen = ['La hauteur maximale est de 25 m.'];
    const p = JSON.stringify(buildDocument(input({}, { conclusion: c })).parts.find((x) => x.id === 'conclusion'));
    expect(p).not.toContain('25 m');
    expect(p).toContain('Phrase non imprimée');
  });
});

it('greys keep their lightness and leave the rest alone', () => {
  expect(greyed('<a fill="#ffffff" stroke="#000" href="#abc-def"/>')).toBe('<a fill="#ffffff" stroke="#000000" href="#abc-def"/>');
  expect(greyed('fill="#2f5170"')).toMatch(/#(..)\1\1"/);
  expect(greyed('a{color:#9e3d26}b{color:#9e3d26;x:#fff!important}')).not.toMatch(/9e3d26/);
});
it('the outline of the cover is at the scale it says', () => {
  const o = outlineOf(dossier())!;
  const f = fitScaleOf(o, 150, 92)!;
  const ys = o.flat().map((p) => p[1]);
  expect(f.h - 2).toBeCloseTo(((Math.max(...ys) - Math.min(...ys)) * 1000) / f.scale, 6);
  expect(f.w).toBeLessThanOrEqual(150);
});

describe('the Word file', () => {
  const m = buildDocument(input({ cover: { on: true, title: 'Étude & <site>', names: 'Lina', course: 'L1', date: '', logo: '' } }, { conclusion: withText(blankConclusion(), 'atouts', 'La cour est calme.', list), maps: [{ id: 'y', title: 'Bâti', svg: SHEET, w: 297, h: 210, source: 'IGN', plu: false }] }));
  const sheet = m.parts.flatMap((p) => p.blocks).find((b) => b.kind === 'sheet')!;
  const images: Images = new Map([[sheet, { bytes: new Uint8Array([1, 2, 3]), type: 'png', w: 297, h: 210 }]]);
  const text = new TextDecoder('latin1').decode(docx(m, blankSettings(), images));
  const utf = new TextDecoder().decode(docx(m, blankSettings(), images));
  it('has real styles, and one section for each kind of page', () => {
    for (const s of ['Titre1', 'Titre2', 'Listepuces', 'PolisTableau', 'PolisSource']) { expect(text).toContain(`w:styleId="${s}"`); expect(text).toMatch(new RegExp(`(?:pStyle|tblStyle) w:val="${s}"`)); }
    expect(text.match(/<w:sectPr>/g)!.length).toBe(5); // cover, text, the sheet, the survey, the conclusion
    expect(text).toMatch(/<\/w:sectPr><\/w:body>/);
  });
  it('puts the plan at its true size: 297 mm are 10 692 000 EMU', () => {
    expect(text).toContain('<wp:extent cx="10692000" cy="7560000"/>');
    expect(text).toContain('w:w="16838" w:h="11906" w:orient="landscape"');
  });
  it('escapes what the person typed and keeps the advice', () => {
    expect(utf).toContain('Étude &amp; &lt;site&gt;');
    expect(utf).toContain(DISCLAIMER.replace(/&/g, '&amp;'));
  });
});
it('writes a ZIP that says its own size and sums', () => {
  expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  const z = zip([{ name: 'é.txt', data: 'bonjour' }]);
  expect(z.length).toBe(30 + 6 + 7 + 46 + 6 + 22);
});
