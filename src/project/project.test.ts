import { beforeEach, expect, it, vi } from 'vitest';
import type { Aside } from './aside';
import type { ParcelDossier } from '../plu/fetch';
import { loadTyped } from '../plu/typed';
import { scanKey, storedAside, storedScan, type SavedScan } from '../splat/saved';
import type { Library } from '../library/client';
import { createDesk } from '../library/desk';
import { asides } from './aside';
import { openOn } from './pointer';
import { openProject } from './project';

const kept: Aside[] = [];
vi.mock('./aside', () => ({
  asides: async () => kept, dropAside: async () => {}, asideModels: async () => [],
  setAside: async (parcelId: string, name: string, raw: Aside['raw']) => void kept.unshift({ key: String(kept.length), parcelId, at: '', name, raw }),
}));

const ID = '75111 AP 0015';
const scan = (name: string): SavedScan => ({
  file: { name, size: 5, sha256: 'a'.repeat(64) }, source: '', date: '', place: { up: 'z', foot: [0, 0, 0], at: [1, 2], z: 35, turn: 10, north: 0, east: 0, scale: 1 },
  crops: [], visible: true, opacity: 1, level: 'auto', hideBlocks: false,
});
const file = (more: object) => JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: ID, at: [2.37, 48.86] }, drawing: null, brief: null, streetWidthM: null, ...more });
const dossier = { parcel: { id: ID, geometry: { type: 'Polygon', coordinates: [[[2, 48], [2.1, 48], [2.1, 48.1], [2, 48]]] } }, rules: [], tierA: {} } as unknown as ParcelDossier;
const nothing = async () => { throw new Error('no library here'); };
const desk = () => createDesk({ dossier: () => dossier, brief: () => null, closeWorkshop: async () => {}, changed: async () => {}, busy: () => {} },
  { state: async () => ({ is: 'none' }), save: nothing } as unknown as Library);
const open = async (more: object) => {
  const done = await openProject(new Blob([file(more)]), 'projet', async () => dossier, desk());
  if (done?.said) said(done.said);
  return done;
};
const said = vi.fn();
let full = false;
const asked = vi.fn((_: string) => true);

beforeEach(() => {
  const store = new Map<string, string>();
  kept.length = 0;
  asked.mockClear();
  full = false;
  said.mockReset();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => { store.delete(k); }, key: (i: number) => [...store.keys()][i], get length() { return store.size; },
    setItem: (k: string, v: string) => { if (full) throw new Error('full'); store.set(k, v); },
  });
  const session = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => session.set(k, v), removeItem: (k: string) => session.delete(k) });
  vi.stubGlobal('alert', said);
  vi.stubGlobal('confirm', asked);
});
const mine = (name = 'mine.sog') => localStorage.setItem(scanKey(ID), JSON.stringify(scan(name)));

it('a project without a scan sets the scan of this PC aside, says so, and keeps it', async () => {
  mine();
  await open({});
  expect(storedScan(ID)).toBeNull(); // what the next save writes
  expect(storedAside(ID)).toEqual([scan('mine.sog')]);
  expect(said.mock.calls[0][0]).toMatch(/mine\.sog.*mis de côté/);
  mine('second.sog');
  await open({});
  expect(storedAside(ID).map((s) => s.file.name)).toEqual(['second.sog', 'mine.sog']);
});
it('says nothing when there is nothing to say', async () => {
  await open({});
  await open({ scan: scan('theirs.sog') });
  expect(said).not.toHaveBeenCalled();
  expect(storedScan(ID)?.file.name).toBe('theirs.sog');
});
it('says that the scan of the file is damaged, and does not put this PC’s in its place', async () => {
  mine();
  await open({ scan: { ...scan('theirs.sog'), place: null } });
  expect(said.mock.calls[0][0]).toMatch(/abîmé[^]*mine\.sog.*mis de côté/);
  expect(storedScan(ID)).toBeNull();
});
it('leaves the scan where it is when there is no room to keep it aside', async () => {
  mine();
  full = true;
  await expect(open({})).rejects.toThrow(/pleine.*Rien n’a été changé/);
  expect(storedScan(ID)?.file.name).toBe('mine.sog');
});

