import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import { differences } from '../compare';
import { oneBlock, type Project } from '../model';
import { readVariants } from '../variants-part';
import { NONE, readTerrain } from './part';

const box = (x: number): Pt[] => [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]];
const start: Project = { blocks: oneBlock(box(0), 2, 3), baseZ: 100, testRule: false, testSides: [] };

describe('saved ground settings', () => {
  it('reads what it writes, and nothing that cannot be chosen', () => {
    const v = { way: 'terrasser', level: 'milieu', margin: 0, fill: 2, cut: 1.5 };
    expect(readTerrain(JSON.parse(JSON.stringify(v)))).toEqual(v);
    expect(readTerrain({ ...NONE, extra: 1 })).toEqual(NONE);
    expect(readTerrain({ ...v, soil: 'argile' })).toEqual({ ...v, soil: 'argile' });
    const steps = { high: 1.5, flat: 3 };
    expect(readTerrain({ ...v, steps: { ...steps, extra: 1 } })).toEqual({ ...v, steps });
    for (const bad of [null, {}, { high: 4, flat: 2 }, { high: 1, flat: 0 }, { high: '1', flat: 2 }]) expect(readTerrain({ ...v, steps: bad })).toBeNull();
    // From a newer Polis: the soil is unknown here, the rest is kept.
    expect(readTerrain({ ...v, soil: 'tourbe' })).toEqual(v);
    for (const bad of [null, 3, {}, { ...NONE, margin: 11 }, { ...NONE, cut: 0 }, { ...NONE, fill: '2' }, { ...NONE, way: 'pilotis' }, { ...NONE, cut: NaN }]) expect(readTerrain(bad)).toBeNull();
  });
});

describe('a level for each drawing', () => {
  it('is kept in the file, and left out when it is not a level', () => {
    const v = { on: 1, names: ['A', 'B'], other: start.blocks, z: 101.25 };
    expect(readVariants(JSON.parse(JSON.stringify(v)))!.z).toBe(101.25);
    expect('z' in readVariants({ ...v, z: 1e6 })!).toBe(false);
    expect('z' in readVariants({ ...v, z: undefined })!).toBe(false);
  });
  it('is compared, with the earth each one moves', () => {
    const at = (z: number) => ({ blocks: start.blocks, z, plants: [] });
    const asked: number[] = [];
    const d = differences(start, [at(100), at(103)], [box(0)], (_, __, z) => { asked.push(z!); return null; }, (_, z) => ({ dug: z, brought: 0 }));
    expect(asked).toEqual([100, 103]);
    expect(d.rows.find((r) => r.label === 'Sol fini')).toMatchObject({ a: 100, b: 103 });
    expect(d.rows.find((r) => r.label === 'Déblai')).toMatchObject({ a: 100, b: 100 });
    expect(differences(start, [at(100), at(100)], [box(0)], () => null).rows.some((r) => r.label === 'Sol fini' || r.label === 'Déblai')).toBe(false);
  });
});
