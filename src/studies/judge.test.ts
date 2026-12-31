import { describe, expect, it } from 'vitest';
import { createModel, oneBlock, type Project } from '../volume/model';
import type { Pt } from '../volume/frame';
import { MAX_CRITERIA, readStudies, type Studies } from './part';
import { studyPart, type StudyInput } from './report';
import { signOf } from './suns';
import { createShelf, drawnOf, originOf, studiesText } from './shelf';

const box = (w: number): Pt[] => [[0, 0], [w, 0], [w, w], [0, w]];
const start: Project = { blocks: oneBlock(box(10), 3, 3), baseZ: 30, testRule: false, testSides: [], plants: [] };
function bench() {
  const model = createModel(start);
  const shelf = createShelf(model, { volume: drawnOf(start), studies: null });
  shelf.add('copy');
  shelf.add('copy');
  const taller = (n: number) => model.edit({ blocks: model.project.blocks.map((b) => ({ ...b, levels: n })) });
  return { model, shelf, taller, back: () => readStudies(JSON.parse(studiesText(shelf.now().studies!))) };
}
const DAY = '2026-12-31';

describe('criteria and marks', () => {
  it('are the students’ own words, the same for all, and come back from a file as they were', () => {
    const { shelf, back } = bench();
    expect(shelf.criterion(null, '  Cour calme ')).toBeNull();
    expect(shelf.criterion(null, 'cour CALME')).toContain('déjà');
    expect(shelf.criterion(null, ' ')).not.toBeNull();
    shelf.criterion(null, 'Rue');
    expect(shelf.judge(1, { c: 1, is: 'atout', say: 'au nord' })).toBeNull();
    shelf.judge(1, { c: 2, say: 'à voir' });
    shelf.judge(2, { c: 1, is: 'reserve' });
    shelf.criterion(1, 'Cour très calme');
    const s = shelf.judged()!;
    expect(s.criteria).toEqual([{ id: 1, text: 'Cour très calme' }, { id: 2, text: 'Rue' }]);
    expect(s.list.map((p) => p.marks)).toEqual([[{ c: 1, is: 'atout', say: 'au nord' }, { c: 2, say: 'à voir' }], [{ c: 1, is: 'reserve' }]]);
    expect(back()).toEqual(JSON.parse(studiesText(s)));
    shelf.judge(2, { c: 1 });
    expect(shelf.judged()!.list[1]).not.toHaveProperty('marks');
  });
  it('one that is taken away takes its marks along, in the bin too; its number wakes nothing', () => {
    const { shelf } = bench();
    shelf.criterion(null, 'A');
    shelf.judge(1, { c: 1, is: 'atout' });
    shelf.judge(2, { c: 1, is: 'atout' });
    shelf.remove(2);
    shelf.dropCriterion(1);
    shelf.criterion(null, 'B');
    shelf.restore(2);
    expect(shelf.judged()!.list.map((p) => p.marks)).toEqual([undefined, undefined]);
    for (let i = 0; i < 9; i++) shelf.criterion(null, `c${i}`);
    expect(shelf.judged()!.criteria).toHaveLength(MAX_CRITERIA);
  });
  it('what a file says wrongly is left out, and the rest stays', () => {
    const { shelf } = bench();
    const raw = JSON.parse(studiesText(shelf.now().studies!));
    raw.criteria = [{ id: 1, text: 'A' }, { id: 1, text: 'twice' }, { id: 'x', text: 'B' }, 7];
    raw.list[0].marks = [{ c: 1, is: 'best' }, { c: 1, is: 'atout' }, null];
    raw.choice = { id: 99, why: 'nobody' };
    const s = readStudies(raw)!;
    expect([s.criteria, s.list[0].marks, s.choice, s.list.length]).toEqual([[{ id: 1, text: 'A' }], [{ c: 1, is: 'atout' }], undefined, 2]);
  });
});

describe('the choice', () => {
  it('needs a reason; the study stays, « Volume » gets a copy and its own drawing is not lost', () => {
    const { shelf, model, taller, back } = bench();
    taller(7); // proposal 2 is shown
    expect(shelf.retain(2, { why: ' ' }, true, DAY)).toContain('pourquoi');
    shelf.show(null);
    taller(4);
    shelf.show(1);
    expect(shelf.volumeFree()).toBe(false);
    expect(shelf.retain(2, { why: 'Le ciel', take: 'La cour de 1' }, true, DAY)).toBeNull();
    expect([shelf.open, model.project.blocks[0].levels]).toEqual([1, 3]); // what is on the wall stays
    expect(shelf.card(null)).toMatchObject({ from: 2, drawn: { blocks: [{ levels: 7 }] } });
    expect(originOf(shelf.card(null)!)).toBe('issu de 2');
    expect(shelf.bin().map((p) => p.blocks[0].levels)).toEqual([4]);
    expect(back()!.choice).toMatchObject({ id: 2, why: 'Le ciel', take: 'La cour de 1', day: DAY });
    expect(shelf.volumeFree()).toBe(true);
  });
  it('without a copy, « Volume » is left alone; the one that is kept cannot be thrown away', () => {
    const { shelf } = bench();
    const volume = shelf.now().volume;
    shelf.retain(1, { why: 'x' }, false, DAY);
    expect(shelf.now().volume).toBe(volume);
    expect(shelf.card(null)!.from).toBeUndefined();
    expect(shelf.remove(1)).toContain('retenue');
    shelf.unretain();
    expect([shelf.judged()!.choice, shelf.remove(1)]).toEqual([undefined, null]);
  });
  it('other reasons later do not hide that the drawing has changed since', () => {
    const { shelf, taller } = bench();
    shelf.retain(2, { why: 'x' }, false, DAY);
    const { sign } = shelf.judged()!.choice!;
    taller(9);
    shelf.retain(2, { why: 'y' }, false, '2027-01-05');
    expect(shelf.judged()!.choice).toEqual({ id: 2, why: 'y', day: DAY, sign });
  });
});

