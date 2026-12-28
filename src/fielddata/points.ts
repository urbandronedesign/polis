/** A hand-drawn plan laid on the ground by 2 to 4 points known on both. Nothing is bent: the error tells how good the drawing is. */

import { makeFrame } from '../volume/frame';
import type { LonLat } from './geo';
import { move, similar, type P2 } from './sheet/plane';

export interface Pair { pic: P2; at: LonLat }
export interface Laid { corners: LonLat[]; /** Metres; null with two points, which always fit. */ error: number | null; scale: number; /** The pair that fits worst, when one stands out. */ worst: number | null }

/** `w` and `h`: size of the picture in pixels. Null when the points are too close to say anything. */
export function layPicture(pairs: Pair[], w: number, h: number): Laid | null {
  if (pairs.length < 2) return null;
  const f = makeFrame(pairs[0].at[0], pairs[0].at[1]);
  const from = pairs.map(({ pic }): P2 => [pic[0], -pic[1]]);
  const to = pairs.map(({ at }): P2 => f.toLocal(at));
  const apart = (p: P2[]) => Math.max(...p.flatMap((a, i) => p.slice(i + 1).map((b) => Math.hypot(a[0] - b[0], a[1] - b[1]))));
  if (apart(from) < Math.max(w, h) * 0.08 || apart(to) < 5) return null;
  const s = similar(from, to);
  if (!s) return null;
  const off = from.map((p, i) => { const q = move(s, p); return Math.hypot(q[0] - to[i][0], q[1] - to[i][1]); });
  const n = pairs.length;
  // Four numbers were adjusted on 2n: with three points the misfit itself is too kind.
  const error = n < 3 ? null : 2 * Math.sqrt(off.reduce((a, d) => a + d * d, 0) / (2 * n - 4));
  const top = Math.max(...off);
  return {
    corners: ([[0, 0], [w, 0], [w, h], [0, h]] as P2[]).map(([x, y]) => f.toLonLat(move(s, [x, -y]))), error, scale: Math.hypot(s.a, s.b),
    worst: n > 3 && top > 3 && top > 1.7 * (off.reduce((a, d) => a + d, 0) - top) / (n - 1) ? off.indexOf(top) : null,
  };
}
