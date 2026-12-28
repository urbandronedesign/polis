import { beforeEach, expect, it, vi } from 'vitest';
import type { Saved } from '../import/store';
import type { ProjectFile } from '../project/file';
import { openPolis } from './container';
import { modelsOf, polisFile, storeModels } from './models';

const lists = new Map<string, Saved[]>();
const files = new Map<string, Uint8Array>();
vi.mock('../import/store', () => ({
  modelsKey: (p: string) => p,
  savedList: (p: string) => lists.get(p) ?? [], saveList: (p: string, l: Saved[]) => { lists.set(p, l); return true; },
  getFile: async (p: string, id: string) => files.get(`${p}/${id}`), putFile: async (p: string, id: string, b: Uint8Array) => { files.set(`${p}/${id}`, b); },
}));

const ID = '44109 HN 0012';
const project: ProjectFile = { format: 'polis', version: 1, savedAt: 'x', parcel: { id: ID, at: [-1.55, 47.21] }, drawing: null, brief: null, streetWidthM: null };
const place = (x: number) => ({ at: [x, 0] as [number, number], from: 'sol' as const, up: 0, turn: 0, unit: 1, scale: 1, axis: 'z' as const, card: false, bare: false, visible: true });
const put = (id: string, name: string, x: number, text: string) => {
  lists.set(ID, [...(lists.get(ID) ?? []), { id, name, kind: '3dm', placement: place(x) }]);
  files.set(`${ID}/${id}`, new TextEncoder().encode(text));
};
beforeEach(() => { lists.clear(); files.clear(); });

it('without a model, saves the file of today', async () => expect(JSON.parse(await (await polisFile(project)).blob.text())).toEqual(project));

it('takes the models to another computer, the same file once', async () => {
  put('a', 'halle.3dm', 1, 'une halle');
  put('b', 'halle.3dm', 9, 'une halle');
  const saved = (await polisFile(project)).blob;
  lists.clear();
  files.clear();
  const p = await openPolis(saved);
  expect(p.carried.size).toBe(1);
  const { list, missing } = await storeModels(p, ID);
  expect(missing).toEqual([]);
  expect(list.map((s) => [s.name, s.placement.at[0]])).toEqual([['halle.3dm', 1], ['halle.3dm', 9]]);
  expect([...files.values()].map((b) => new TextDecoder().decode(b))).toEqual(['une halle', 'une halle']);
  // Nothing is shown before the whole project is put in place.
  expect(lists.size).toBe(0);
});
it('reads each file once in its life here', async () => {
  put('a', 'halle.3dm', 1, 'une halle');
  await modelsOf(ID);
  expect(lists.get(ID)![0]).toMatchObject({ sha256: expect.stringMatching(/^[0-9a-f]{64}$/), size: 9 });
  files.clear();
  expect(await modelsOf(ID)).toMatchObject({ models: [{ kind: '3dm' }], missing: [] });
});
it('keeps the name and place of a model whose file does not come', async () => {
  put('a', 'halle.3dm', 1, 'une halle');
  const p = await openPolis((await polisFile(project)).blob);
  files.clear();
  const { list, missing } = await storeModels({ ...p, file: async () => { throw new Error('absent'); } }, ID);
  expect([missing, list[0].name, list[0].placement.at[0]]).toEqual([['halle.3dm'], 'halle.3dm', 1]);
});
it('saves the rest when a model is gone, and names it', async () => {
  put('a', 'halle.3dm', 1, 'une halle');
  files.clear();
  put('b', 'pont.3dm', 1, 'un pont');
  const { blob, missing } = await polisFile(project);
  expect(missing).toEqual(['halle.3dm']);
  expect((await openPolis(blob)).assets.map((a) => a.name)).toEqual(['pont.3dm']);
});
it('does not call saved a project that Polis could not open again', async () => {
  const goal = 'x'.repeat(2_100_000);
  await expect(polisFile({ ...project, brief: { goal } as never })).rejects.toThrow('relire');
});
