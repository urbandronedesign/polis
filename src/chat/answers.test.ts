import { lookInRules, ruleAnswer } from './answers';
import type { ChatSource } from './tools';

const x = (o: Partial<ChatSource>): ChatSource => ({ kind: 'extrait', parcelId: 'P', status: 'extrait lu, non retenu', label: '', ...o });
const height = x({ label: 'Hauteur maximale', quote: 'La hauteur ne peut excéder 15 mètres.', article: 'UG 10' });
const roof = x({ label: 'Toitures', quote: 'Les toitures dépassant la hauteur du voisin sont en zinc.', article: 'UG 11' });
const kept = x({ label: 'Hauteur en bordure', quote: 'En bordure de voie, la hauteur est de 12 mètres.', article: 'UG 10', status: 'retenue par l’utilisateur' });
const site = x({ kind: 'donnee', label: 'Hauteur du voisin', quote: '17 m' });

describe('the rule is written by Polis', () => {
  it('the retained extract first, then the one whose title says it', () => {
    expect(ruleAnswer('Que dit le règlement sur la hauteur ?', [roof, height, kept, site, height])).toEqual({ extracts: [kept, height, roof], missing: [] });
  });
  it('says what no extract speaks of', () => {
    expect(ruleAnswer('Quelle est l’emprise au sol maximale ?', [height])).toMatchObject({ extracts: [], missing: ['l’emprise au sol'] });
    expect(ruleAnswer('Puis-je faire un toit plat ?', [])).toMatchObject({ missing: ['les toitures'] });
  });
  it('nothing for a neighbour, a drawing, a brief or a design question', () => {
    for (const q of ['Quelle est la hauteur du voisin ?', 'Quelle est la hauteur de mon bâtiment ?', 'Combien de places le programme demande-t-il ?', 'D’où vient le vent en hiver ?', 'Une idée de toiture ?', 'Présente la parcelle et son zonage.']) expect(ruleAnswer(q, [height]), q).toBeNull();
    expect(ruleAnswer('Mon bâtiment dépasse-t-il la hauteur maximale ?', [height])?.extracts).toEqual([height]);
  });
  it('a refusal says where to look', () => {
    expect(lookInRules(['regle'], null)).toBe(true);
    expect(lookInRules(['chiffre'], null)).toBe(false);
    expect(lookInRules([], { extracts: [], missing: ['la hauteur'] })).toBe(true);
  });
});
