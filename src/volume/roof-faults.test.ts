import { describe, expect, it } from 'vitest';
import { checkRoofs, FAULT_TYPES, type DistrictReport, type FaultType } from '../../scripts/roof-faults';
import type { Pt } from './frame';
import { roofMesh, type Footprint, type Heights, type P3, type Roof, type RoofFace } from './lod2';

const G = 30;
const HALF = 40;
const N = 160;

const roofOf = (...rings: P3[][]): Roof => ({
  id: 'r', kind: 'complexe', method: 'plans', note: '', faces: rings.map((r): RoofFace => ({ ring: r.map(([x, y, z]): P3 => [x, y, z + G]), slope: 0, azimuth: null, area: 0 })),
  base: G, gutter: null, ridge: null, rmse: null, p90: null, coverage: 1, open: 0, material: null, source: '',
});
const footOf = (ring: Pt[]): Footprint => ({ id: 'r', ring, holes: [], height: 9, groundZ: G });

/** Heights as measured: `z` metres above the ground. */
const field = (z: (x: number, y: number) => number): Heights => ({
  z: Float32Array.from({ length: N * N }, (_, i) => G + z(-HALF + ((i % N) + 0.5) * 0.5, HALF - (Math.floor(i / N) + 0.5) * 0.5)), n: N, half: HALF,
});

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const within = (x: number, y: number, r: Pt[]) => x > r[0][0] && x < r[2][0] && y > r[0][1] && y < r[2][1];
const check = (roof: Roof, ring: Pt[], z?: (x: number, y: number) => number): DistrictReport =>
  checkRoofs({ roofs: [roof], footprints: [footOf(ring)], heights: z ? field(z) : null, mesh: roofMesh });
const found = (d: DistrictReport): FaultType[] => FAULT_TYPES.filter((t) => d.counts[t]);

const RECT = box(-8, -5, 8, 5);
const gableZ = (x: number, y: number) => (within(x, y, RECT) ? 11 - 0.8 * Math.abs(y) : 0);
const gable = () => roofOf([[-8, -5, 7], [8, -5, 7], [8, 0, 11], [-8, 0, 11]], [[-8, 0, 11], [8, 0, 11], [8, 5, 7], [-8, 5, 7]]);

describe('roofs without a fault', () => {
  it('gable', () => {
    const d = check(gable(), RECT, gableZ);
    expect(found(d)).toEqual([]);
    expect(d.clean.median).toBeLessThan(0.02);
    expect(d.spotless).toBe(1);
  });

  it('hip', () => {
    const d = check(roofOf(
      [[-8, -5, 7], [8, -5, 7], [3, 0, 11], [-3, 0, 11]], [[8, 5, 7], [-8, 5, 7], [-3, 0, 11], [3, 0, 11]],
      [[8, -5, 7], [8, 5, 7], [3, 0, 11]], [[-8, 5, 7], [-8, -5, 7], [-3, 0, 11]],
    ), RECT, (x, y) => (within(x, y, RECT) ? 7 + 0.8 * Math.min(5 - Math.abs(y), 8 - Math.abs(x)) : 0));
    expect(found(d)).toEqual([]);
  });

  it('mansard with a lower slope 0.9 m wide in plan, turned all round', () => {
    const [i, k] = [0.9, 2.7];
    const [a, b] = [box(-8, -5, 8, 5), box(-8 + i, -5 + i, 8 - i, 5 - i)];
    const at = (p: Pt, z: number): P3 => [p[0], p[1], z];
    const rings = a.map((p, n): P3[] => { const m = (n + 1) % 4; return [at(p, 7), at(a[m], 7), at(b[m], 7 + k), at(b[n], 7 + k)]; });
    const d = check(roofOf(...rings, b.map((p) => at(p, 7 + k))), RECT, (x, y) => (within(x, y, RECT) ? 7 + Math.min(k, 3 * Math.min(5 - Math.abs(y), 8 - Math.abs(x))) : 0));
    expect(found(d)).toEqual([]);
  });

  it('L-shape with its valley and hip', () => {
    // Two wings 8 m wide; ridges at y = 4 and x = 4 meet at (4, 4).
    const ring: Pt[] = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
    const [e, t] = [7, 10];
    const d = check(roofOf(
      [[0, 0, e], [20, 0, e], [20, 4, t], [4, 4, t]], [[4, 4, t], [20, 4, t], [20, 8, e], [8, 8, e]],
      [[0, 20, e], [0, 0, e], [4, 4, t], [4, 20, t]], [[4, 20, t], [4, 4, t], [8, 8, e], [8, 20, e]],
    ), ring);
    expect(found(d)).toEqual([]);
  });

  it('two levels, a storey apart, and a chimney in the heights', () => {
    const roof = roofOf([[-8, -5, 7], [0, -5, 7], [0, 5, 7], [-8, 5, 7]], [[0, -5, 10], [8, -5, 10], [8, 5, 10], [0, 5, 10]]);
    const d = check(roof, RECT, (x, y) => (within(x, y, RECT) ? (x > 0 ? 10 : 7) + (within(x, y, box(3, 0, 4, 3)) ? 2 : 0) : 0));
    expect(found(d)).toEqual([]);
    expect(d.raw.within).toBeLessThan(1);
    expect(d.clean.within).toBe(1);
  });
});

