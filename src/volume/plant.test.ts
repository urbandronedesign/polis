import { describe, expect, it } from 'vitest';
import { siteDxf } from '../dxf/site';
import { makeFrame, type Pt } from './frame';
import { createModel, oneBlock, type Project } from './model';
import { KINDS, MAX_PLANTS, coveredBy, createWoods, offLand, plantsOf, plantsPart, readPlants, sizeOf, treeOf, writePlants } from './plant';
import { planterOf } from './plant-tool';
import { codesOf, plantMarks, treeMarks } from './tree-draw';

const square = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const start = (): Project => ({ blocks: oneBlock(square(0, 0, 10), 2, 3), baseZ: 30, testRule: false, testSides: [] });
const land = [square(-20, -20, 40)];
const setup = () => {
  const model = createModel(start());
  const planter = planterOf(model);
  planter.setSite({ land, ground: () => null, buildings: () => [square(50, 50, 10)] });
  return { model, planter, list: () => plantsOf(model.project) };
};

describe('planted trees', () => {
  it('plants, moves and removes in one step each, on the ground only', () => {
    const { model, planter, list } = setup();
    expect(planter.plant([-5, -5])).toBeNull();
    expect(planter.plant([5, 5])).toMatch(/volume/);
    expect(planter.plant([55, 55])).toMatch(/bâtiment/);
    expect(planter.plant([500, 0])).toMatch(/loin/);
    expect(list()).toHaveLength(1);
    const held = planter.grab(planter.picked!, true)!;
    expect(planter.grab(planter.picked!, true)).toBeNull();
    expect(model.undo()).toBe(false);
    held.to([-8, -5]);
    held.to([-9, -5]);
    expect(held.to([5, 5])).toMatch(/volume/);
    held.end();
    expect(list()[0].at).toEqual([-9, -5]);
    model.undo();
    expect(list()[0].at).toEqual([-5, -5]);
    expect(planter.remove()).toBeNull();
    expect(list()).toHaveLength(0);
    model.undo();
    model.undo();
    expect(list()).toHaveLength(0);
    expect(model.canUndo()).toBe(false);
  });
  it('can be picked, moved, changed and removed once « Planter » is off, one thing chosen at a time', () => {
    const { model, planter, list } = setup();
    planter.setOn(true);
    planter.plant([-5, -5]);
    planter.setOn(false);
    expect(planter.picked).toBeNull();
    model.select({ block: 1 });
    planter.pick(planter.at([-5, -5], 1));
    expect([planter.picked, model.selected]).toEqual([1, null]);
    const held = planter.grab(1, false)!;
    held.to([-9, -5]);
    held.end();
    expect(planter.change({ kind: 'quercus robur', h: 9 })).toBeNull();
    expect(list()).toEqual([{ id: 1, at: [-9, -5], kind: 'quercus robur', h: 9 }]);
    model.select({ block: 1 });
    expect(planter.picked).toBeNull();
    planter.pick(1);
    planter.setAbsent(true);
    expect([planter.picked, planter.at([-9, -5], 1)]).toEqual([null, null]);
    planter.setAbsent(false);
    planter.pick(1);
    expect(planter.remove()).toBeNull();
    expect(list()).toHaveLength(0);
  });
  it('leaves no undo step for a tree brought back, nor for a mere tap', () => {
    const { model, planter } = setup();
    planter.plant([-5, -5]);
    planter.grab(1, false)!.end();
    const held = planter.grab(1, false)!;
    held.to([-9, -5]);
    held.to([-5, -5]);
    held.end();
    model.undo();
    expect(model.canUndo()).toBe(false);
  });
  it('says what is supposed, and takes typed sizes within limits', () => {
    const { planter, list } = setup();
    planter.plant([-5, -5]);
    expect(planter.words()).toMatch(/taille supposée/);
    expect(planter.change({ h: 12.5 })).toBeNull();
    expect(planter.change({ d: 6 })).toBeNull();
    expect(planter.words()).not.toMatch(/supposée/);
    expect(planter.change({ h: 80 })).toMatch(/Hauteur/);
    expect(planter.change({ h: NaN })).toMatch(/Hauteur/);
    planter.change({ h: null });
    expect(list()[0]).not.toHaveProperty('h');
    planter.plant([-30, 0]);
    expect(planter.words()).toMatch(/Hors de la parcelle/);
    expect(planter.facts()).toMatchObject({ count: 2, out: 1 });
  });
  it('reads back what it writes and refuses what is damaged', () => {
    const { model, planter } = setup();
    planter.plant([-5, -5]);
    planter.change({ h: 9 });
    const text = JSON.parse(JSON.stringify(writePlants([model.project.plants!, []])));
    expect(plantsPart.read(text)).toEqual(text);
    const one = text.a[0];
    for (const bad of [null, {}, { a: [] }, ...[{ at: [1e9, 0] }, { at: [null, 0] }, { h: 400 }, { d: '3' }, { id: 1.5 }, { kind: '<b>' }].map((x) => ({ a: [{ ...one, ...x }], b: [] })), { a: [one, one], b: [] },
      { a: Array.from({ length: MAX_PLANTS + 1 }, (_, i) => ({ ...one, id: i + 1 })), b: [] }]) expect(readPlants(bad)).toBeNull();
    const full = Array.from({ length: MAX_PLANTS }, (_, i) => ({ id: i + 1, at: [-123.45, -123.45], kind: 'liquidambar styraciflua', h: 12.5, d: 12.5 }));
    expect(JSON.stringify({ a: full, b: full }).length).toBeLessThan(plantsPart.maxText);
  });
  it('never mixes them with existing trees', () => {
    const t = treeOf({ id: 1, at: [-5, -5], kind: 'platanus hispanica' });
    expect(t.planted?.supposed).toEqual({ height: true, crown: true });
    expect(codesOf([t]).size).toBe(0);
    expect(treeMarks([t], { line: 1, thin: { line: 1 }, dot: 1 })).toBe('');
    expect(plantMarks([t], 0.1, '#000000')).toContain('<path');
    const join = createWoods();
    const { model, planter } = setup();
    const site = [{ ...t, planted: undefined }];
    expect(join(site, model.project)).toBe(site);
    planter.plant([-5, -5]);
    const both = join(site, model.project);
    expect(both).toHaveLength(2);
    expect(join(site, model.project)).toBe(both);
    model.edit({ blocks: oneBlock(square(-10, -10, 20), 1, 3) });
    expect(join(site, model.project)).toBe(site);
  });
  it('knows its species, courtyards and enclaves', () => {
    for (const k of KINDS.filter((x) => x.id)) { expect(k.latin, k.id).toBeTruthy(); expect(k.cycle, k.id).toBeTruthy(); expect(k.name).not.toBe(k.latin); expect(sizeOf({ kind: k.id }).crown).toBeGreaterThan(1); }
    const yard = [{ ...oneBlock(square(0, 0, 20), 1, 3)[0], holes: [square(5, 5, 10)] }];
    expect(coveredBy([2, 2], yard)).toBe(true);
    expect(coveredBy([10, 10], yard)).toBe(false);
    expect(offLand([0, 0], [square(-10, -10, 20), square(-1, -1, 2)])).toBe(true);
  });
  it('is in the DXF', () => {
    const { model, planter } = setup();
    planter.plant([-5, -5]);
    const text = siteDxf({ parcelId: 'X', frame: makeFrame(2.37, 48.85), parcel: [{ ring: land[0], holes: [] }], site: { neighbours: [], ground: null }, project: model.project, date: new Date(0) });
    expect(text).toContain('taille supposée');
    expect(text).not.toContain('NaN');
  });
});
