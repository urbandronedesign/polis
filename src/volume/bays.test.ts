import { describe, expect, it } from 'vitest';
import { confirmRule, type PluRule } from '../plu/rules';
import { carriedBays, markRest, markWall, readBays, wallsOf, type Bay } from './bays';
import type { Block } from './blocks';
import { move, solidOf } from './forme/solid';
import type { Pt } from './frame';
import { baysAsked } from './limits';
import { oneBlock } from './model';
import { gapsOf, wordsOf, type Ask } from './recul';
import { withShape } from './shaped';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** Walls: 0 south, 1 east, 2 north, 3 west. */
const plain = () => oneBlock(box(-5, -8, 5, 8), 4, 3);
const kinds = (b: Block) => wallsOf(b).map((w) => w.kind ?? '-');
const parcel = box(-9, -14, 9, 14);
const ask = (side: number, on: Bay[], need = 6): Ask => ({ side, need: () => need, who: 'Séparative', on });

describe('which walls a rule speaks of', () => {
  const rule = (quote: string, more: Partial<PluRule> = {}) => confirmRule({ key: 'retrait_limites_m', label: 'x', tier: 'B', value: 6, unit: 'm', provenance: 'confirmed', confirmed: false, citation: { quote, article: 'UG.3.1.2', url: 'https://x' }, ...more });
  it('the three cases of Paris UG.3.1.2, as printed', () => {
    expect(baysAsked(rule('Lorsqu’une façade* à édifier en vis-à-vis d’une limite séparative* comporte une ou plusieurs\nbaies* constituant l’éclairement premier de pièces principales*, le nu extérieur de la façade* doit être implanté à une distance minimale de 6 mètres par rapport à la limite séparative*.'))).toEqual(['main']);
    expect(baysAsked(rule('Lorsqu’une façade* à édifier en vis-à-vis d’une limite séparative* comporte une ou plusieurs\nbaies* dont aucune ne constitue l’éclairement premier d’une pièce principale*, le nu extérieur de la façade* doit être implanté à une distance minimale de 6 mètres.'))).toEqual(['other']);
    expect(baysAsked(rule('En cas d’implantation en retrait, le nu extérieur de la façade* doit être implanté à une distance minimale de 6 mètres.', { note: '4° Façades* ne comportant pas de baie' }))).toEqual(['blind']);
  });
  it('any window; and when it is not clear, the whole building as before', () => {
    expect(baysAsked(rule('Lorsque la façade comporte des baies, elle est à 6 mètres au moins de la limite.'))).toEqual(['main', 'other']);
    for (const q of ['Les constructions sont à 6 mètres au moins.', 'Lorsque le terrain est en pente, la distance est de 6 mètres.', 'Lorsque la façade comporte des baies sauf au rez-de-chaussée, elle est à 6 mètres.'])
      expect(baysAsked(rule(q)), q).toBeNull();
  });
});

describe('only the marked walls are measured', () => {
  it('nothing said yet: to be said, never « Manque »', () => {
    const [g] = gapsOf(plain(), parcel, [ask(1, ['main'])]);
    expect(g).toMatchObject({ none: true, unsaid: 1 });
    expect(wordsOf(g)).toEqual({ short: 'À préciser', long: 'Séparative : 1 mur à préciser à moins de 6,00 m', bad: false });
  });
  it('the east wall has main windows, 4 m from the east limit', () => {
    const b = markWall(plain(), 1, 1, 'main');
    const [east, west] = gapsOf(b, parcel, [ask(1, ['main']), ask(3, ['main'])]);
    expect(east.lack).toBeCloseTo(2, 6);
    expect(wordsOf(east)).toMatchObject({ short: 'Manque 2,00 m', bad: true });
    // The same wall turns its back to the west.
    expect(wordsOf(west).short).toBe('À préciser');
  });
  it('another kind of wall is not concerned; a far one needs nothing said', () => {
    expect(wordsOf(gapsOf(markWall(plain(), 1, 1, 'blind'), parcel, [ask(1, ['main'])])[0])).toMatchObject({ short: 'Aucun mur visé', bad: false });
    expect(gapsOf(plain(), parcel, [ask(1, ['main'], 3)])[0].unsaid).toBeUndefined();
  });
  it('a wall square to the limit does not look at it', () => {
    const b = markWall(oneBlock(box(-5, -8, 9, 8), 4, 3), 1, 0, 'main');
    expect(gapsOf(markWall(b, 1, 1, 'blind'), parcel, [ask(1, ['main'])])[0].none).toBe(true);
  });
});

describe('marks follow their wall', () => {
  it('a second touch takes back, and the rest in one go', () => {
    const one = markWall(plain(), 1, 1, 'main');
    expect(kinds(one[0])).toEqual(['-', 'main', '-', '-']);
    expect(markWall(one, 1, 1, 'main')[0].bays).toBeUndefined();
    expect(kinds(markRest(one, 'blind')[0])).toEqual(['blind', 'main', 'blind', 'blind']);
    expect(markRest(one, null)[0].bays).toBeUndefined();
  });
  it('moved, raised, pushed, a corner more, a quarter turn', () => {
    const [b] = markWall(plain(), 1, 1, 'main');
    const to = (outline: Pt[], more: Partial<Block> = {}) => kinds({ ...b, outline, ...more }).indexOf('main');
    expect(to(box(95, -8, 105, 8), { from: 6, levels: 9 })).toBe(1);
    expect(to(box(-5, -8, 15, 8))).toBe(1);
    expect(to([[-5, -8], [0, -8], [5, -8], [5, 8], [-5, 8]])).toBe(2);
    const f = ([x, y]: Pt): Pt => [-y, x];
    const turned = carriedBays(b, { ...b, outline: b.outline.map(f) }, f);
    const w = wallsOf(turned).find((k) => k.kind)!;
    expect(w.out.map((v) => Math.round(v) || 0)).toEqual([0, 1]);
    // Turned over: what looked east looks west.
    const m = ([x, y]: Pt): Pt => [-x, y];
    expect(wallsOf(carriedBays(b, { ...b, outline: b.outline.map(m).reverse() }, m)).find((k) => k.kind)!.out[0]).toBeCloseTo(-1, 6);
  });
  it('a free shape: each face is a wall, but not its roof', () => {
    const [b] = plain();
    const s = solidOf(b);
    const f = withShape(b, move(s, s.v.flatMap((v, i) => (v[2] > 11 && v[0] > 2 ? [i] : [])), [-3, 0, 0]));
    const all = wallsOf(f);
    const east = all.find((w) => w.out[0] > 0.9)!;
    expect(all.every((w) => Math.abs(w.out[0]) + Math.abs(w.out[1]) > 0.9)).toBe(true);
    const [g] = gapsOf(markWall([f], 1, east.face, 'main'), parcel, [ask(1, ['main'])]);
    expect(g.has).toBeCloseTo(4, 5);
  });
  it('read back, and what is damaged is left out', () => {
    const { bays } = markWall(plain(), 1, 1, 'main')[0];
    expect(readBays(JSON.parse(JSON.stringify(bays)))).toEqual(bays);
    for (const bad of [null, {}, [null], [{ ...bays![0], kind: 'x' }], [{ ...bays![0], at: [1, 2] }], [{ ...bays![0], out: [9, 0] }]]) expect(readBays(bad)).toBeUndefined();
  });
});
