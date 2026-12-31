import { describe, expect, it } from 'vitest';
import type { SunReading } from '../volume/handle';
import type { Pt } from '../volume/frame';
import { oneBlock, type Project } from '../volume/model';
import type { Drawn } from './shelf';
import { createSuns, MAX_DAYS, readSuns, signOf, type Suns } from './suns';
import { figuresOf, RULE_OF } from './table';

const box = (x: number, y: number, w: number, d = w): Pt[] => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
const drawn = (levels: number): Drawn => ({ blocks: oneBlock(box(0, 0, 10), levels, 3), z: 30, plants: [] });
const read = (v: number): SunReading => ({ state: 'ready', day: '', parcel: { shares: [], mean: v }, around: { with: v + 1, without: 9 }, limits: 'Arbres comptés.' });
const DAY = '2026-06-21';

function bench(kept: Suns | null = null) {
  const b = { gaps: '', site: 'a' as string | null, list: [{ id: 1, drawn: drawn(1) }, { id: 2, drawn: drawn(2) }], kept, asked: [] as number[], during: (_: number) => {} };
  const suns = createSuns({
    read: () => b.kept, keep: (s) => { b.kept = s; return true; }, proposals: () => b.list, site: () => b.site, changed: () => undefined,
    async run(_, list, each, signal) {
      for (const [i, d] of list.entries()) {
        await Promise.resolve();
        if (signal.aborted) return;
        b.asked.push(d.blocks[0].levels);
        b.during(i);
        each(i, { ...read(d.blocks[0].levels), gaps: b.gaps, limits: b.gaps ? 'Arbres non comptés.' : 'Arbres comptés.' });
      }
    },
  });
  return { b, suns };
}

describe('sun hours of all the proposals', () => {
  it('works each out once, keeps it with its day, and finds it again when the project is opened', async () => {
    const { b, suns } = bench();
    expect(suns.of(1, b.list[0].drawn, DAY)).toBeNull();
    await suns.start(DAY);
    expect(suns.of(2, b.list[1].drawn, DAY)).toEqual({ parcel: 2, around: 3, limits: 'Arbres comptés.', gaps: '', old: false });
    expect(suns.of(2, b.list[1].drawn, '2026-12-21')).toBeNull();
    await suns.start(DAY);
    expect(b.asked).toEqual([1, 2]);
    // The same drawing, read from a file: other objects.
    const later = bench(readSuns(JSON.parse(JSON.stringify(b.kept))));
    expect(later.suns.missing(DAY)).toEqual([]);
  });
  it('a drawing or a site changed since is said to be old, and only that is worked out again', async () => {
    const { b, suns } = bench();
    await suns.start(DAY);
    const before = b.list[1].drawn;
    b.list[1] = { id: 2, drawn: drawn(5) };
    expect(suns.of(2, b.list[1].drawn, DAY)).toMatchObject({ parcel: 2, old: true });
    expect(suns.of(2, before, DAY)).toMatchObject({ parcel: 2, old: false }); // « Annuler »
    expect(suns.of(1, b.list[0].drawn, DAY)!.old).toBe(false);
    await suns.start(DAY);
    expect(b.asked).toEqual([1, 2, 5]);
    b.site = 'b';
    expect(b.list.map((p) => suns.of(p.id, p.drawn, DAY)!.old)).toEqual([true, true]);
    b.site = null; // still loading: nothing is known to be old, and nothing can be started
    expect(suns.of(1, b.list[0].drawn, DAY)!.old).toBe(false);
  });
  it('moves of the ground level and of trees count as another drawing, a name does not', () => {
    const d = drawn(3);
    expect(signOf({ ...d, blocks: [...d.blocks] })).toBe(signOf(d));
    expect(signOf({ ...d, blocks: [...d.blocks], z: 31 })).not.toBe(signOf(d));
    expect(signOf({ ...d, blocks: [...d.blocks], plants: [{ id: 1, at: [1, 1] }] as Drawn['plants'] })).not.toBe(signOf(d));
  });
  it('stops when asked, or when the site changes meanwhile; what was found stays', async () => {
    const { b, suns } = bench();
    b.during = (i) => { if (i === 1) b.site = 'other'; };
    await suns.start(DAY);
    expect(b.kept!.days[0].list.map((k) => k.id)).toEqual([1]);
    expect(suns.said()).toContain('Le site a changé');
    expect(suns.going()).toBeNull();
    const two = bench();
    two.b.during = () => two.suns.stop();
    await two.suns.start(DAY);
    expect(two.b.kept).toBeNull();
  });
  it('what was worked out without the trees says so by itself, and is asked for again', async () => {
    const { b, suns } = bench();
    b.gaps = 'arbres';
    await suns.start(DAY);
    expect(suns.missing(DAY)).toHaveLength(2);
    b.gaps = '';
    b.during = (i) => { if (i === 1) suns.stop(); };
    await suns.start(DAY);
    expect(b.list.map((p) => suns.of(p.id, p.drawn, DAY)!.limits)).toEqual(['Arbres comptés.', 'Arbres non comptés.']);
    expect(suns.missing(DAY).map((p) => p.id)).toEqual([2]);
  });
  it('a copy keeps its figure when its original is changed, or deleted', async () => {
    const { b, suns } = bench();
    await suns.start(DAY);
    const copy = b.list[0].drawn;
    b.list = [{ id: 1, drawn: drawn(7) }, b.list[1], { id: 3, drawn: copy }];
    await suns.start(DAY);
    expect(suns.of(3, copy, DAY)).toMatchObject({ parcel: 1, old: false });
    b.list = [{ id: 2, drawn: drawn(8) }, b.list[2]];
    await suns.start(DAY);
    expect(suns.of(3, copy, DAY)).toMatchObject({ parcel: 1, old: false });
    expect(b.kept!.days[0].list.map((k) => k.id)).toEqual([2, 3]);
  });
  it('« Arrêter » answers at once, and another can be started', async () => {
    const { b, suns } = bench();
    const first = suns.start(DAY);
    suns.stop();
    expect(suns.going()).toBeNull();
    await Promise.all([first, suns.start(DAY)]);
    expect([suns.going(), suns.missing(DAY)]).toEqual([null, []]);
    expect(b.asked).toEqual([1, 2]);
  });
  it('keeps a few days, and reads nothing it does not understand', async () => {
    const { b, suns } = bench();
    for (const d of ['2026-03-21', '2026-06-21', '2026-09-23', '2026-12-21', '2026-12-31']) await suns.start(d);
    expect(b.kept!.days.map((d) => d.day)).toEqual(['2026-12-31', '2026-12-21', '2026-09-23', '2026-06-21']);
    expect(b.kept!.days).toHaveLength(MAX_DAYS);
    expect(readSuns(b.kept)).toEqual(b.kept);
    for (const x of [null, {}, { days: 3 }]) expect(readSuns(x)).toBeNull();
    expect(readSuns({ days: [{ ...b.kept!.days[0], list: [{ id: 1, sign: 'a', site: 'b', parcel: 99, around: null, limits: '', gaps: '' }] }, null] })).toEqual({ days: [] });
  });
});

