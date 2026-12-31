import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gather, rawWork } from '../project/work';
import type { ParcelDossier } from '../plu/fetch';
import type { Pt } from '../volume/frame';
import { setWorkshopHandle } from '../volume/handle';
import { createModel, oneBlock, type Project } from '../volume/model';
import { plantsSlot } from '../volume/plant';
import { variantsSlot } from '../volume/variants-part';
import { openKept } from './kept';
import { MAX_PROPOSALS, MAX_STUDIES, readStudies, studiesSlot, type Studies } from './part';
import { createShelf, studiesText } from './shelf';

const ID = '75111 AP 0015';
const KEY = `polis.volume.${ID}`;
const box = (x: number): Pt[] => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
const start: Project = { blocks: oneBlock(box(0), 2, 3), baseZ: 100, testRule: false, testSides: [] };
const tree = (id: number) => ({ id, at: [id, 20] as Pt, kind: 'tilia cordata' });
const store = new Map<string, string>();
let room = Infinity;
beforeEach(() => {
  store.clear();
  room = Infinity;
  setWorkshopHandle(null);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => void store.delete(k), key: (i: number) => [...store.keys()][i], get length() { return store.size; },
    setItem: (k: string, v: string) => { if ([...store].reduce((s, [n, x]) => s + (n === k ? 0 : x.length), v.length) > room) throw new Error('full'); store.set(k, v); },
  });
});
const get = (k: string) => JSON.parse(store.get(k) ?? 'null');

/** As the workshop does it. */
function open(first: Project = get(KEY)?.project ?? start) {
  const kept = openKept(ID, KEY, 'c', first);
  const model = createModel(kept.start);
  const shelf = createShelf(model, kept.opened, kept.closed);
  const save = () => kept.save(shelf.now(), model.settled);
  setWorkshopHandle({
    parcelId: ID, model, kept: () => kept.textsOf(shelf.now(), model.settled),
    drawing: () => { const { volume } = shelf.now(); const { plants: _, ...p } = model.settled; return { corners: 'c', project: { ...p, blocks: volume.blocks, baseZ: volume.z } }; },
  } as never);
  return { kept, model, shelf, save, taller: (levels: number) => model.edit({ blocks: model.project.blocks.map((b) => ({ ...b, levels })) }), levels: () => model.project.blocks.map((b) => b.levels) };
}
const dossier = { parcel: { id: ID, geometry: { type: 'Polygon', coordinates: [[[2, 48], [2.1, 48], [2.1, 48.1], [2, 48]]] } }, rules: [] } as unknown as ParcelDossier;

