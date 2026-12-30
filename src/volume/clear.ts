/** How a volume stands over the ground beneath it: what the wind and the water find when the project has several levels. Pure. */

import { carriedBy, lowOf, restsOn, standsAt, summitOf, topOf, type Block } from './blocks';
import { groundOf, lowestOf } from './shaped';
import { signedArea, type Pt } from './frame';
import { groundAt, type Ground } from './site3d';

/** Closer to the ground than this, nothing passes under. */
export const CLOSED = 0.5;
export interface Over { rings: Pt[][]; /** Metres above its ground; 0 when nothing passes under. */ base: number; top: number }
/** One layer of an imported model. `model`: which one; `standing`: this layer touches the ground. */
type Layer = { rings: Pt[][]; base: number; top: number; model?: string; standing?: boolean };
interface Built {
  blocks: Block[];
  baseZ: number;
  models: Layer[];
  finished?: Ground | null;
  site: { ground: Ground | null } | null;
}

/**
 * Heights above the ground each one stands on. With a single level that is ±0,00 for all, as it always was. With several, a volume
 * counts from its own platform, and one held in the air from the ground under its middle; what either carries counts from the same foot.
 * An imported model comes in layers: all count from the ground under its largest layer that touches it.
 */
export function overGround(n: Built): { blocks: Over[]; models: Over[] } {
  const several = n.blocks.some((b) => b.ground);
  const feet = several ? standsAt(n.blocks) : null;
  const ground = n.finished ?? n.site?.ground ?? null;
  const under = (r: Pt[]): number => (ground ? groundAt(ground, [0, 1].map((a) => r.reduce((s, p) => s + p[a], 0) / r.length) as Pt) - n.baseZ : lowOf(n.blocks));
  if (feet) for (const b of n.blocks) {
    if (feet.has(b.id) || restsOn(n.blocks, b).length) continue;
    for (const i of [b.id, ...carriedBy(n.blocks, b.id)]) if (!feet.has(i)) feet.set(i, under(b.outline));
  }
  const footOf = (b: Block): number => feet?.get(b.id) ?? 0;
  /** On two platforms at once: down to the lowest roof that carries it, or the wind would find a passage that is not there. */
  const lowered = (b: Block): number => (feet ? Math.min(b.from, ...restsOn(n.blocks, b).map((o) => topOf(o) - footOf(o) + footOf(b))) : b.from);
  const modelFoot = (m: Layer): number => {
    const all = m.model === undefined ? [m] : n.models.filter((o) => o.model === m.model);
    const down = all.filter((o) => o.standing);
    const least = Math.min(...all.map((o) => o.base));
    const size = (o: Layer) => Math.abs(signedArea(o.rings[0]));
    return under((down.length ? down : all.filter((o) => o.base < least + CLOSED)).reduce((a, o) => (size(o) > size(a) ? o : a)).rings[0]);
  };
  const over = (rings: Pt[][], from: number, top: number, foot: number): Over => ({ rings, base: from - foot < CLOSED ? 0 : from - foot, top: top - foot });
  return {
    blocks: n.blocks.map((b) => over(groundOf(b), Math.min(lowered(b), lowestOf(b)), b.shape ? summitOf(b) : topOf(b), footOf(b))),
    models: n.models.map((m) => {
      if (!several) return over(m.rings, m.base - n.baseZ, m.top - n.baseZ, 0);
      const o = over(m.rings, m.base - n.baseZ, m.top - n.baseZ, modelFoot(m));
      return m.standing ? { ...o, base: 0 } : o;
    }),
  };
}
