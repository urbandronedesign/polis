import { describe, expect, it } from 'vitest';
import type { Pt } from '../volume/frame';
import { cellsAround, groundAt, type Ground, type Patch } from '../volume/site3d';
import { grade, groundWith, plotOf, RULES } from '../volume/terrain/grade';
import { clipLines, contours } from './geometry';

const make = (z: (x: number, y: number) => number): Ground => ({ n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)) });
const land: Pt[] = [[-21.3, -14.2], [19.7, -17.9], [24.1, 15.3], [-3.2, 12.4], [-18.8, 21.6]];
const length = (l: { pts: Pt[]; closed: boolean }[]) => l.reduce((s, c) => s + c.pts.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - c.pts[i - 1][0], p[1] - c.pts[i - 1][1]) : t), 0), 0);
/** The same ground, read at half a metre on the parcel. */
function fine(g: Ground): Ground {
  const { x0, y1, step, nx, ny } = cellsAround(g, [land]);
  const p: Patch = { x0, y1, step, nx, ny, on: null, z: Float32Array.from({ length: (nx + 1) * (ny + 1) }, (_, i) => groundAt(g, [x0 + (i % (nx + 1)) * step, y1 - Math.floor(i / (nx + 1)) * step])) };
  return { ...g, patches: [p] };
}

describe('contour lines of a ground in pieces', () => {
  it('cross the seam of the fine parcel in one line', () => {
    const g = make((x, y) => 100.01 + 0.1 * x + 0.03 * y);
    const [a, b] = [contours(g, 1), contours(fine(g), 1)];
    expect(b.length).toBe(a.length);
    expect(b.every((l) => !l.closed)).toBe(true);
    expect(length(b)).toBeCloseTo(length(a), 1);
  });
  it('are those of the finished ground on the parcel, and the natural ones elsewhere', () => {
    const g = fine(make((x) => 100.01 + 0.1 * x));
    const fin = grade(plotOf(g, [land])!, [[[-6, -5], [6, -5], [6, 5], [-6, 5]]], 102.2, RULES)!;
    const lines = contours(groundWith(fin), 0.5);
    // Nothing on the flat ground of the building.
    for (const l of lines) for (const p of l.pts) if (Math.abs(p[0]) < 7.5 && Math.abs(p[1]) < 6.5) throw new Error(`${l.z} ${p}`);
    for (const l of lines) for (const p of l.pts) expect(Math.abs(groundAt(groundWith(fin), p) - l.z)).toBeLessThan(0.35);
    expect(length(clipLines(lines, [land], 'outside'))).toBeCloseTo(length(clipLines(contours(g, 0.5), [land], 'outside')), 1);
  });
  it('are cut by rings, courtyards left out, without losing any length', () => {
    const court: Pt[] = [[-2, -2], [-2, 2], [2, 2], [2, -2]];
    const ring: Pt[] = Array.from({ length: 40 }, (_, i) => [15 * Math.cos((i * Math.PI) / 20), 15 * Math.sin((i * Math.PI) / 20)]);
    const all = [{ z: 1, closed: true, pts: ring }, { z: 1, closed: false, pts: [[-50, 0.3], [50, 0.3]] as Pt[] }];
    const [i, o] = [clipLines(all, [land, court], 'inside'), clipLines(all, [land, court], 'outside')];
    expect(length(i) + length(o)).toBeCloseTo(length(all) + Math.hypot(ring[0][0] - ring[39][0], ring[0][1] - ring[39][1]), 6);
    expect(length(o.filter((l) => l.pts.every((p) => Math.abs(p[1] - 0.3) < 1e-9 && Math.abs(p[0]) < 3)))).toBeCloseTo(4, 6);
  });
  it('are quick enough to follow a hand', () => {
    const g = fine(make((x, y) => 100 + 0.2 * x + 2 * Math.sin(y / 9)));
    const plot = plotOf(g, [land])!;
    contours(g, 1);
    // The quickest of five: what else the machine does at that moment is not counted.
    let each = Infinity;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      contours(groundWith(grade(plot, [[[-6 + i, -5], [6 + i, -5], [6 + i, 5], [-6 + i, 5]]], 102, RULES)!), 1);
      each = Math.min(each, performance.now() - t);
    }
    console.log(`contours ${each.toFixed(1)} ms`);
    expect(each).toBeLessThan(60);
  });
});
