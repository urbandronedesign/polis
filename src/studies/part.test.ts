import { beforeEach, expect, it, vi } from 'vitest';
import { readProject, undated, writeProject } from '../library/container';
import type { ParcelDossier } from '../plu/fetch';
import { readParts } from '../project/parts';
import { gather, rawOf, replaceWork } from '../project/work';
import type { Block } from '../volume/blocks';
import { edgeKey, loopCut, move, solidOf } from '../volume/forme/solid';
import { withShape } from '../volume/shaped';
import type { Variants } from '../volume/variants-part';
import { fromVariants, MAX_PROPOSALS, MAX_STUDIES, readStudies, studiesPart, studiesSlot, type Proposal, type Studies } from './part';

const ID = '75111 AP 0015';
const square = (size: number, more: Partial<Block> = {}): Block => ({ id: 1, outline: [[0, 0], [size, 0], [size, size], [0, size]], holes: [], from: 0, levels: 3, floorH: 3, ...more });
/** A free shape: a ridge along the middle, 4 m above the roof. */
function raised(): Block {
  const b = square(12);
  const s = solidOf(b);
  const at = (v: number[][], x: number, y: number) => v.findIndex((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - 9) < 1e-3);
  const cut = loopCut(s, edgeKey(at(s.v, 12, 0), at(s.v, 12, 12)), 0.5);
  if (typeof cut === 'string') throw new Error(cut);
  return withShape(b, move(cut.solid, [at(cut.solid.v, 0, 6), at(cut.solid.v, 12, 6)], [0, 0, 4]));
}
const tree = (id: number) => ({ id, at: [id, 2] as [number, number], kind: 'tilia cordata' });
const one = (id: number, more: object = {}): Proposal => ({ id, name: `Essai ${id}`, blocks: [square(10 + id)], z: 31, plants: [], ...more });
const studies = (list: unknown[], more: object = {}) => ({ next: 20, list, bin: [], ...more });
const file = (more: object) => JSON.stringify({ format: 'polis', version: 1, savedAt: '', parcel: { id: ID, at: [2, 48] }, drawing: null, brief: null, streetWidthM: null, ...more });
const part = (data: unknown, version = 1) => ({ parts: [{ name: 'etudes', version, data }] });
const drawing = { corners: 'c', project: { blocks: [square(12)], baseZ: 31, testRule: false, testSides: [] } };

beforeEach(() => {
  const s = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => s.get(k) ?? null, setItem: (k: string, v: string) => void s.set(k, v), removeItem: (k: string) => void s.delete(k), key: (i: number) => [...s.keys()][i], get length() { return s.size; } });
});

it('reads all that it wrote, to the same: volumes, free shape, trees, texts, bin', () => {
  const all: Studies = {
    next: 9, open: 2,
    list: [one(1, { idea: 'Un îlot ouvert au sud', critique: 'Passage trop étroit', plants: [tree(1), tree(2)] }), one(2, { from: 1, blocks: [raised()], z: 28.5 }), one(3, { blocks: [] })],
    bin: [one(5, { from: 4, blocks: [square(9, { from: -3 })] })],
  };
  expect(readStudies(JSON.parse(JSON.stringify(all)))).toEqual(all);
});
it('one that is damaged stays as it came, is not lost at the next save, and leaves the others alone', () => {
  const bad = [one(2, { blocks: [{ id: 1 }] }), one(3, { plants: 'x' }), one(1, { name: 'même numéro' }), 7, one(6, { blocks: [square(9, { roof: { slopes: 4 } as never })] }), one(7, { idea: 'x'.repeat(601) }), one(8, { critique: 3 })];
  const got = readStudies(studies([one(1), ...bad], { next: 1, open: 2 }))!;
  expect([got.list, got.unread, got.next, got.open]).toEqual([[one(1)], bad, 9, undefined]);
  expect(readStudies(got)).toEqual(got);
  expect(readStudies({ ...got, unread: [one(2)] })!.list.map((p) => p.id)).toEqual([1, 2]); // understood later
  const bin = readStudies(studies([one(1)], { bin: [one(1)] }))!;
  expect([bin.unreadBin, readStudies({ ...bin, list: [] })!.bin]).toEqual([[one(1)], [one(1)]]); // back where it was
  const many = readStudies(studies(Array.from({ length: MAX_PROPOSALS + 2 }, (_, i) => one(i + 1))))!;
  expect([many.list.length, many.unread!.length]).toEqual([MAX_PROPOSALS, 2]);
});
it('takes from a file only what it knows, and gives back a name', () => {
  const got = readStudies(studies([{ ...one(4), name: ' ', from: 9, evil: 1 }], { evil: 1 }))!;
  expect(got.list[0]).toEqual({ ...one(4), name: 'Proposition 4' });
  expect(readStudies({ ...readStudies(studies([one(1e6)]))!, list: [] })!.next).toBe(1e6 + 1);
  expect(Object.keys(got)).toEqual(['next', 'list', 'bin']);
  for (const v of [null, 3, [], {}, { list: 'x' }, { list: [], bin: 1 }, { list: [], unread: {} }]) expect(readStudies(v)).toBeNull();
});

