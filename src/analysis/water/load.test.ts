import { expect, it } from 'vitest';
import { packHeights, unpackHeights } from './load';

it('keeps altitudes to the centimetre, cliffs and ground under the sea included', () => {
  const z = [41.234, 41.24, 39.9, 1250.5, -3.21, -3.2, 0, 4808.72];
  unpackHeights(packHeights(z), z.length).forEach((v, i) => expect(v).toBeCloseTo(z[i], 1.9));
  const flat = Float32Array.from({ length: 401 * 401 }, (_, i) => 40 + Math.sin(i / 50));
  expect(packHeights(flat).length).toBeLessThan(220_000);
  expect(() => unpackHeights(packHeights(z), 3)).toThrow();
});
