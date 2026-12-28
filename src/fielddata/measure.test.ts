import { expect, it } from 'vitest';
import { readValue } from './measure';
import { sensitive, type Item } from './model';

it('a measure without a number is not zero', () => {
  expect(['12,5', ' 1 200 ', '−3', '0'].map(readValue)).toEqual([12.5, 1200, -3, 0]);
  expect(['', '  ', 'abc', '1,2,3', 'Infinity'].map(readValue)).toEqual([null, null, null, null, null]);
});
it('an agreement says what it is for', () => {
  const i = { id: 'a', kind: 'entretien', title: '', text: '', where: null, tags: {}, consent: { given: true, what: '' } } as Item;
  expect(sensitive(i)).toEqual(['accord noté sans dire sur quoi']);
  expect(sensitive({ ...i, consent: { given: true, what: 'texte' } })).toEqual([]);
});