describe('several drawings, one at a time', () => {
  it('each has its volumes, trees and level; « Volume » is not touched by them', () => {
    const { model, shelf, taller, levels } = open();
    model.edit({ plants: [tree(1)] });
    expect(shelf.add('copy')).toBeNull();
    expect([shelf.open, model.project.plants, model.canUndo()]).toEqual([1, [tree(1)], false]);
    taller(5);
    model.edit({ baseZ: 103, plants: [tree(1), tree(2)] });
    expect(shelf.add('copy')).toBeNull();
    taller(7);
    expect(shelf.add('empty')).toBeNull();
    expect([model.project.blocks, model.project.baseZ, model.project.plants]).toEqual([[], 103, []]);
    const see = (id: number | null) => { expect(shelf.show(id)).toBeNull(); return [levels(), model.project.baseZ, model.project.plants!.length]; };
    expect([see(null), see(1), see(2), see(3)]).toEqual([[[2], 100, 1], [[5], 103, 2], [[7], 103, 2], [[], 103, 0]]);
    expect(shelf.cards().map((c) => [c.id, c.from])).toEqual([[null, undefined], [1, 0], [2, 1], [3, undefined]]);
  });
  it('« Annuler » never brings one drawing into another', () => {
    const { model, shelf, taller, levels } = open();
    taller(4);
    shelf.add('copy');
    expect(model.undo()).toBe(false);
    taller(6);
    shelf.show(null);
    expect([model.undo(), model.redo(), levels()]).toEqual([false, false, [4]]);
    shelf.show(1);
    expect(levels()).toEqual([6]);
    taller(9);
    model.undo();
    expect([levels(), shelf.now().studies!.list[0].blocks[0].levels]).toEqual([[6], 6]);
  });
  it('a solution only shown is in none of them, and a volume that is held stops everything', () => {
    const { model, shelf } = open();
    model.preview({ baseZ: 107 });
    shelf.add('copy');
    expect([model.project.baseZ, shelf.now().volume.z]).toEqual([100, 100]);
    for (const finger of [true, false]) {
      const letGo = model.hold(1, finger);
      expect([shelf.show(null), shelf.add('copy'), shelf.remove(1), shelf.toVolume()].every((x) => typeof x === 'string')).toBe(true);
      letGo();
    }
    expect([shelf.open, shelf.cards().length, shelf.bin().length]).toEqual([1, 2, 0]);
  });
  it('deleted: kept in « Corbeille », and its number is never given again', () => {
    const { shelf, taller, levels } = open();
    shelf.add('copy');
    taller(5);
    shelf.add('copy');
    expect(shelf.remove(2)).toBeNull();
    expect([shelf.open, shelf.bin().map((p) => p.id)]).toEqual([null, [2]]);
    shelf.add('copy');
    expect(shelf.open).toBe(3);
    expect(shelf.remove(1)).toBeNull(); // one that is not shown
    expect(shelf.open).toBe(3);
    expect(shelf.restore(2)).toBeNull();
    expect([shelf.cards().map((c) => c.id), shelf.card(2)!.drawn.blocks[0].levels]).toEqual([[null, 2, 3], 5]);
    taller(11); // not looked at yet by anyone
    shelf.empty();
    expect(levels()).toEqual([11]);
    expect([shelf.bin(), shelf.now().studies!.next]).toEqual([[], 4]);
  });
  it('« Volume » takes a copy; what it had is kept once', () => {
    const { shelf, taller, levels } = open();
    taller(3);
    shelf.add('copy');
    taller(8);
    expect(shelf.toVolume('31/12/2026')).toBeNull();
    expect([shelf.open, levels(), shelf.bin().map((p) => [p.id, p.name, p.blocks[0].levels])]).toEqual([null, [8], [[2, 'Volume, avant 1 (31/12/2026)', 3]]]);
    taller(9);
    expect(shelf.card(1)!.drawn.blocks[0].levels).toBe(8); // the study stays as it was judged
    shelf.show(1);
    taller(4);
    shelf.show(null);
    taller(4);
    shelf.show(1);
    expect(shelf.toVolume()).toBeNull();
    expect(shelf.bin()).toHaveLength(1); // the same as the proposal: not twice
  });
  it('refuses the thirteenth, and what could not all be saved together', () => {
    const { model, shelf } = open();
    for (let i = 0; i < MAX_PROPOSALS; i++) expect(shelf.add('copy')).toBeNull();
    expect(shelf.add('copy')).toMatch(/12 propositions au plus/);
    const round = (r: number): Pt[] => Array.from({ length: 900 }, (_, i): Pt => [r * Math.cos(i / 143.3), r * Math.sin(i / 143.3)]);
    const heavy = (n: number) => Array.from({ length: n }, (_, i) => ({ ...start.blocks[0], id: i + 1, outline: round(10 + i / 7), from: i * 6 }));
    let k = 1;
    while (k < 40 && model.edit({ blocks: heavy(k) })) k++;
    expect(k).toBeLessThan(40);
    expect(model.why()).toMatch(/trop détaillées/);
    expect(studiesText(shelf.now().studies!).length).toBeLessThanOrEqual(MAX_STUDIES);
    expect(model.edit({ blocks: heavy(1) })).toBe(true); // the way back stays open
  });
  it('writes the same text as JSON, unread ones included', () => {
    const { shelf } = open();
    shelf.add('copy');
    const s = { ...shelf.now().studies!, unread: [{ id: 9 }], unreadBin: [7] };
    expect(JSON.parse(studiesText(s))).toEqual(JSON.parse(JSON.stringify(s)));
    expect(JSON.parse(studiesText({ next: 1, list: [], bin: [] }))).toEqual({ next: 1, list: [], bin: [] });
  });
});