it('a file with proposals is one that an older Polis refuses; without, it is written as before', () => {
  const read = readProject(file({ drawing, ...part(studies([one(1), one(2)])) }));
  const text = writeProject(read);
  expect(JSON.parse(text).version).toBe(4);
  expect(readProject(text)).toEqual(read);
  expect(undated(text)).toBe(undated(undated(text)));
  expect(JSON.parse(writeProject(readProject(file({ drawing })))).version).toBe(1);
  expect(() => readProject(file({ version: 5 }))).toThrow(/plus récente/);
});
it('those that could not be read are counted, to be said; never written', () => {
  const read = readProject(file(part(studies([one(1), 7], { bin: [8] }))));
  expect(read.project.proposalsUnread).toBe(2);
  expect(writeProject(read)).not.toContain('proposalsUnread');
});
it('what a newer Polis wrote in it is kept whole, whatever else is kept', () => {
  const later = { list: [], new: 'x'.repeat(MAX_STUDIES - 100) };
  const other = { name: 'variantes', version: 2, data: 'y'.repeat(300_000) };
  const read = readProject(file({ parts: [other, ...part(later, 3).parts] }));
  expect([read.project.partsAside?.length, read.project.partsDropped]).toEqual([2, undefined]);
  const again = JSON.parse(writeProject(read));
  expect([again.version, again.parts]).toEqual([4, [other, ...part(later, 3).parts]]);
});
it('goes to the browser and back with its project, and leaves with it', () => {
  const { project } = readProject(file({ drawing, ...part(studies([one(1), one(2)])) }));
  const open = { id: '11111111-1111-4111-8111-111111111111', name: 'P', author: '', base: null };
  const d = { parcel: { id: ID, geometry: { type: 'Polygon', coordinates: [[[2, 48], [2.1, 48], [2.1, 48.1], [2, 48]]] } } } as unknown as ParcelDossier;
  expect(replaceWork(ID, rawOf(ID, project, open, []))).toBe(true);
  expect(readStudies(JSON.parse(localStorage.getItem(studiesSlot(ID))!))!.list).toHaveLength(2);
  expect(gather(d, null)).toMatchObject({ drawing, parts: project.parts });
  replaceWork(ID, rawOf(ID, readProject(file({ drawing })).project, open, []));
  expect(localStorage.getItem(studiesSlot(ID))).toBeNull();
});

for (const on of [0, 1] as const) it(`variants become proposals 1 and 2, ${'AB'[on]} shown, with nothing lost`, () => {
  const [a, b] = [[square(14, { from: -3 }), square(5, { id: 2, from: 6, roof: { slopes: 2, way: 90, by: 'angle', value: 30 } })], [raised()]];
  const variants: Variants = { on, names: ['Barre', 'Cour'], other: on ? a : b, z: 28 };
  const plants: [ReturnType<typeof tree>[], ReturnType<typeof tree>[]] = [[tree(1)], [tree(2), tree(3)]];
  const was = { blocks: on ? b : a, baseZ: 31, variants, plants };
  const before = JSON.stringify(was);
  expect(fromVariants(was)).toEqual({
    next: 3, open: on + 1, bin: [],
    list: [{ id: 1, name: 'Barre', blocks: a, z: on ? 28 : 31, plants: plants[0] }, { id: 2, name: 'Cour', from: 1, blocks: b, z: on ? 31 : 28, plants: plants[1] }],
  });
  expect(JSON.stringify(was)).toBe(before);
  expect(readParts([{ name: studiesPart.name, version: 1, data: fromVariants(was) }]).parts).toHaveLength(1);
});
it('variants without trees or a level of their own share the level; what would not read back is not converted', () => {
  const variants: Variants = { on: 0, names: ['A', 'B'], other: [square(5)] };
  expect(fromVariants({ blocks: [], baseZ: 31, variants })!.list.map((p) => [p.z, p.plants])).toEqual([[31, []], [31, []]]);
  expect(fromVariants({ blocks: [], baseZ: 31 })).toBeNull();
  expect(fromVariants({ blocks: [square(8, { floorH: 20 })], baseZ: 31, variants })).toBeNull();
});
