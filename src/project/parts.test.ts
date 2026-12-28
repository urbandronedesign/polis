import { beforeEach, expect, it, vi } from 'vitest';
import { readProject, undated, writeProject } from '../library/container';
import { labels, neededFiles, PARTS, partFiles, rawParts, readParts, storedParts, unreadParts, type Part } from './parts';
import { gather, rawOf, replaceWork } from './work';
import type { ParcelDossier } from '../plu/fetch';

const ID = '75111 AP 0015';
const text = (more: object) => JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: ID, at: [2, 48] }, drawing: null, brief: null, streetWidthM: 12, ...more });
const cut = { a: [-10, 0], b: [10, 0] };
const photo = 'a'.repeat(64);
const notes: Part<{ text: string; photo?: string }> = {
  name: 'notes', label: 'les notes', version: 2, maxText: 100, slot: (id) => `polis.notes.${id}`,
  read: (v, version) => { const { text: t, photo: p } = v as { text?: unknown; photo?: string }; if (typeof t !== 'string') throw new Error('x'); return { text: version === 1 ? `${t}.` : t, ...(p ? { photo: p } : {}) }; },
  files: (d) => (d.photo ? [{ sha256: d.photo, size: 1, name: 'p.jpg', kind: 'image', source: '', licence: '', author: '', date: '', frame: null }] : []),
};
const all = [...PARTS, notes];
beforeEach(() => {
  const s = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v), removeItem: (k: string) => void s.delete(k), key: (i: number) => [...s.keys()][i], get length() { return s.size; } });
});

it('every part reads what it wrote, to the same', () => {
  expect(new Set(PARTS.map((p) => p.name)).size).toBe(PARTS.length);
  const w = readParts([{ name: 'coupe', version: 1, data: { ...cut, z: 1 } }]).parts;
  expect(w).toEqual([{ name: 'coupe', version: 1, data: cut }]);
  expect(readParts(w).parts).toEqual(w);
});
it('an unknown, newer, damaged or too big part breaks nothing, is said, and goes back in the file as it came', () => {
  const odd = [
    { name: 'inconnue', version: 1, data: { x: 1 } }, { name: 'coupe', version: 9, data: { q: 1 } }, { name: 'notes', version: 2, data: { text: 3 } },
  ];
  expect(readParts([...odd, { name: 'notes', version: 2, data: { text: 'x'.repeat(200) } }], all)).toMatchObject({ parts: [], aside: { length: 4 }, dropped: false });
  expect(labels(readParts(odd, all).aside, all)).toBe('« inconnue », la ligne de coupe, les notes');
  const file = text({ parts: [...odd, { name: 'coupe', version: 1, data: cut }, null, { name: '../x', version: 1, data: 1 }] });
  const read = readProject(file);
  expect(read.project).toMatchObject({ streetWidthM: 12, partsDropped: true });
  const again = JSON.parse(writeProject(read));
  expect(again.parts).toEqual([{ name: 'coupe', version: 1, data: cut }, ...odd]);
  expect([again.partsAside, again.partsDropped]).toEqual([undefined, undefined]);
  expect(undated(writeProject(read))).toBe(undated(undated(file)));
});
it('a file from before parts, and one with something else in their place, open', () => {
  expect(readProject(text({})).project.parts).toBeUndefined();
  expect(readProject(text({ parts: 'x' })).project).toMatchObject({ streetWidthM: 12, partsDropped: true });
  expect(writeProject(readProject(text({})))).not.toContain('parts');
});
it('goes to the browser and back with its project, and leaves with it', () => {
  const file = readProject(text({ parts: [{ name: 'coupe', version: 1, data: cut }, { name: 'inconnue', version: 3, data: [1] }] }));
  const open = { id: '11111111-1111-4111-8111-111111111111', name: 'P', author: '', base: null };
  expect(replaceWork(ID, rawOf(ID, file.project, open, []))).toBe(true);
  expect(JSON.parse(localStorage.getItem(`polis.volume-cut.${ID}`)!)).toEqual(cut); // what the workshop reads
  const d = { parcel: { id: ID, geometry: { type: 'Polygon', coordinates: [[[2, 48], [2.1, 48], [2.1, 48.1], [2, 48]]] } } } as unknown as ParcelDossier;
  expect(gather(d, null).parts).toEqual(file.project.parts);
  replaceWork(ID, rawOf(ID, readProject(text({})).project, open, []));
  expect([gather(d, null).parts, localStorage.getItem(`polis.volume-cut.${ID}`)]).toEqual([undefined, null]);
});
it('an older version is brought up to date, and a part kept aside is used once Polis understands it', () => {
  expect(readParts([{ name: 'notes', version: 1, data: { text: 'a' } }], all).parts).toEqual([{ name: 'notes', version: 2, data: { text: 'a.' } }]);
  const raw = rawParts(ID, [{ name: 'notes', version: 2, data: { text: 'a' } }]); // not known to this Polis
  for (const [k, v] of Object.entries(raw)) if (v) localStorage.setItem(k, v);
  expect(readParts(storedParts(ID, all), all).parts).toEqual([{ name: 'notes', version: 2, data: { text: 'a' } }]);
});
it('knows the files a project needs, and sweeps none away while a part is not understood', () => {
  localStorage.setItem(notes.slot(ID), JSON.stringify({ text: 'a', photo }));
  expect(partFiles(storedParts(ID, all), all).map((f) => f.sha256)).toEqual([photo]);
  const here = { [notes.slot(ID)]: localStorage.getItem(notes.slot(ID)) };
  expect([...neededFiles([here], ID, all)!]).toEqual([photo]);
  expect(neededFiles([here, rawParts(ID, [{ name: 'autre', version: 1, data: 1 }], all)], ID, all)).toBeNull();
  localStorage.setItem(notes.slot(ID), '{"text":3}');
  expect(unreadParts(ID, all).map((p) => p.name)).toEqual(['notes']);
});