describe('kept in the browser', () => {
  it('comes back as it was left, on the same drawing', () => {
    const a = open();
    a.model.edit({ plants: [tree(1)] });
    a.shelf.add('copy');
    a.taller(6);
    a.model.edit({ hidden: ['bati'], plants: [tree(2)] });
    expect(a.save()).toBe(true);
    expect([get(KEY).project.blocks[0].levels, get(KEY).project.hidden, get(plantsSlot(ID)).a]).toEqual([2, ['bati'], [tree(1)]]); // the site is common
    const b = open();
    expect([b.shelf.open, b.levels(), b.model.project.hidden, b.model.project.plants]).toEqual([1, [6], ['bati'], [tree(2)]]);
    b.shelf.show(null);
    expect([b.levels(), b.model.project.plants]).toEqual([[2], [tree(1)]]);
  });
  it('a project without proposals is written as before', () => {
    const a = open();
    a.taller(4);
    a.save();
    expect([...store.keys()]).toEqual([KEY]);
    expect(gather(dossier, null).parts).toBeUndefined();
  });
  it('full: nothing is half written, and the project saved in the library is right', () => {
    const a = open();
    a.shelf.add('copy');
    a.save();
    const before = new Map(store);
    room = [...store.values()].reduce((s, x) => s + x.length, 0) + 20;
    a.shelf.add('copy');
    a.taller(12);
    expect(a.save()).toBe(false);
    expect(new Map(store)).toEqual(before);
    const s = gather(dossier, null).parts!.find((p) => p.name === 'etudes')!.data as Studies;
    expect(s.list.map((p) => p.blocks[0].levels)).toEqual([2, 12]);
    expect(JSON.parse(rawWork(ID)[studiesSlot(ID)]!)).toEqual(JSON.parse(JSON.stringify(s)));
  });
  it('what a newer Polis wrote, or what is damaged, is left alone and closes the list', () => {
    for (const put of [() => store.set(`polis.parts-aside.${ID}`, JSON.stringify([{ name: 'etudes', version: 2, data: { a: 1 } }])), () => store.set(studiesSlot(ID), '{"list":')]) {
      store.clear();
      put();
      const was = new Map(store);
      const a = open();
      expect([a.shelf.add('copy'), a.kept.note]).toEqual([a.kept.closed, a.kept.closed]);
      expect(a.kept.closed).toBeTruthy();
      a.taller(3);
      expect(a.save()).toBe(true);
      for (const [k, v] of was) expect(store.get(k)).toBe(v);
    }
  });
});

describe('variants A and B of an older project', () => {
  const b = oneBlock(box(3), 9, 3);
  const old = (on: 0 | 1, more: object = {}) => {
    store.set(KEY, JSON.stringify({ corners: 'c', project: start }));
    store.set(variantsSlot(ID), JSON.stringify({ on, names: ['Cour', 'Tour'], other: b, z: 104, ...more }));
    store.set(plantsSlot(ID), JSON.stringify({ a: [tree(1)], b: [tree(2), tree(3)] }));
  };
  it('become proposals 1 and 2; opening alone writes nothing', () => {
    for (const on of [0, 1] as const) {
      store.clear();
      old(on);
      const was = new Map(store);
      const x = open();
      expect(x.shelf.cards().map((c) => c.name)).toEqual(['Volume', 'Cour', 'Tour']);
      expect([x.shelf.open, x.levels(), x.model.project.baseZ, x.model.project.plants!.length]).toEqual([on + 1, [2], 100, on ? 2 : 1]);
      x.model.select({ block: 1 });
      expect(x.save()).toBe(true);
      expect(new Map(store)).toEqual(was);
      expect(gather(dossier, null).parts!.map((p) => p.name)).not.toContain('etudes');
      x.shelf.show(2 - on);
      expect([x.levels(), x.model.project.baseZ, x.model.project.plants!.length]).toEqual([[9], 104, on ? 1 : 2]);
      expect(x.save()).toBe(true);
      expect([store.has(variantsSlot(ID)), get(plantsSlot(ID)), get(KEY).project.blocks[0].levels]).toEqual([false, { a: on ? [tree(2), tree(3)] : [tree(1)], b: [] }, 2]);
      expect(readStudies(get(studiesSlot(ID)))!.list.map((p) => [p.blocks[0].levels, p.z, p.plants.length])).toEqual(on ? [[9, 104, 1], [2, 100, 2]] : [[2, 100, 1], [9, 104, 2]]);
      const y = open();
      expect([y.shelf.open, y.levels()]).toEqual([2 - on, [9]]);
    }
  });
  it('that cannot be converted stay as they came, with the trees of both', () => {
    old(1);
    store.set(plantsSlot(ID), JSON.stringify({ a: [tree(1)], b: 'x' }));
    const was = [variantsSlot(ID), plantsSlot(ID)].map((k) => store.get(k));
    const x = open();
    expect([x.shelf.cards().length, x.kept.note]).toEqual([1, expect.stringMatching(/A et B/)]);
    x.taller(5);
    x.save();
    expect([variantsSlot(ID), plantsSlot(ID)].map((k) => store.get(k))).toEqual(was);
    // Proposals can be there as well: the pair is not taken for them a second time.
    store.set(plantsSlot(ID), JSON.stringify({ a: [tree(1)], b: [tree(2)] }));
    store.set(studiesSlot(ID), JSON.stringify({ next: 5, list: [], bin: [] }));
    const y = open();
    expect([y.shelf.cards().length, y.model.project.plants]).toEqual([1, [tree(2)]]);
    y.model.edit({ plants: [tree(7)] });
    y.save();
    expect([get(plantsSlot(ID)), store.get(variantsSlot(ID))]).toEqual([{ a: [tree(1)], b: [tree(7)] }, was[0]]);
  });
  it('full at the first change: both are still there, and the library gets them right', () => {
    old(0);
    const was = new Map(store);
    room = [...store.values()].reduce((s, x) => s + x.length, 0) + 50;
    const x = open();
    x.taller(3);
    expect(x.save()).toBe(false);
    expect(new Map(store)).toEqual(was);
    const parts = gather(dossier, null).parts!;
    expect(parts.map((p) => p.name).sort()).toEqual(['etudes', 'plantations']);
    expect((parts.find((p) => p.name === 'etudes')!.data as Studies).list.map((p) => p.blocks[0].levels)).toEqual([3, 9]);
  });
});

