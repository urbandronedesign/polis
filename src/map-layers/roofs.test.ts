import { describe, expect, it } from 'vitest';
import type { Roof, RoofFace } from '../volume/lod2';
import { arrowOf, drawRoofs, slopeClass, type RoofItem } from './roofs';

const ring: RoofItem['ring'] = [[0, 0], [10, 0], [10, 10], [0, 10]];
const face = (slope: number, azimuth: number | null): RoofFace => ({ ring: ring.map(([x, y]) => [x, y, 12]), slope, azimuth, area: 100 });
const roof = (faces: RoofFace[], method: Roof['method'] = 'plans'): Roof =>
  ({ kind: 'deux-pans', method, note: '', faces, base: 0, gutter: 10, ridge: 12, rmse: 0.1, p90: 0.2, coverage: 1, open: 0, material: null, source: '' });

describe('roofs on the main map', () => {
  it('puts each limit in the class above', () => expect([0, 4.9, 5, 30, 70].map(slopeClass)).toEqual([0, 0, 1, 3, 4]));
  it('points the arrow down the slope', () => {
    const [shaft] = arrowOf(face(35, 90))!.lines;
    expect(shaft[1][0]).toBeGreaterThan(shaft[0][0]);
    expect(shaft[1][1]).toBeCloseTo(shaft[0][1]);
    expect(arrowOf(face(0, null))).toBeNull();
  });
  it('never shows an unread roof as a flat one', () => {
    const d = drawRoofs([{ ring, holes: [], roof: null }, { ring, holes: [], roof: roof([face(0, null)], 'bloc') }, { ring, holes: [], roof: roof([face(0, null)]) }]);
    expect(d.fills[0]).toMatchObject({ dashed: true });
    expect(d.fills[0].polys).toHaveLength(2);
    expect(d.rows[0].value).toBe('100 m²');
    expect(d.total).toBe('1 toit lu sur 3 bâtiments');
  });
});
