/** « En gradins » in « Proposer », and the other cards when the drawing has several platforms already. */
import { describe, expect, it } from 'vitest';
import { byId, type Block } from '../blocks';
import type { Pt } from '../frame';
import { translate } from '../shape';
import type { Ground } from '../site3d';
import { platformsOf, plotOf } from './grade';
import { clashes, gradeAt, propose, type Solution } from './propose';
import { around, ROOM } from './shift';

const RULES = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const vol = (id: number, outline: Pt[], more: Partial<Block> = {}): Block => ({ id, outline, holes: [], from: 0, levels: 2, floorH: 3, ...more });
const end = <T>(it: Generator<undefined, T>): T => { for (;;) { const r = it.next(); if (r.done) return r.value; } };
const by = (l: Solution[], aim: Solution['aims'][number]) => l.find((s) => s.aims.includes(aim));
const steep = plotOf(ground((x) => 100 + 0.2 * x), [box(-45, -40, 90, 80)])!;
const ask = (blocks: Block[], snap = 0, plot = steep) => end(propose(plot, platformsOf(blocks), RULES, undefined, { blocks, z: 100, snap }));
/** Three volumes that touch, 12 m each up a slope of 20 %. */
const row = [vol(1, box(-18, -6, 12, 12)), vol(2, box(-6, -6, 12, 12)), vol(3, box(6, -6, 12, 12))];

describe('« En gradins »', () => {
  it('each volume at its own middle, the whole balanced, less earth than on one level', () => {
    const list = ask(row);
    const [one, tiers] = [by(list, 'balanced')!, by(list, 'terraced')!];
    expect(list.filter((s) => s.aims.includes('terraced'))).toHaveLength(1);
    const z = tiers.blocks!.map((b) => tiers.level + b.from);
    expect(z[1] - z[0]).toBeCloseTo(2.4, 1);
    expect(z[2] - z[1]).toBeCloseTo(2.4, 1);
    expect(tiers.blocks!.every((b) => b.ground)).toBe(true);
    expect(Math.abs(tiers.g.brought - tiers.g.dug)).toBeLessThan(5); // one centimetre of level under 432 m²
    expect(tiers.g.dug + tiers.g.brought).toBeLessThan(0.6 * (one.g.dug + one.g.brought));
  });
  it('touching volumes at whole numbers of half storeys', () => {
    const { blocks } = by(ask(row, 0.5), 'terraced')!;
    for (const [a, b] of [[0, 1], [1, 2]]) { const k = (blocks![b].from - blocks![a].from) / 1.5; expect(k).toBeCloseTo(Math.round(k), 3); expect(k).toBeGreaterThan(0.5); }
  });
  it('what a card says is what the drawing gives once it is kept', () => {
    const t = by(ask(row, 0.5), 'terraced')!;
    const g = gradeAt(steep, platformsOf(t.blocks!), t.level, RULES)!;
    expect([g.dug, g.brought, g.platforms.map((p) => p.level)]).toEqual([t.g.dug, t.g.brought, t.g.platforms.map((p) => p.level)]);
  });
  it('what a volume carries goes with it; what hangs in the air stays', () => {
    const t = by(ask([...row, vol(4, box(6, -6, 12, 12), { from: 6, levels: 1 }), vol(5, box(-18, 10, 6, 6), { from: 9, air: true })]), 'terraced')!.blocks!;
    expect(byId(t, 4)!.from - byId(t, 3)!.from).toBeCloseTo(6, 3);
    expect(byId(t, 5)!.from).toBe(9);
  });
  it('no card for one volume, one group, volumes along the slope’s contour, or platforms that are there already', () => {
    expect(by(ask([row[0]]), 'terraced')).toBeUndefined();
    expect(by(ask(row.map((b) => ({ ...b, group: 1 }))), 'terraced')).toBeUndefined();
    expect(by(ask([vol(1, box(0, -20, 10, 10)), vol(2, box(0, 5, 10, 10))]), 'terraced')).toBeUndefined();
    expect(by(ask(by(ask(row, 0.5), 'terraced')!.blocks!, 0.5), 'terraced')).toBeUndefined();
  });
  it('a volume off the parcel makes no terraces, and stays where it is', () => {
    const away = vol(2, box(60, -6, 12, 12));
    expect(by(ask([row[1], away]), 'terraced')).toBeUndefined();
    expect(by(ask([...row, { ...away, id: 9 }]), 'terraced')!.blocks![3].from).toBe(0);
  });
  it('a volume set by hand is not put back at its middle', () => {
    const hand = row.map((b, i): Block => ({ ...b, ground: true, ...(i ? { from: 0 } : { from: -7, fixed: true }) }));
    const t = by(ask(hand), 'terraced')!.blocks!;
    expect([t[0].from, t[0].fixed]).toEqual([-7, true]);
    expect([t[1].from, t[2].from].map((z) => Math.round(z * 10) / 10)).toEqual([0, 2.4]);
    expect(by(ask(hand.map((b): Block => ({ ...b, fixed: true }))), 'terraced')).toBeUndefined();
  });
  it('says when a volume goes up into one that hangs in the air', () => {
    const all = [...row, vol(4, box(6, -6, 12, 12), { from: 6.5, air: true })];
    expect(clashes(all, by(ask(all), 'terraced')!.blocks!)).toEqual([[2, 3]]);
    expect(clashes(row, by(ask(row), 'terraced')!.blocks!)).toEqual([]);
  });
  it('one volume off the parcel and the ground known only there: nothing breaks', () => {
    const list = ask([...row, vol(9, box(100, 0, 10, 10))]);
    expect(by(list, 'terraced')!.g.platforms).toHaveLength(3);
  });
});

describe('a drawing that has several platforms', () => {
  const three = row.map((b, i): Block => ({ ...b, ground: true, from: [-3, 0, 1.5][i] }));
  it('every card keeps the differences between them, and its level is that of ±0,00', () => {
    const list = ask(three).filter((s) => !s.blocks);
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) s.g.platforms.forEach((p, i) => expect(p.level - s.level).toBeCloseTo([-3, 0, 1.5][i], 5));
  });
  it('is found again at the right level when the lowest one is off the parcel', () => {
    const list = ask([...three, vol(9, box(100, 0, 10, 10), { ground: true, from: -9 })]).filter((s) => !s.blocks);
    const [b] = list;
    expect(b.g.platforms.map((p) => Math.round((p.level - b.level) * 100) / 100)).toEqual([-3, 0, 1.5]);
    expect(Math.abs(b.g.brought - b.g.dug)).toBeLessThan(3);
  });
  it('slides in one piece, platforms and all', () => {
    // The high volume is against the limit: moving down the slope takes the wall away.
    const there = three.map((b) => ({ ...b, outline: translate(b.outline, 26, 0) }));
    const here = by(ask(there), 'balanced')!;
    const found = end(around({ plot: steep, blocks: there, rules: RULES, room: { ...ROOM, turn: 0 }, here: { z: here.level, g: here.g }, kept: [] }));
    expect(found.length).toBeGreaterThan(0);
    for (const s of found) {
      expect(s.blocks!.map((b) => [b.from, b.ground])).toEqual(there.map((b) => [b.from, b.ground]));
      expect(s.g.platforms[0].level - s.level).toBeCloseTo(-3, 5);
    }
  });
});
