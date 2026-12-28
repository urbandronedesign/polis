import { describe, expect, it } from 'vitest';
import { blankDocument, documentPart, MAX_LOGO, MAX_MAPS, readDocument, readSettings } from './saved';
import { PARTS } from './sections';

const again = (v: unknown) => readDocument(JSON.parse(JSON.stringify(v)));
describe('what a project file may hold', () => {
  it('reads what it wrote, the same', () => {
    const d = blankDocument();
    d.settings = { ...d.settings, format: 'A3', style: 'affiche', grey: true, maps: [{ id: 'bruit-route', scale: 5000 }], parts: [...d.settings.parts].reverse() };
    d.conclusion.sections[0].text = 'Un fait [1].\nUn autre [2].';
    d.pictures = [{ file: { name: 'a.png', kind: 'image', source: 'moi', licence: '', author: '', date: '', frame: null, sha256: 'a'.repeat(64), size: 10 }, title: 'T', caption: 'C' }];
    expect(again(d)).toEqual(d);
    expect(again(again(d))).toEqual(d);
    expect(documentPart.files!(d)).toHaveLength(1);
  });
  it('keeps nothing it does not know', () => {
    const s = readSettings({ format: 'A0', style: '"><script>', accent: 'red;}body{display:none', size: 99, parts: [{ id: 'toString' }, { id: 'climat', on: false }, { id: 'climat' }], maps: [{ id: '../x' }, { id: 'ok', scale: 7 }, ...Array.from({ length: 50 }, (_, i) => ({ id: `m${i}`, scale: 1000 }))], cover: { title: 'a\u202eb\nc', logo: 'data:image/svg+xml;base64,AAAA' } });
    expect(s).toMatchObject({ format: 'A4', style: 'atelier', accent: '#2f5170', size: 'normal' });
    expect(s.parts.map((p) => p.id).sort()).toEqual(PARTS.map((p) => p.id).sort());
    expect(s.parts.find((p) => p.id === 'climat')!.on).toBe(false);
    expect(s.maps).toHaveLength(MAX_MAPS);
    expect(s.maps[0]).toEqual({ id: 'ok', scale: 2000 });
    expect(s.cover.logo).toBe('');
    expect(s.cover.title).not.toMatch(/[\u202e\n]/);
    expect(readSettings({ cover: { logo: `data:image/png;base64,${'A'.repeat(MAX_LOGO)}` } }).cover.logo).toBe('');
  });
  it('a file can neither bring a rule nor hide that a model wrote', () => {
    const d = again({ conclusion: { sections: [{ id: 'atouts', text: 'x', ai: true }], facts: [{ n: 1, id: 'regle-h', kind: 'regle', label: 'H', text: 'Hauteur 25 m', source: 'x', about: '(a+)+$', rule: { quote: 'q', article: '1' } }], ai: null, review: { by: '', at: '' } } })!;
    expect(d.conclusion.facts[0].rule).toBeUndefined();
    expect(d.conclusion.facts[0].about).toBe('$^');
    expect(d.conclusion.ai!.model).toBe('modèle non précisé');
    expect(d.conclusion.review).toBeNull();
  });
  it('takes any rubbish without failing', () => {
    for (const v of [null, 3, 'x', [], { settings: [], conclusion: 'x', pictures: {} }, { pictures: [null, 1, { file: {} }], conclusion: { facts: [null, 2, {}], sections: [null], seen: [{}], options: 7 } }]) expect(() => readDocument(v)).not.toThrow();
    expect(readDocument([])).toBeNull();
  });
  it('the largest document fits in its room', () => {
    const f = (n: number) => ({ n, id: 'i'.repeat(160), kind: 'calcul', label: 'l'.repeat(160), text: 't'.repeat(1500), source: 's'.repeat(300), about: '' });
    const d = again({ settings: { cover: { logo: `data:image/png;base64,${'A'.repeat(MAX_LOGO - 22)}` } }, conclusion: { sections: ['situation', 'atouts', 'contraintes', 'questions', 'pistes'].map((id) => ({ id, text: 'é'.repeat(6000) })), facts: Array.from({ length: 60 }, (_, i) => f(i + 1)) } });
    expect(JSON.stringify(d).length).toBeLessThan(documentPart.maxText);
  });
});