describe('the mark of the drawing that was chosen', () => {
  it('is the same whatever the order of the fields, and when the altitude comes later', () => {
    const b = { ...start.blocks[0], group: 1 };
    const turned = Object.fromEntries(Object.entries(b).reverse()) as unknown as typeof b;
    expect(signOf({ blocks: [turned], z: 3, plants: [] })).toBe(signOf({ blocks: [b], z: 3, plants: [] }));
    const flat = { ...start, baseZ: 0 };
    const shelf = createShelf(createModel(flat), { volume: drawnOf(flat), studies: null });
    shelf.add('copy');
    shelf.retain(1, { why: 'x' }, false, DAY);
    shelf.level(35);
    const s = shelf.judged()!;
    expect([s.list[0].z, s.choice!.sign]).toEqual([35, signOf(s.list[0])]);
  });
});

describe('words erased by a press too many', () => {
  it('come back: a criterion with its marks, in the bin too, and the choice', () => {
    const { shelf } = bench();
    shelf.criterion(null, 'A');
    shelf.judge(1, { c: 1, is: 'atout' });
    shelf.judge(2, { c: 1, say: 'non' });
    shelf.remove(2);
    shelf.retain(1, { why: 'x' }, false, DAY);
    const was = shelf.said();
    shelf.dropCriterion(1);
    shelf.unretain();
    expect(shelf.said()).toEqual({ marks: [] });
    expect(shelf.sayAgain(was)).toBeNull();
    expect(shelf.said()).toEqual(was);
    shelf.unretain();
    shelf.remove(1);
    expect(shelf.sayAgain(was)).toContain('plus dans la liste');
  });
});

describe('« Études formelles » of the document', () => {
  const input = (studies: Studies, over: Partial<StudyInput> = {}): StudyInput => ({
    studies, base: start, land: [box(20)], moved: () => null, sun: null, day: DAY, when: '31/12/2026 à 12:00', cut: null, sited: true, missing: [], credit: 'IGN',
    around: { parcel: [box(20)], solids: [], decor: null, ground: null, sun: [0, 0, 1], winter: false, models: [] },
    shown: (p) => ({ project: { ...start, blocks: p.blocks, baseZ: p.z }, finished: null, trees: [] }), ...over,
  });
  it('shows them all in the order they were made, with the choice, and ranks nothing', () => {
    const { shelf } = bench();
    shelf.write(1, 'critique', 'Trop <fermée>');
    shelf.criterion(null, 'Cour calme');
    shelf.judge(1, { c: 1, is: 'reserve', say: 'bruit' });
    shelf.retain(2, { why: 'Le ciel' }, false, DAY);
    const { blocks, plu } = studyPart(input(shelf.judged()!))!;
    expect(blocks.flatMap((b) => (b.kind === 'heading' ? [b.text] : []))).toEqual(['Proposition retenue : 2 · Proposition 2', 'Mesures de toutes les propositions', '1 · Proposition 1', '2 · Proposition 2, retenue']);
    expect(blocks).toContainEqual({ kind: 'kv', label: 'Cour calme', value: 'Réserve : bruit' });
    expect(blocks.filter((b) => b.kind === 'figure')).toHaveLength(2);
    expect(plu).toBe(true); // a rule may be cut in two, criterion then note: the advice goes with any judgement
    const bare = bench().shelf;
    expect(studyPart(input(bare.judged()!))!.plu).toBe(false);
    bare.rename(2, 'Hauteur max PLU 18 m');
    bare.remove(2);
    expect(studyPart(input(bare.judged()!))!.plu).toBe(true);
  });
  it('says what is missing: of the site, of the workshop, of the list', () => {
    const words = (s: Studies, over: Partial<StudyInput> = {}) => studyPart(input(s, over))!.blocks.flatMap((b) => ('text' in b ? [b.text] : [])).join(' ');
    const s = bench().shelf.judged()!;
    expect(words(s)).not.toMatch(/Non récupéré|illisible|ne peut pas/);
    expect(words(s, { missing: ['relief (IGN)'] })).toContain('Non récupéré : relief (IGN).');
    expect(words(s, { sited: false })).toMatch(/coupe.*soleil/);
    const one = words({ ...s, unread: [{ id: 7 }], choice: { id: 7, why: 'x', day: DAY, sign: '' } });
    expect(one).toContain('Une proposition ne peut pas être lue');
    expect(one).toContain('retenue : 7 (illisible ici)');
    expect(one).not.toContain('toutes les propositions');
    expect(words({ next: 8, list: [], bin: [], unread: [{ id: 7 }] })).toContain('gardée');
  });
  it('is absent when nobody made a proposal', () => {
    expect(studyPart(input({ next: 1, list: [], bin: [] }))).toBeNull();
  });
});
