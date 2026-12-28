/** The calculated wind in the form the particles take (src/particles/field.ts). Pure. */

import type { VectorField } from '../../particles/field';
import { groundAt, type Ground } from '../../volume/site3d';
import { SHOWN, type Wind } from './site';

/** True since the AIJ comparison was run on this code; drop « Essai » only if someone else judges the errors small enough. */
export const TRIAL = 'Essai : comparé à des maquettes en soufflerie, utile pour les grandes zones, souvent faux en un point.';
export const LIMIT = `${TRIAL} Calcul approché de Polis, pour comparer et comprendre. Ce n’est pas une étude de vent.`;

/** `speed`: m/s at 10 m in open ground. `flatZ`: altitude of the ground where it is not known. */
export function streetWind(w: Wind, speed: number, ground: Ground | null, flatZ: number, source: string): VectorField {
  const { m, pace, heights, arrows } = w;
  const top = heights[heights.length - 1];
  let [low, high] = [flatZ, flatZ];
  if (ground) {
    [low, high] = [Infinity, -Infinity];
    for (let y = -SHOWN; y <= SHOWN; y += 10) for (let x = -SHOWN; x <= SHOWN; x += 10) { const z = groundAt(ground, [x, y]); low = Math.min(low, z); high = Math.max(high, z); }
  }
  return {
    kind: 'calcul approché', source, limit: LIMIT, unit: 'm/s',
    bounds: { min: [-SHOWN, -SHOWN, low], max: [SHOWN, SHOWN, high + top] },
    resolution: [pace, pace, pace],
    sample(x, y, z, out) {
      if (x * x + y * y > SHOWN * SHOWN) return false;
      const h = z - (ground ? groundAt(ground, [x, y]) : flatZ);
      if (!(h >= 0) || h > top) return false;
      let k = 0;
      while (k < heights.length - 2 && heights[k + 1] <= h) k++;
      const t = Math.min(1, Math.max(0, (h - heights[k]) / (heights[k + 1] - heights[k])));
      const [fx, fy] = [(x + SHOWN) / pace, (y + SHOWN) / pace];
      const [i, j] = [Math.min(m - 2, Math.floor(fx)), Math.min(m - 2, Math.floor(fy))];
      const [a, b] = [fx - i, fy - j];
      let [e, n, u, s] = [0, 0, 0, 0];
      for (let q = 0; q < 8; q++) {
        const g = (q & 1 ? a : 1 - a) * (q & 2 ? b : 1 - b) * (q & 4 ? t : 1 - t);
        const p = 3 * (i + (q & 1) + m * (j + ((q >> 1) & 1) + m * (k + (q >> 2))));
        if (g <= 0 || Number.isNaN(arrows[p])) continue;
        e += g * arrows[p]; n += g * arrows[p + 1]; u += g * arrows[p + 2]; s += g;
      }
      // Beside a wall some corners have no value: the others speak while they weigh at least half.
      if (s < 0.5) return false;
      out[0] = (speed * e) / s; out[1] = (speed * n) / s; out[2] = (speed * u) / s;
      return true;
    },
  };
}
