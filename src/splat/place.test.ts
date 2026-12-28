import { describe, expect, it } from 'vitest';
import { builtCells, extentOf, firstScale, guessUp, motion, oddSize, placed, scaleFor, settle, showsBuilding, toSite, type Place } from './place';
import type { Ground } from '../volume/site3d';

const P: Place = { up: 'z', foot: [0, 0, 0], at: [0, 0], z: 0, turn: 0, north: 0, east: 0, scale: 1 };
const near = (a: readonly number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 5));
/** A square of ground 40 m wide with a 20 × 10 × 8 m block, sky towards +z. */
function town(): Float32Array {
  const out: number[] = [];
  for (let x = -20; x <= 20; x += 0.4) for (let y = -20; y <= 20; y += 0.4) out.push(x, y, x > 0 && y > 0 && y < 10 ? 8 : 0);
  return new Float32Array(out);
}
const flat = (z: number): Ground => ({ z: new Float32Array(161 * 161).fill(z), n: 161, half: 200, source: 'test' });

describe('place of a scan', () => {
  it('turns every axis to the sky without mirroring', () => {
    for (const [up, sky] of [['z', [0, 0, 1]], ['-z', [0, 0, -1]], ['y', [0, 1, 0]], ['-y', [0, -1, 0]], ['x', [1, 0, 0]], ['-x', [-1, 0, 0]]] as const) {
      const m = motion({ ...P, up });
      near(toSite(m, [...sky]), [0, 0, 1]);
      const [a, b, c] = m.m;
      expect(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])).toBeCloseTo(1);
    }
  });
  it('turns counter-clockwise, scales and leans around the foot', () => {
    const foot: [number, number, number] = [5, 5, 1];
    near(toSite(motion({ ...P, at: [100, 50], z: 30, turn: 90, scale: 2, foot }), [6, 5, 1]), [100, 52, 30]);
    near(toSite(motion({ ...P, at: [100, 50], z: 30, turn: 33, scale: 9, north: 10, east: -4, foot }), foot), [100, 50, 30]);
    // Leaning to the north moves the top north.
    expect(toSite(motion({ ...P, north: 10 }), [0, 0, 10])[1]).toBeGreaterThan(1);
    expect(toSite(motion({ ...P, east: 10, turn: 90 }), [0, 0, 10])[0]).toBeGreaterThan(1);
  });
  it('guesses the sky from the ground', () => {
    const z = town();
    expect(guessUp(z)).toBe('z');
    // The same place written "y down".
    const y = new Float32Array(z.length);
    for (let i = 0; i < z.length; i += 3) y.set([z[i], -z[i + 2], z[i + 1]], i);
    expect(guessUp(y)).toBe('-y');
    near(extentOf(y, '-y').size, [...extentOf(z, 'z').size]);
  });
  it('finds the height that lays the scan on the ground, roofs included', () => {
    const pts = placed(town(), motion({ ...P, z: 3 }));
    const s = settle(pts, flat(42))!;
    expect(s.dz).toBeCloseTo(39);
    expect(s.spread).toBeLessThan(0.1);
  });
  it('knows which buildings the scan shows', () => {
    const cells = builtCells(placed(town(), motion(P)), null, 0);
    expect(showsBuilding(cells, [[1, 1], [19, 1], [19, 9], [1, 9]])).toBe(true);
    expect(showsBuilding(cells, [[-19, 1], [-1, 1], [-1, 9], [-19, 9]])).toBe(false);
  });
  it('warns about a file that is not in metres, and corrects it from one distance', () => {
    expect(oddSize([18, 25, 9])).toBeNull();
    expect(oddSize([0.6, 0.8, 0.3])).toMatch(/petit/);
    expect(oddSize([1800, 2500, 900])).toMatch(/grand/);
    expect(firstScale([1.5, 1.4, 2.9])).toBe(13);
    expect(firstScale([18, 25, 9])).toBe(1);
    expect(firstScale([0, 0, 0])).toBe(1);
    expect(scaleFor(1, [0, 0, 0], [0, 3, 4], 10)).toBeCloseTo(2);
    expect(scaleFor(1, [0, 0, 0], [0, 0, 0], 10)).toBeNull();
  });
});
