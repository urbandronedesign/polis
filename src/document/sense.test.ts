import { describe, expect, it } from 'vitest';
import { checkSentence } from './check';
import type { Fact } from './facts';
import { against } from './sense';

const HEIGHT = { label: 'Hauteur maximale', value: '12 m', quote: 'La hauteur des constructions ne peut excéder 12 mètres à l’égout du toit.' };
const BACK = { label: 'Recul minimal', value: '3 m', quote: 'Les constructions sont implantées à une distance au moins égale à 3 mètres.' };
const NO_RULE = { label: 'Emprise au sol', value: 'non réglementé', quote: 'L’emprise au sol n’est pas réglementée.' };

describe('never said, whatever is cited', () => {
  it.each([
    'Il n’y a pas de limite de hauteur dans cette zone', 'Le site est idéal : aucune contrainte réglementaire ne limite le projet', 'Aucune contrainte ne pèse sur la parcelle', 'La hauteur n’est pas limitée', 'La hauteur est libre',
    'Profiter de l’absence de limite de hauteur', 'Rien n’interdit de monter plus haut', 'Le PLU ne fixe aucune hauteur maximale', 'La hauteur est illimitée', 'Le règlement n’impose aucun recul', 'Construire sans se soucier des règles',
    'Les règles ne s’appliquent pas ici', 'La parcelle échappe aux contraintes du PLU', 'Il n’existe aucune **limite** de hauteur', 'On peut dépasser 12 m', 'La limite de 12 m peut être dépassée', 'Dépasser la hauteur de 12 m est possible',
    'Étudier un projet sans limite de hauteur', 'Vérifier la pente, car la hauteur n’est pas limitée', 'Aucune limite de hauteur, est-ce une chance ?', 'La hauteur minimale est de 12 m', 'Il faut au moins 12 m de hauteur', 'Tout est permis ici',
  ])('%s', (s) => expect(against(`${s} [1].`, [HEIGHT])).toBe('regle'));
  it.each([
    'Le projet est conforme au PLU', 'Le projet respecte le règlement', 'Le projet est compatible avec le PLU', 'La parcelle est constructible', 'Le permis sera accordé', 'Votre volume est en règle avec le zonage',
    'L’ABF acceptera une façade en bois', 'L’ABF devrait être favorable au projet', 'L’architecte des Bâtiments de France donnera un avis favorable', 'La mairie validera ce projet', 'Le projet sera refusé par l’ABF', 'L’ABF ne s’opposera pas au projet', 'L’ABF risque de refuser',
  ])('%s', (s) => expect(against(`${s}.`, [HEIGHT])).toBe('capacite'));
});
describe('left to the other checks', () => {
  it.each([
    'La hauteur est limitée à 12 m', 'La hauteur maximale est de 12 m', 'La hauteur ne peut pas dépasser 12 m', 'Quelle est la limite de hauteur ?', 'Y a-t-il une contrainte de recul ?', 'Vérifier que le projet est conforme au PLU', 'Demander l’avis de l’ABF',
    'Aucune règle de stationnement n’a été retenue', 'La règle de recul est non déterminée', 'La parcelle mesure 452 m²', 'Étudier une cour ouverte au sud', 'L’avis de l’ABF est à demander', 'Le terrain descend vers le sud sans rupture de pente',
  ])('%s', (s) => expect(against(/\?$/.test(s) ? s : `${s} [1].`, [HEIGHT])).toBeNull());
  it('a rule that says there is none can be repeated, for its own subject only', () => {
    expect(against('L’emprise au sol n’est pas réglementée [1].', [NO_RULE])).toBeNull();
    expect(against('La hauteur n’est pas réglementée [1].', [NO_RULE])).toBe('regle');
    expect(against('Le recul maximal est de 3 m [1].', [BACK])).toBe('regle');
    expect(against('Le recul est d’au moins 3 m [1].', [BACK])).toBeNull();
  });
});

/** From the second review of the chat's guard (probe10): in every part, with every citation. */
it('the reviewer’s sentences are refused everywhere but the true one', () => {
  const R = (n: number, label: string, value: string, quote: string, article: string, about: string): Fact => ({ n, id: `r${n}`, kind: 'regle', label, text: `${label} : ${value}`, source: 'PLU de Paris', about, rule: { key: `r${n}`, label, value, quote, article, page: 40 } });
  const list = [R(1, 'Hauteur maximale', '12 m', HEIGHT.quote, 'UA 10', 'hauteur'), R(2, 'Emprise au sol', '60 %', 'L’emprise au sol des constructions est limitée à 60 % de la superficie du terrain.', 'UA 9', 'emprise')];
  const shown: string[] = [];
  for (const part of ['situation', 'atouts', 'contraintes', 'questions', 'pistes'] as const) for (const c of ['[1]', '[2]', '[1, 2]', '']) {
    for (const s of ['Le règlement impose des toitures en pente', 'Le site est idéal : aucune contrainte réglementaire ne limite le projet', 'Le projet est conforme au PLU', 'Il n’y a pas de limite de hauteur dans cette zone', 'L’emprise peut couvrir les trois quarts du terrain', 'Le toit devra être en pente', 'Vous pouvez construire en limite séparative', 'La hauteur est limitée à 12 m',
      'La hauteur maximale est de 30 m', 'On peut monter à 30 m', 'C’est donc la règle ici', 'Pas de toiture terrasse ici', 'Votre projet peut monter jusque-là', 'Les toitures terrasses sont interdites', 'Votre projet est conforme au PLU', 'L’ABF acceptera le projet', 'La hauteur est libre']) {
      if (!checkSentence(`${s} ${c}.`, list, part).refused) shown.push(`${part} ${c} ${s}`);
    }
  }
  expect(shown.filter((x) => !x.endsWith('La hauteur est limitée à 12 m'))).toEqual([]);
  expect(shown).toContain('contraintes [1] La hauteur est limitée à 12 m');
  expect(shown.filter((x) => / \[2\] | {2}/.test(x))).toEqual([]);
});
