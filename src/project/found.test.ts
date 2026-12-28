import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cadastreQuery } from '../data/apicarto';
import { workHere } from './found';

const kept = new Map<string, string>();
beforeEach(() => {
  kept.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k),
    key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size; },
  });
});
afterEach(() => vi.unstubAllGlobals());

it('finds the work of every parcel, once, and nothing else', () => {
  const brief = (id: string) => kept.set(`polis.brief.${id}`, JSON.stringify({ parcelId: id }));
  brief('75111 AP 0015');
  kept.set('polis.voie.75111 AP 0015', '12');
  brief('44109 HI 0042');
  kept.set('polis.open.44109 HI 0042', JSON.stringify({ id: '55bb31ac-eb4f-4a66-b677-7dfec8d51664', name: 'Halle', author: 'Lou', base: null }));
  kept.set('polis.theme', 'light');
  kept.set('polis.volume-style', 'x');
  // A project opened and left empty is no work.
  kept.set('polis.open.75102 AN 0098', JSON.stringify({ id: '55bb31ac-eb4f-4a66-b677-7dfec8d51665', name: 'Vide', author: '', base: null }));
  expect(workHere()).toEqual([
    { parcel: '44109 HI 0042', project: '55bb31ac-eb4f-4a66-b677-7dfec8d51664', name: 'Halle', author: 'Lou', what: 'brief' },
    { parcel: '75111 AP 0015', project: null, name: 'Travail sans nom', author: '', what: 'brief' },
  ]);
});

it('asks the cadastre for a parcel by its number', () => {
  expect(cadastreQuery('75111 AP 0015')).toBe('code_insee=75056&code_arr=111&section=AP&numero=0015');
  expect(cadastreQuery('69383 AB 0001')).toBe('code_insee=69123&code_arr=383&section=AB&numero=0001');
  expect(cadastreQuery('44109 HI 0042')).toBe('code_insee=44109&section=HI&numero=0042');
  expect(cadastreQuery('44109 123 0A 0042')).toBe('code_insee=44109&com_abs=123&section=0A&numero=0042');
  expect(cadastreQuery('nothing')).toBeNull();
});
