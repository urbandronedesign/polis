import { describe, expect, it } from 'vitest';
import { makeFrame } from '../volume/frame';
import { monthsText, roadClass, roadPaths, sideOf, type RoadCounts } from './roads';

const frame = makeFrame(2.37, 48.86);
const pack = (pts: [number, number][]) => {
  let [x, y] = [0, 0];
  return pts.flatMap((p) => { const [a, b] = frame.toLonLat(p).map((v) => Math.round(v * 1e5)); const d = [a - x, b - y]; [x, y] = [a, b]; return d; });
};
const means = Array.from({ length: 72 }, (_, i) => (i === 8 ? 500 : i === 9 ? 0 : i === 10 ? null : 50));
const data: RoadCounts = { source: '', licence: 'ODbL', made: '', months: ['2026-11'], from: '', to: '', arcs: [
  ['Rue comptée', 'Nord', pack([[0, -400], [0, 400]]), means], ['Rue muette', 'Est', pack([[-50, 20], [50, 20]]), null], ['Rue loin', 'Est', pack([[900, 0], [990, 0]]), means],
] };

describe('vehicles counted in the streets', () => {
  it('moves only what was counted, and names the rest', () => {
    const r = roadPaths(data, frame, 0, 8, null, 200, () => 35);
    expect([r.paths.length, r.counts, r.silent, r.counted]).toEqual([1, [500], ['Rue muette'], 1]);
    const p = r.paths[0].points;
    expect(p[p.length - 2]).toBeGreaterThan(p[1]);
    expect(Math.max(...p.filter((_, i) => i % 3 === 1))).toBeLessThanOrEqual(200);
  });
  it('keeps zero and « not counted » apart', () => {
    expect(roadPaths(data, frame, 0, 9, null, 200, () => 0)).toMatchObject({ paths: [], silent: ['Rue muette'], counted: 1 });
    expect(roadPaths(data, frame, 0, 10, null, 200, () => 0)).toMatchObject({ paths: [], silent: ['Rue comptée', 'Rue muette'], counted: 0 });
  });
  it('chooses a side', () => {
    expect([[0, 9], [9, 0], [0, -9], [-9, 0]].map((b) => sideOf([[0, 0], [b[0], b[1]]]))).toEqual([0, 1, 2, 3]);
    expect(roadPaths(data, frame, 0, 8, 2, 200, () => 0)).toMatchObject({ paths: [], counted: 1 });
  });
  it('says classes and months', () => {
    expect([0, 99, 100, 699, 700].map(roadClass)).toEqual([0, 0, 1, 2, 3]);
    expect(monthsText(['2026-11'])).toBe('novembre 2026');
    expect(monthsText(['2025-11', '2025-12', '2026-01'])).toBe('de novembre 2025 à janvier 2026');
    expect(monthsText(['2025-11', '2026-01'])).toBe('novembre 2025, janvier 2026');
  });
});
