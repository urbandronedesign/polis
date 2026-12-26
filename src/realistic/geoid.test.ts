import { describe, it, expect } from 'vitest';
import { geoidHeight } from './geoid';

describe('NGF to ellipsoidal height', () => {
  // Reference values read from the full RAF20 grid.
  it.each([
    ['Paris', 2.379, 48.859, 43.784],
    ['Lyon', 4.8354, 45.7636, 49.433],
    ['Marseille', 5.37, 43.296, 48.954],
    ['Bayonne', -1.4694, 43.4845, 48.702],
    ['Brest', -4.486, 48.39, 50.648],
    ['Grenoble', 5.7245, 45.1885, 50.537],
  ])('%s within 0.5 m', (_, lon, lat, n) => {
    expect(Math.abs(geoidHeight(lon as number, lat as number)! - (n as number))).toBeLessThan(0.5);
  });
  it('gives nothing where the grid does not apply', () => {
    expect(geoidHeight(8.738, 41.919)).toBeNull(); // Ajaccio
    expect(geoidHeight(55.45, -20.88)).toBeNull(); // La Réunion
  });
});