describe('« Volume » and « Études », each with its own drawing', () => {
  it('« Études » comes back to its proposal after « Volume », and the project remembers it', () => {
    const { shelf, model, taller, save, levels } = open();
    shelf.add('copy');
    taller(6);
    shelf.show(null);
    expect([shelf.open, shelf.last, levels()]).toEqual([null, 1, [2]]);
    taller(3); // drawn in « Volume », not in the proposal
    save();
    expect([get(KEY).project.blocks[0].levels, get(studiesSlot(ID)).open, get(studiesSlot(ID)).list[0].blocks[0].levels]).toEqual([3, 1, 6]);
    const volume = openKept(ID, KEY, 'c', get(KEY).project, true);
    const wall = openKept(ID, KEY, 'c', get(KEY).project);
    expect([volume.shown, volume.start.blocks[0].levels, wall.shown, wall.start.blocks[0].levels]).toEqual([null, 3, 1, 6]);
    expect(model.canUndo()).toBe(true);
  });
  it('looking at « Volume » of an old project with A and B converts nothing', () => {
    store.set(KEY, JSON.stringify({ corners: 'c', project: start }));
    store.set(variantsSlot(ID), JSON.stringify({ on: 1, names: ['Cour', 'Barre'], other: oneBlock(box(0), 7, 3), z: 102 }));
    const before = JSON.stringify([...store]);
    const kept = openKept(ID, KEY, 'c', start, true);
    const model = createModel(kept.start);
    const shelf = createShelf(model, kept.opened, kept.closed, kept.shown);
    expect([shelf.open, shelf.last, model.project.blocks[0].levels]).toEqual([null, 2, 2]);
    expect(kept.textsOf(shelf.now(), model.settled)).toEqual({});
    expect(JSON.stringify([...store])).toBe(before);
  });
  it('a copy can be made of another drawing than the one shown', () => {
    const { shelf, taller, levels } = open();
    shelf.add('copy');
    taller(9);
    expect(shelf.add('copy', null)).toBeNull();
    expect([shelf.open, levels(), shelf.card(2)!.from]).toEqual([2, [2], 0]);
  });
  it('idea and critique are kept, cut to size, taken away when empty, and follow a copy no more than they should', () => {
    const { shelf, save, model } = open();
    shelf.add('copy');
    const era = model.era;
    expect(shelf.write(1, 'idea', '  Une cour au sud ')).toBeNull();
    shelf.write(1, 'critique', 'x'.repeat(900));
    expect(model.era).toBe(era); // the drawing is not opened again
    save();
    const p = readStudies(get(studiesSlot(ID)))!.list[0];
    expect([p.idea, p.critique!.length]).toEqual(['Une cour au sud', 600]);
    shelf.write(1, 'critique', ' ');
    shelf.add('copy');
    expect([shelf.now().studies!.list[0].critique, shelf.now().studies!.list[1].idea]).toEqual([undefined, undefined]);
    expect(shelf.write(9, 'idea', 'a')).toMatch(/plus là/);
  });
});
