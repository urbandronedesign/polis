import { expect, it } from 'vitest';
import { createPalms } from './palm';

it('leaves out a contact that has rested once a finger comes, until it lifts', () => {
  const p = createPalms();
  p.start([{ id: 1, x: 0, y: 0 }], 0);
  p.move([{ id: 1, x: 5, y: 0 }], 1000); // it breathes
  expect(p.start([{ id: 2, x: 300, y: 0 }], 2500).out).toEqual([1]);
  expect([p.muted(1), p.muted(2)]).toEqual([true, false]);
  p.end([1]);
  expect(p.any()).toBe(false);
});
it('keeps two fingers that come together, and one that has just moved', () => {
  const p = createPalms();
  p.start([{ id: 1, x: 0, y: 0 }], 0);
  expect(p.start([{ id: 2, x: 90, y: 0 }], 400).out).toEqual([]);
  p.move([{ id: 1, x: 40, y: 0 }, { id: 2, x: 50, y: 0 }], 3000);
  expect(p.start([{ id: 3, x: 90, y: 90 }], 3500).out).toEqual([]);
});
it('counts a waiting finger again when it really travels', () => {
  const p = createPalms();
  p.start([{ id: 1, x: 0, y: 0 }], 0);
  p.start([{ id: 2, x: 90, y: 0 }], 3000);
  expect(p.move([{ id: 1, x: 20, y: 0 }], 3100).back).toEqual([]);
  expect(p.move([{ id: 1, x: 40, y: 0 }], 3200).back).toEqual([1]);
  expect(p.muted(1)).toBe(false);
});
