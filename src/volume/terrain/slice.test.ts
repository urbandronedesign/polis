/** « Couper en gradins »: one long building into pieces down the slope. */
import { describe, expect, it } from 'vitest';
import { areaOf, byId, refusal, settle, type Block } from '../blocks';
import type { Pt } from '../frame';
import { overlapArea } from '../shape';
import type { Ground } from '../site3d';
import { platformsOf, plotOf } from './grade';
import { clashes, gradeAt, moved } from './propose';
import { slice } from './slice';
import { lined } from './stages';

const RULES = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const vol = (id: number, outline: Pt[], more: Partial<Block> = {}): Block => ({ id, outline, holes: [], from: 0, levels: 2, floorH: 3, ...more });
const end = <T>(it: Generator<undefined, T>): T => { for (;;) { const r = it.next(); if (r.done) return r.value; } };
const land = [box(-45, -40, 90, 80)];
const steep = plotOf(ground((x) => 100 + 0.2 * x), land)!;
const long = vol(1, box(-18, -6, 36, 12));
const ask = (blocks: Block[], id = 1, snap = 0, plot = steep) => end(slice(plot, { blocks, z: 100, snap }, id, RULES));

describe('« Couper en gradins »', () => {
  it('2 to 4 equal pieces, each higher than the one before, less and less earth, balanced', () => {
    const { list, whole } = ask([long]);
    expect(list.map((s) => s.pieces)).toEqual([2, 3, 4]);
    let last = moved(whole!.g);
    for (const s of list) {
      const b = s.blocks!;
      expect(b).toHaveLength(s.pieces!);
      for (const x of b) expect(areaOf(x)).toBeCloseTo(432 / s.pieces!, 1);
      for (let i = 1; i < b.length; i++) { expect(b[i].from - b[i - 1].from).toBeCloseTo((36 / s.pieces!) * 0.2, 1); expect(overlapArea([b[i].outline], [b[i - 1].outline])).toBeLessThan(0.01); }
      expect(Math.abs(s.g.brought - s.g.dug)).toBeLessThan(5);
      expect(moved(s.g)).toBeLessThan(last);
      last = moved(s.g);
      expect(refusal(b)).toBeNull();
      expect(new Set(b.map((x) => x.id)).size).toBe(b.length);
      expect(b[0].id).toBe(1);
    }
  });
  it('what a card says is what the drawing gives once it is kept', () => {
    for (const s of ask([long], 1, 0.5).list) {
      const g = gradeAt(steep, platformsOf(settle(s.blocks!)), s.level, RULES)!;
      expect([g.dug, g.brought]).toEqual([s.g.dug, s.g.brought]);
      for (let i = 1; i < s.blocks!.length; i++) { const k = (s.blocks![i].from - s.blocks![i - 1].from) / 1.5; expect(k).toBeCloseTo(Math.round(k), 3); expect(k).toBeGreaterThan(0.5); }
    }
  });
  it('a building turned on the slope is cut square to itself', () => {
    const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
    const turned = vol(1, long.outline.map(([x, y]): Pt => [x * c - y * s, x * s + y * c]));
    for (const p of ask([turned]).list[0].blocks!) { expect(p.outline).toHaveLength(4); expect(areaOf(p)).toBeCloseTo(216, 0); }
  });
  it('is cut the other way when the ground changes only across it', () => {
    const wide = vol(1, box(-7, -18, 14, 36));
    const { list } = ask([wide]);
    expect(list.map((s) => s.pieces)).toEqual([2]);
    expect(list[0].blocks!.map((b) => Math.round(areaOf(b)))).toEqual([252, 252]);
  });
  it('with other volumes, none of them moves, nor ±0,00', () => {
    const other = vol(2, box(-18, 20, 10, 10));
    const hand = vol(3, box(20, 20, 10, 10), { ground: true, fixed: true, from: 4 });
    const { list } = ask([other, long, hand]);
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      expect(s.level).toBe(100);
      expect([byId(s.blocks!, 2)!.from, byId(s.blocks!, 3)]).toEqual([0, hand]);
      expect(s.blocks!.map((b) => b.id)).toEqual([2, 1, ...Array.from({ length: s.pieces! - 1 }, (_, i) => 4 + i), 3]);
    }
  });
  it('the pieces leave their group; one volume left alone is no group', () => {
    const mates = [long, vol(2, box(-18, 20, 10, 10)), vol(3, box(0, 20, 10, 10))].map((b) => ({ ...b, group: 7 }));
    const three = ask(mates).list[0].blocks!;
    expect(three.map((b) => b.group)).toEqual([undefined, undefined, 7, 7]);
    expect(ask(mates.slice(0, 2)).list[0].blocks!.every((b) => b.group === undefined)).toBe(true);
  });
  it('a height set by hand goes with the cut, floors and storey height stay', () => {
    const b = ask([{ ...long, ground: true, fixed: true, from: 3, levels: 4, floorH: 2.8 }]).list[0].blocks!;
    expect(b.every((x) => x.ground && !x.fixed && x.levels === 4 && x.floorH === 2.8)).toBe(true);
  });
  it('is left alone, and says why', () => {
    const no = (b: Partial<Block>, ...more: Block[]) => { const r = ask([{ ...long, ...b }, ...more]); expect(r.list).toEqual([]); return r.why; };
    expect(no({ holes: [[...box(-5, -2, 4, 4)].reverse()] })).toMatch(/cour/);
    expect(no({ roof: { kind: 'gable', angle: 30 } as unknown as Block['roof'] })).toMatch(/toit/);
    expect(no({}, vol(2, box(0, -6, 10, 12), { from: 6 }))).toMatch(/posé dessus/);
    expect(no({ from: 4 })).toMatch(/ne pose pas/);
    expect(no({ outline: box(-5, -5, 10, 10) })).toMatch(/trop court/);
    expect(no({ outline: box(100, 0, 36, 12) })).toMatch(/hors de la parcelle/);
    expect(ask([long], 9).why).toMatch(/Choisissez/);
    expect(ask([long], 1, 0, plotOf(ground(() => 100), land)!).why).toMatch(/ne monte pas assez/);
    expect(ask([long], 1, 1, plotOf(ground((x) => 100 + 0.03 * x), land)!).why).toMatch(/« Libre »/);
  });
  it('a U whose pieces would be in two parts keeps only the cuts that work', () => {
    const u = vol(1, [[-18, -10], [18, -10], [18, 10], [10, 10], [10, -2], [-10, -2], [-10, 10], [-18, 10]]);
    for (const s of ask([u]).list) expect(s.blocks).toHaveLength(s.pieces!);
  });
  it('whatever the angle or the shape, each piece is lined up with the one before', () => {
    const u: Pt[] = [[-18, -10], [18, -10], [18, 10], [8, 10], [8, -2], [-8, -2], [-8, 10], [-18, 10]];
    let n = 0;
    for (const ring of [long.outline, u]) for (let a = 0; a < 3; a += 0.2) {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      for (const x of ask([vol(1, ring.map(([x, y]): Pt => [x * c - y * s, x * s + y * c]))], 1, 0.5).list) { n++; expect(lined(x.blocks!, 0.5)).toBe(true); }
    }
    expect(n).toBeGreaterThan(20);
  });
  it('is judged on its own earth, whatever stands around', () => {
    const b = vol(1, box(-8, -20, 16, 8));
    const others = [0, 1, 2, 3].map((k) => vol(2 + k, box(-42 + 21 * k, 12, 19, 26)));
    expect(ask([b]).list).toHaveLength(1);
    expect(ask([b, ...others]).list).toHaveLength(1);
  });
  it('blames the shape when it is the shape', () => {
    const u = vol(1, [[-18, -10], [18, -10], [18, 10], [8, 10], [8, -2], [-8, -2], [-8, 10], [-18, 10]]);
    const up = (k: number) => plotOf(ground((_, y) => 100 + k * y), land)!;
    // Across the wings, both slices along the slope: one in one part, one in two.
    const r = ask([u], 1, 0.5, up(0.2));
    expect(r.list).toEqual([]);
    expect(r.why).toMatch(/forme/);
    expect(ask([u], 1, 0.5, up(0)).why).toMatch(/ne monte pas assez/);
    expect(ask([vol(1, box(-8, -4, 16, 8))], 1, 0, plotOf(ground((x) => 100 - 0.3 * Math.abs(x)), land)!).why).toMatch(/ne monte pas assez/);
  });
  it('no piece off the parcel or beyond the known ground; ±0,00 far from the ground changes nothing', () => {
    for (const s of ask([vol(1, box(20, -6, 60, 12))]).list) expect(s.g.platforms).toHaveLength(s.pieces!);
    const far = end(slice(steep, { blocks: [long], z: 200, snap: 0 }, 1, RULES)).list;
    expect(far.map((s) => [s.pieces, s.level + s.blocks![0].from])).toEqual(ask([long]).list.map((s) => [s.pieces, s.level + s.blocks![0].from]));
    expect(end(slice(steep, { blocks: [long, vol(2, box(-18, 20, 10, 10))], z: 200, snap: 0 }, 1, RULES)).why).toMatch(/trop loin/);
  });
  it('names a volume the pieces go into, by its place in the new list', () => {
    const all = [long, vol(2, box(8, -6, 10, 12), { from: 6.5, air: true })];
    const s = ask(all).list[0];
    expect(clashes(all, s.blocks!, long)).toEqual([[1, 2]]);
  });
});
