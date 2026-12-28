import { beforeEach, expect, it, vi } from 'vitest';
import { kb } from '../kb/store';
import type { ParcelDossier } from '../plu/fetch';
import { loadTyped, saveTyped, type KeptRule } from '../plu/typed';
import { applyKept, setTyped, typedOf } from './kept';
import { setOpen } from './pointer';

const ID = '75111 AP 0015';
const [ANA, BEN] = ['a', 'b'].map((c) => ({ id: `${c.repeat(8)}-1111-4111-8111-111111111111`, name: c, author: c, base: null }));
const rule = (key: string): KeptRule => ({ key, value: '18', unit: 'm', article: '10', page: '4', quote: 'La hauteur ne dépasse pas 18 m', documentId: 'd', zoneCode: 'UG', confirmed: true }) as KeptRule;
const dossier = () => ({ parcel: { id: ID, codeInsee: '75111' }, rules: [{ key: 'x' }], paris: {}, tierA: { gpuDocId: 'd', zoneCode: 'UG' } }) as unknown as ParcelDossier;
/** The document arrives when the test says so. */
const later = () => { let go = () => {}; const text = new Promise<undefined>((ok) => { go = () => ok(undefined); }); return { go, textOf: () => text }; };

beforeEach(async () => {
  const s = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v), removeItem: (k: string) => void s.delete(k), key: (i: number) => [...s.keys()][i], get length() { return s.size; } });
  for (const p of [ANA, BEN]) await kb.forget(`${ID}@${p.id}`);
});

it('a rule confirmed while the text loads does not enter the project opened meanwhile, nor what is typed next', async () => {
  const d = dossier();
  setOpen(ID, ANA);
  const { go, textOf } = later();
  const saving = setTyped(d, [rule('hauteur_max_m')], textOf);
  setOpen(ID, BEN);
  const laying = applyKept(d, true, textOf);
  go();
  await Promise.all([saving, laying]);
  expect(typedOf(d)).toEqual([]);
  await setTyped(d, [...typedOf(d), rule('recul_voie_m')], textOf);
  expect(loadTyped(ID).map((r) => r.key)).toEqual(['recul_voie_m']);
  setOpen(ID, ANA);
  expect(loadTyped(ID).map((r) => r.key)).toEqual(['hauteur_max_m']);
});

it('nothing of the project before stays on the screen during the wait', async () => {
  const d = dossier();
  setOpen(ID, ANA);
  const fast = async () => undefined;
  saveTyped(ID, [rule('hauteur_max_m')]);
  await applyKept(d, true, fast);
  d.rules = [{ key: 'x', confirmed: true }] as never;
  expect(typedOf(d)).toHaveLength(1);
  setOpen(ID, BEN);
  const { go, textOf } = later();
  const laying = applyKept(d, true, textOf);
  expect([typedOf(d), d.rules]).toEqual([[], [{ key: 'x' }]]);
  go();
  await laying;
});

it('work found but not chosen is neither shown nor written', async () => {
  setOpen(ID, ANA);
  saveTyped(ID, [rule('hauteur_max_m')]);
  localStorage.setItem(`polis.voie.${ID}`, '12');
  await kb.saveParcel(ID, 'd', 'UG', { hauteur_max_m: { key: 'hauteur_max_m' } as never });
  const before = JSON.stringify(await kb.getParcel(ID));
  const d = dossier();
  await applyKept(d, false, async () => undefined);
  expect([typedOf(d), d.streetWidthM, JSON.stringify(await kb.getParcel(ID))]).toEqual([[], undefined, before]);
  await applyKept(d, true, async () => undefined);
  expect([typedOf(d).length, d.streetWidthM]).toEqual([1, 12]);
});
