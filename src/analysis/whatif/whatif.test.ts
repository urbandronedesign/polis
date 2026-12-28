import { describe, expect, it } from 'vitest';
import type { Scale } from '../../simulation/classes';
import { flipOf, LESS, MORE, NOTHING, SAME, sharesOf, type Answer } from './compare';

const scale: Scale = { title: '', unit: 'h', digits: 1, from: [0, 1, 2], colours: ['#000000', '#777777', '#ffffff'], labels: ['', '', ''] };
const twice = (a: number[], b: number[], blindB?: number[]) => ({ a: Float32Array.from(a), b: Float32Array.from(b), blindB: blindB && Uint8Array.from(blindB) });
const answer = (t: ReturnType<typeof twice>): Answer => ({ scale, least: 0.25, surfaces: [{ id: 'sol', states: { avec: null, actuel: t } }] });

describe('where the answer flips', () => {
  it('needs another class and a difference worth telling', () => {
    expect(flipOf(scale, 0.25, 0.5, 1.5)).toBe(MORE);
    expect(flipOf(scale, 0.25, 1.5, 0.5)).toBe(LESS);
    expect(flipOf(scale, 0.25, 0.95, 1.05)).toBe(SAME);
    expect(flipOf(scale, 0.25, 1.05, 1.95)).toBe(SAME);
    expect(flipOf(scale, 0.25, NaN, 1)).toBe(NOTHING);
  });
  it('is nowhere when the two runs are the same', () => {
    expect(sharesOf(answer(twice([0, 1.2, 3], [0, 1.2, 3])), 'actuel', 'change').classes).toEqual([0, 1, 0]);
  });
  it('counts what is not known, and leaves out what is built', () => {
    const got = sharesOf(answer(twice([0, 0, NaN, 0], [1.5, 0, 1, NaN], [0, 0, 0, 1])), 'actuel', 'change');
    expect(got.unknown).toBeCloseTo(1 / 3);
    expect(got.classes[MORE]).toBeCloseTo(1 / 3);
  });
});
