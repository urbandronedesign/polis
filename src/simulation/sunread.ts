/** What a finished map of one day's sun hours says of the ground: the same words for the map on screen and for « Calculer pour toutes ». Pure. */

import type { SunReading } from '../volume/handle';
import type { Pt } from '../volume/frame';
import { inside } from '../volume/shape';
import { BREAKS, classOf } from '../volume/sunhours';
import { valueIn, type View } from './classes';
import type { SentLayer } from './worker';

/** `l`: the ground's cells, `pos` where they are; `old`: buildings of the parcel stand today. */
export function groundSun(l: SentLayer, pos: Float32Array, parcel: Pt[], old: boolean): Pick<SunReading, 'parcel' | 'around'> {
  const shares = BREAKS.map(() => 0);
  const sums = { mine: [0, 0], with: [0, 0], without: [0, 0] };
  const add = (k: keyof typeof sums, v: number) => { if (!Number.isNaN(v)) { sums[k][0] += v; sums[k][1]++; } };
  const before: View = old ? 'actuel' : 'sans';
  for (let i = 0; i < l.values.length; i++) {
    const v = valueIn(l, 'avec', i);
    if (inside([pos[3 * i], pos[3 * i + 1]], parcel)) {
      add('mine', v);
      if (!Number.isNaN(v)) shares[classOf(v)]++;
    } else {
      add('with', v);
      add('without', valueIn(l, before, i));
    }
  }
  const mean = ([sum, n]: number[]) => sum / n;
  const n = sums.mine[1];
  return {
    parcel: n ? { shares: shares.map((x) => x / n), mean: mean(sums.mine) } : null,
    around: sums.with[1] || sums.without[1] ? { with: mean(sums.with), without: mean(sums.without) } : null,
  };
}