const drawing = (baseZ: number) => ({ corners: 'c', project: { blocks: [], baseZ, testRule: false, testSides: [] } });
const model = { id: 'm1', name: 'halle.3dm', kind: '3dm', placement: { at: [0, 0], from: 'sol', up: 0, turn: 0, unit: 1, scale: 1, axis: 'z', card: false, bare: false, visible: true }, sha256: 'b'.repeat(64), size: 9 };
it('names all it replaces, even when the file has none of it, and sets the old work aside whole', async () => {
  localStorage.setItem(`polis.volume.${ID}`, JSON.stringify(drawing(31)));
  localStorage.setItem(`polis.voie.${ID}`, '12');
  localStorage.setItem(`polis.models.${ID}`, JSON.stringify([model]));
  await open({});
  expect(asked.mock.calls[0][0]).toMatch(/le dessin.*la largeur de voie.*halle\.3dm.*mis de côté/);
  for (const k of ['volume', 'voie', 'models']) expect(localStorage.getItem(`polis.${k}.${ID}`)).toBeNull();
  const [a] = await asides(ID);
  expect([JSON.parse(a.raw[`polis.volume.${ID}`]!).project.baseZ, a.raw[`polis.voie.${ID}`], JSON.parse(a.raw[`polis.models.${ID}`]!)[0].id]).toEqual([31, '12', 'm1']);
});
it('changes nothing when the person says no', async () => {
  localStorage.setItem(`polis.voie.${ID}`, '12');
  asked.mockReturnValueOnce(false);
  expect(await open({ streetWidthM: 15 })).toBeNull();
  expect([localStorage.getItem(`polis.voie.${ID}`), kept.length, openOn(ID)]).toEqual(['12', 0, null]);
});
it('the same file opened by the next person is another project, without what the first one confirmed', async () => {
  const rule = { key: 'hauteur_max_m', value: '18', unit: 'm', article: '10', page: '4', quote: 'La hauteur ne dépasse pas 18 m', documentId: 'd', zoneCode: 'UG' };
  await open({ drawing: drawing(31), typedRules: [rule] });
  const first = openOn(ID)!;
  localStorage.setItem(`polis.saisie.${ID}@${first.id}`, JSON.stringify([{ ...rule, confirmed: true }]));
  sessionStorage.removeItem('polis.chosen');
  await open({ drawing: drawing(31), typedRules: [rule] });
  expect(openOn(ID)!.id).not.toBe(first.id);
  expect(loadTyped(ID).map((r) => r.confirmed)).toEqual([false]);
});
it('asks nothing and replaces nothing when the same file is opened twice', async () => {
  await open({ drawing: drawing(31), streetWidthM: 15 });
  const first = openOn(ID);
  await open({ drawing: drawing(31), streetWidthM: 15 });
  expect([asked.mock.calls.length, kept.length, openOn(ID)]).toEqual([0, 0, first]);
});
it('a rule confirmed here is not confirmed in the project of a file', async () => {
  const rule = { key: 'hauteur_max_m', value: '18', unit: 'm', article: '10', page: '4', quote: 'La hauteur ne dépasse pas 18 m', documentId: 'd', zoneCode: 'UG' };
  localStorage.setItem(`polis.saisie.${ID}`, JSON.stringify([{ ...rule, confirmed: true }]));
  await open({ typedRules: [rule] });
  expect(loadTyped(ID).map((r) => r.confirmed)).toEqual([false]);
  const [a] = await asides(ID); // still, in the work set aside
  expect(JSON.parse(Object.entries(a.raw).find(([k]) => k.startsWith('polis.saisie.'))![1]!)[0].confirmed).toBe(true);
});
