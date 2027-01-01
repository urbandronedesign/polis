/** Where a floating label goes on the 3D view. Pure. */

export interface Box { x: number; y: number; w: number; h: number }
/** The place nearest to the one wished for, inside the view and clear of what is there; the one wished for when there is none. */
export function freeSpot(x0: number, y0: number, w: number, h: number, W: number, H: number, put: Box[], gap = 6): { x: number; y: number } {
  const inX = (x: number) => Math.max(8, Math.min(W - w - 8, x));
  const inY = (y: number) => Math.max(8, Math.min(H - h - 8, y));
  const wish = { x: inX(x0), y: inY(y0) };
  let best: { x: number; y: number } | null = null;
  let off = Infinity;
  for (const x of [wish.x, ...put.flatMap((q) => [q.x - w - gap, q.x + q.w + gap])]) for (const y of [wish.y, ...put.flatMap((q) => [q.y - h - gap, q.y + q.h + gap])]) {
    const d = Math.hypot(x - wish.x, y - wish.y);
    if (d >= off || x !== inX(x) || y !== inY(y) || put.some((q) => x < q.x + q.w + gap - 1 && q.x < x + w + gap - 1 && y < q.y + q.h + gap - 1 && q.y < y + h + gap - 1)) continue;
    [best, off] = [{ x, y }, d];
  }
  return best ?? wish;
}
