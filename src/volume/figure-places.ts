/**
 * The figures of a section that may fall on one another on a short cut: each stays where it is when it is clear, else goes to
 * the nearest free place, with a thin leader when that is away from what it measures. Never dropped. Pure; paper units.
 */

export type Rect = [x0: number, y0: number, x1: number, y1: number];
/** A drawn line a figure must not sit on, and half its pen. */
export type Seg = [x0: number, y0: number, x1: number, y1: number, half: number];
export interface Figure { x: number; y: number; size: number; s: string; side: -1 | 0 | 1; anchor: [number, number] }

export function textRect(x: number, y: number, size: number, s: string, side: -1 | 0 | 1): Rect {
  const wide = s.length * 0.58 * size;
  const x0 = x - (side < 0 ? wide : side ? 0 : wide / 2);
  return [x0, y - 0.8 * size, x0 + wide, y + 0.2 * size];
}

const meet = (a: Rect, b: Rect, gap: number) => a[0] < b[2] + gap && b[0] < a[2] + gap && a[1] < b[3] + gap && b[1] < a[3] + gap;

/** Does the line pass through the box, made `pad` wider? */
export function crossed([x0, y0, x1, y1]: Rect, [ax, ay, bx, by]: Seg, pad: number): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, q] of [[ax - bx, ax - x0 + pad], [bx - ax, x1 + pad - ax], [ay - by, ay - y0 + pad], [by - ay, y1 + pad - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t0 <= t1;
}

/** Places to try, in units of `k`, the nearest first; sideways is a little cheaper than up or down. */
const AROUND: [number, number][] = [];
for (let i = -50; i <= 50; i++) for (let j = -40; j <= 40; j++) if (i || j) AROUND.push([i * 0.8, j * 0.8]);
AROUND.sort((a, b) => Math.hypot(a[0], a[1] * 1.2) - Math.hypot(b[0], b[1] * 1.2));

/** `soft`: what a figure that has to move would rather not cover. */
export function placeFigure(f: Figure, k: number, bounds: Rect, boxes: Rect[], lines: Seg[], soft: Rect[] = []): { x: number; y: number; leader: Seg | null } {
  const home = textRect(f.x, f.y, f.size, f.s, f.side);
  const free = (r: Rect) => !boxes.some((b) => meet(r, b, 0.2 * k)) && !lines.some((l) => crossed(r, l, l[4] + 0.2 * k));
  if (free(home)) return { x: f.x, y: f.y, leader: null };
  const [left, low] = [Math.min(bounds[0], home[0]), Math.max(bounds[3], home[3])];
  const right = Math.max(bounds[2], home[2]);
  /** The nearest free place that is on something `soft`: kept unless a bare one is hardly farther. */
  let over: { x: number; y: number; leader: Seg | null } | null = null;
  let far = Infinity;
  for (const [i, j] of AROUND) {
    const away = Math.hypot(i, j * 1.2);
    if (away > far) break;
    const r: Rect = [home[0] + i * k, home[1] + j * k, home[2] + i * k, home[3] + j * k];
    if (r[0] < left || r[2] > right || r[1] < bounds[1] || r[3] > low || !free(r)) continue;
    const [ax, ay] = f.anchor;
    const to: [number, number] = [Math.max(r[0], Math.min(r[2], ax)), Math.max(r[1], Math.min(r[3], ay))];
    const leader: Seg | null = Math.hypot(to[0] - ax, to[1] - ay) > 3 * k ? [ax, ay, to[0], to[1], 0.07 * k] : null;
    // No leader through another figure; what the anchor itself is under cannot be helped.
    if (leader && boxes.some((b) => !crossed(b, [ax, ay, ax, ay, 0], 0) && crossed(b, leader, 0))) continue;
    const at = { x: f.x + i * k, y: f.y + j * k, leader };
    if (!soft.some((b) => meet(r, b, 0))) return at;
    if (!over) [over, far] = [at, away + 6];
  }
  return over ?? { x: f.x, y: f.y, leader: null };
}