describe('each fault is caught', () => {
  const catches = (type: FaultType, d: DistrictReport) => expect(found(d)).toContain(type);
  const four = (z: number, r: Pt[]): P3[] => r.map(([x, y]) => [x, y, z]);

  it('narrow face', () => catches('narrow face', check(roofOf(four(7, box(-8, -5, 8, 3.8)), four(8, box(-8, 3.8, 8, 5))), RECT)));

  it('no narrow face where the building itself is that narrow', () => {
    const slim = box(-8, 0, 8, 1.2);
    expect(found(check(roofOf(four(7, slim)), slim))).toEqual([]);
  });

  it('thin strip', () => {
    // The low face runs 0.8 m wide along the high one.
    const low: P3[] = [[-8, -5, 7], [8, -5, 7], [8, 5, 7], [7.2, 5, 7], [7.2, 0, 7], [-8, 0, 7]];
    catches('thin strip', check(roofOf(low, four(10, box(-8, 0, 7.2, 5))), RECT));
  });

  it('sharp angle, but not the one of the parcel', () => {
    catches('sharp angle', check(roofOf([[-8, -5, 7], [8, -5, 7], [8, -2.5, 7]], [[-8, -5, 9], [8, -2.5, 9], [8, 5, 9], [-8, 5, 9]]), RECT));
    const wedge: Pt[] = [[-8, 0], [8, 0], [8, 4]];
    expect(found(check(roofOf(wedge.map(([x, y]): P3 => [x, y, 7])), wedge))).not.toContain('sharp angle');
  });

  it('small step and short edge', () => {
    catches('small step', check(roofOf(four(7, box(-8, -5, 0, 5)), four(7.3, box(0, -5, 8, 5))), RECT));
    // A notch of 0.4 m in the step.
    const d = check(roofOf([[-8, -5, 7], [0, -5, 7], [0, 0, 7], [0.4, 0, 7], [0.4, 5, 7], [-8, 5, 7]], [[0, -5, 10], [8, -5, 10], [8, 5, 10], [0.4, 5, 10], [0.4, 0, 10], [0, 0, 10]]), RECT);
    expect(found(d)).toEqual(['short edge']);
    expect(d.counts['short edge']).toBe(1);
  });

  it('crossed step', () => catches('crossed step', check(roofOf([[-8, -5, 7], [0, -5, 7], [0, 5, 9], [-8, 5, 9]], [[0, -5, 9], [8, -5, 9], [8, 5, 7], [0, 5, 7]]), RECT)));

  it('ridges that miss each other', () => {
    const half = (x0: number, x1: number, y: number): P3[][] => [[[x0, -5, 7], [x1, -5, 7], [x1, y, 11], [x0, y, 11]], [[x0, y, 11], [x1, y, 11], [x1, 5, 7], [x0, 5, 7]]];
    catches('ridge missed', check(roofOf(...half(-8, 0, 0), ...half(0, 8, 0.3)), RECT));
  });

  it('faces in the same plane', () => catches('coplanar', check(roofOf(four(7, box(-8, -5, 0, 5)), four(7, box(0, -5, 8, 5))), RECT)));

  it('face out of its plane', () => catches('not flat', check(roofOf([[-8, -5, 7], [8, -5, 7], [8, 5, 7.4], [-8, 5, 7]]), RECT)));

  it('gap and overlap', () => {
    catches('gap', check(roofOf(four(7, box(-8, -5, 7, 5))), RECT));
    catches('overlap', check(roofOf(four(7, box(-8, -5, 1, 5)), four(9, box(0, -5, 8, 5))), RECT));
  });

  it('peak, bulge and missing volume', () => {
    const tent = roofOf([[-8, -5, 7], [8, -5, 7], [0, 0, 12]], [[8, -5, 7], [8, 5, 7], [0, 0, 12]], [[8, 5, 7], [-8, 5, 7], [0, 0, 12]], [[-8, 5, 7], [-8, -5, 7], [0, 0, 12]]);
    const d = check(tent, RECT, (x, y) => (within(x, y, RECT) ? 7 : 0));
    catches('peak', d);
    catches('bulge', d);
    catches('missed volume', check(roofOf(four(7, RECT)), RECT, (x, y) => (within(x, y, RECT) ? (x > 0 ? 10 : 7) : 0)));
  });

  it('pit', () => {
    const funnel = roofOf([[-8, -5, 9], [8, -5, 9], [0, 0, 5]], [[8, -5, 9], [8, 5, 9], [0, 0, 5]], [[8, 5, 9], [-8, 5, 9], [0, 0, 5]], [[-8, 5, 9], [-8, -5, 9], [0, 0, 5]]);
    catches('pit', check(funnel, RECT, (x, y) => (within(x, y, RECT) ? 9 : 0)));
  });

  it('hole in the mesh', () => {
    const holed = checkRoofs({ roofs: [gable()], footprints: [footOf(RECT)], heights: null, mesh: (...a) => { const m = roofMesh(...a); return { ...m, roof: m.roof.slice(9) }; } });
    catches('crack', holed);
  });
});

