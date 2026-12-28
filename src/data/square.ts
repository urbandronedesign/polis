/** Squares of ground shared by the houses of a street: what is asked for one is an answer for all (server/sources/squares.ts). */

export interface Box { w: number; s: number; e: number; n: number }
const LAT = 111_320;
/**
 * Another square than the box's own, if it holds the whole box: a neighbouring cell (two houses on either side of a
 * limit), and one or two sizes up (what a map asked for serves the 3D view).
 */
export type Near = readonly [i: number, j: number, up: number];
export const HERE: Near = [0, 0, 0];
/** A metre: more than the services' own rounding. */
const EDGE = 1e-5;
const CELLS = [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;
export const NEAR: readonly Near[] = [0, 1, 2].flatMap((up) => CELLS.map(([i, j]): Near => [i, j, up])).slice(1);
/** Half the box, rounded up (m). */
const STEPS = [60, 120, 260, 460, 650, 860, 1300, 2000, 3000, 5000, 8000];
/**
 * The square a box belongs to: a fixed cell of the ground that holds its centre, widened by half the box, rounded up.
 * Boxes of one size in one cell give the same square; the figures are rounded, so that the address is the same too.
 * Null: this neighbouring cell's square does not hold the whole box.
 */
export function squareOf(b: Box, cell: number, near: Near = HERE): Box | null {
  const [dy, dx] = [cell / LAT, cell / (LAT * 0.66)]; // 0.66: cosine near Paris and Nantes. A fixed step, or the cells would slide.
  const half = Math.max(((b.n - b.s) / 2) * LAT, ((b.e - b.w) / 2) * LAT * 0.7);
  const step = STEPS.findIndex((m) => m >= half);
  if (near[2] && (step < 0 || step + near[2] >= STEPS.length)) return null;
  const more = step < 0 ? Math.ceil(half / 5000) * 5000 : STEPS[step + near[2]];
  const [i, j] = [Math.floor((b.w + b.e) / 2 / dx) + near[0], Math.floor((b.s + b.n) / 2 / dy) + near[1]];
  const round = (v: number, up: boolean) => (up ? Math.ceil(v * 1e5) : Math.floor(v * 1e5)) / 1e5;
  const [my, mx] = [more / LAT, more / (LAT * 0.66)];
  const q = { w: round(i * dx - mx, false), s: round(j * dy - my, false), e: round((i + 1) * dx + mx, true), n: round((j + 1) * dy + my, true) };
  // The box's own cell always does, but for the few centimetres of the rounding.
  return near === HERE || (q.w < b.w - EDGE && q.s < b.s - EDGE && q.e > b.e + EDGE && q.n > b.n + EDGE) ? q : null;
}
