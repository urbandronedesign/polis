/** The map of sun hours on the ground, as the simulation (src/simulation) gives it to the plan and the 3D view. */

import type { Pt } from './frame';

export interface SunGrid {
  /** West and north edges, cell size (m). Row 0 is the north. */
  x0: number;
  y1: number;
  cell: number;
  cols: number;
  rows: number;
  /** Hours; NaN under a building. */
  hours: Float32Array;
  /** Hours on open ground that day. */
  max: number;
}

/** Hours at a point, null outside the map or under a building. */
export function hoursAt(g: SunGrid, [x, y]: Pt): number | null {
  const c = Math.floor((x - g.x0) / g.cell);
  const r = Math.floor((g.y1 - y) / g.cell);
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return null;
  const h = g.hours[r * g.cols + c];
  return Number.isNaN(h) ? null : h;
}

/** Class starts (h). Fixed, so two dates or two designs compare by colour; finer where dense streets differ. */
export const BREAKS = [0, 1, 2, 3, 4, 6];
export const classOf = (h: number): number => BREAKS.filter((b) => h >= b - 1e-6).length - 1;