describe('houses in a row', () => {
  const house = (x0: number, x1: number, y: number, up: number): Roof => roofOf([[x0, -5, 7 + up], [x1, -5, 7 + up], [x1, y, 11 + up], [x0, y, 11 + up]], [[x0, y, 11 + up], [x1, y, 11 + up], [x1, 5, 7 + up], [x0, 5, 7 + up]]);
  const row = (y: number, up: number, z: (x: number, y: number) => number) => checkRoofs({
    roofs: [house(-8, 0, 0, 0), house(0, 8, y, up)], footprints: [footOf(box(-8, -5, 0, 5)), footOf(box(0, -5, 8, 5))], heights: field(z),
  });

  it('level with each other', () => expect(found(row(0, 0, gableZ))).toEqual([]));
  it('0.3 m apart where the heights show one line', () => expect(row(0, 0.3, gableZ).counts['row step']).toBe(1));
  it('0.3 m apart in reality too', () => {
    const d = row(0, 0.3, (x, y) => gableZ(x, y) + (x > 0 && within(x, y, RECT) ? 0.3 : 0));
    expect(d.counts['row step']).toBe(0);
    expect(d.trueRowSteps).toBe(1);
  });
  it('ridges 0.3 m aside', () => expect(row(0.3, 0, gableZ).counts['row ridge']).toBe(1));
});