describe('figures of « Tableau »', () => {
  const land = [box(-5, -5, 20)]; // 400 m²
  const base: Project = { blocks: [], baseZ: 30, testRule: false, testSides: [] };
  const block = oneBlock(box(0, 0, 10), 3, 3)[0];
  it('the ground left free is what the volumes do not touch, inside the parcel', () => {
    const f = figuresOf(base, { blocks: [block, { ...block, id: 2, outline: box(0, 0, 14), from: 9, levels: 1 }], z: 30, plants: [] }, land, () => null);
    expect([f.free, f.footprint, f.height, f.floors, f.out]).toEqual([300, 196, 12, 496, 0]);
    // Half of it is over the neighbour's: only what is on the parcel is taken from it.
    const g = figuresOf(base, { blocks: [{ ...block, outline: box(10, 0, 10) }], z: 30, plants: [] }, land, () => ({ dug: 123, brought: 4 }));
    expect([g.free, g.out, g.dug, g.brought]).toEqual([350, 50, 120, 0]);
    expect(figuresOf(base, { blocks: [], z: 30, plants: [] }, land, () => null).free).toBe(400);
  });
  it('a volume half on a lower one and half on the ground takes the ground it stands on', () => {
    const lower = { ...block, id: 1, outline: box(0, 0, 10, 5), from: -3, levels: 1, ground: true as const };
    const over = { ...block, id: 2, outline: box(5, 0, 10, 5) };
    expect(figuresOf(base, { blocks: [lower, over], z: 30, plants: [] }, land, () => null).free).toBe(325);
  });
  it('only rules that are read beside a measure have one', () => {
    expect(RULE_OF.hauteur_max_m).toBe('height');
    expect(RULE_OF.stationnement_per_logement).toBeUndefined();
  });
});
