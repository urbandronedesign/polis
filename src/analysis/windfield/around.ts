/** What the wind goes round, from the model of the workshop. Kept apart from site.ts so that the worker loads no drawing code. Pure. */

import type { SiteNow } from '../../simulation/simulation';
import { ringsOf, topOf } from '../../volume/blocks';
import { pathsArea } from '../../volume/shape';
import type { Prism } from './grid';
import { REACH, type Terrain } from './site';

export interface Around { prisms: Prism[]; project: Prism[] | null; terrain: Terrain; /** Buildings whose height nobody knows. */ unknown: number }

/** What stands today, and with the project. Null until the neighbours are known. */
export function around(n: SiteNow): Around | null {
  if (!n.site) return null;
  const own: Prism[] = [];
  const others: Prism[] = [];
  let unknown = 0;
  let area = 0;
  let volume = 0;
  for (const b of n.site.neighbours) {
    const [x, y] = [0, 1].map((a) => b.ring.reduce((s, p) => s + p[a], 0) / b.ring.length);
    if (Math.hypot(x, y) > REACH + 20) continue;
    if (b.height === null || !(b.height > 0)) { unknown++; continue; }
    const p: Prism = { rings: [b.ring, ...b.holes], base: 0, top: b.height };
    (b.onParcel ? own : others).push(p);
    const a = Math.abs(pathsArea(p.rings));
    area += a;
    volume += a * b.height;
  }
  // The Eurocode's own words for category IV: 15 % built, and higher than 15 m on average.
  const terrain: Terrain = area > 0.15 * Math.PI * REACH ** 2 && volume / area > 15 ? 'IV' : 'III';
  const lifted = (base: number) => (base < 0.5 ? 0 : base);
  const project = [
    ...n.blocks.map((b): Prism => ({ rings: ringsOf(b), base: lifted(b.from), top: topOf(b) })),
    ...n.models.map((m): Prism => ({ rings: m.rings, base: lifted(m.base - n.baseZ), top: m.top - n.baseZ })),
  ];
  return { prisms: [...others, ...own], project: project.length ? [...others, ...(n.showExisting ? own : []), ...project] : null, terrain, unknown };
}
