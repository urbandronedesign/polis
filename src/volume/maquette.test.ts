import { describe, expect, it } from 'vitest';
import { makeFrame } from './frame';
import { decorNote, readTrees, treesOf, USUAL } from './maquette';
import { N, cellAt, type Survey } from './roofs';
import type { Ground } from './site3d';

const frame = makeFrame(2.379, 48.859);
const ground: Ground = { z: new Float32Array(4).fill(40), n: 2, half: 200, source: 'test' };
const survey = (tops: [number, number, number][]): Survey => {
  const s: Survey = { z: new Float32Array(N * N).fill(40), own: new Uint16Array(N * N), roof: new Float32Array(N * N), trees: new Uint8Array(N * N), flown: null };
  for (const [x, y, h] of tops) for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
    const i = cellAt([x + a, y + b]);
    s.z[i] = 40 + h - Math.hypot(a, b);
    s.trees[i] = 1;
  }
  return s;
};

describe('trees of the card model', () => {
  it('reads mapped trees and only heights given in metres', () => {
    const node = (tags: Record<string, string>) => ({ type: 'node', lat: 48.859, lon: 2.379, tags });
    const t = readTrees({ elements: [node({ natural: 'tree', height: '12 m' }), node({ natural: 'tree', height: 'grand' }), node({ highway: 'crossing' }), { type: 'way' }] }, frame);
    expect(t.map((x) => x.height)).toEqual([12, null]);
  });
  it('gives a mapped tree the height measured there, once', () => {
    const t = treesOf([{ at: [10, 10], height: 5 }], survey([[10.5, 10, 15]]), ground);
    expect(t).toHaveLength(1);
    expect(t[0].height).toBeCloseTo(15, 0);
  });
  it('adds measured trees nobody mapped', () => {
    const t = treesOf([{ at: [10, 10], height: null }], survey([[-50, 30, 9], [80, -20, 3]]), ground);
    expect(t).toHaveLength(2);
    expect(t[0]).toMatchObject({ height: USUAL, known: false });
    expect(t[1].at[0]).toBeCloseTo(-50, 0);
  });
  it('says how many heights are not known, and what is missing', () => {
    const d = { streets: [], water: [], greens: [], trees: [], missing: ['eau (IGN)'] };
    const text = decorNote(d, treesOf([{ at: [0, 0], height: null }, { at: [300, 0], height: null }], null, ground), false);
    expect(text).toContain('1 arbres');
    expect(text).toContain('dont 1 sans hauteur');
    expect(text).toContain('Non récupéré : eau (IGN)');
    expect(text).not.toContain('LiDAR');
  });
});
