/** The shape a volume opens with in « Forme »: its own, its floors, or its floors under a sloped roof, ridge and slopes as real edges. */

import { bare, type Block } from '../blocks';
import { lieOf, overEaves } from '../pitch';
import { shapeOf } from '../shaped';
import { partFace, solidOf, type Solid } from './solid';

/** Null when the ridge passes too near a corner to be cut there. */
export function formOf(b: Block): Solid | null {
  const free = shapeOf(b);
  if (free) return free;
  let s = solidOf(bare(b));
  if (!b.roof) return s;
  const l = lieOf(b.outline, b.roof);
  const corners = s.v.length;
  const top = s.v.reduce((z, p) => Math.max(z, p[2]), -Infinity);
  if (b.roof.slopes === 2) {
    // The roof is the last face but one (solidOf).
    const cut = partFace(s, s.f.length - 2, [l.mid * l.d[0], l.mid * l.d[1], top], [l.d[0], l.d[1], 0]);
    if (typeof cut === 'string') return null;
    s = cut.solid;
  }
  const { slopes } = b.roof;
  return { ...s, v: s.v.map((p, i) => (i >= corners || p[2] === top ? [p[0], p[1], p[2] + overEaves(l, slopes, [p[0], p[1]])] : p)) };
}
