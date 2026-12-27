/** Where a model stands on the site. Pure. */

import { placing } from '../dxf/lambert';
import type { Frame, Pt } from '../volume/frame';
import { groundAt, type Ground } from '../volume/site3d';
import type { Box } from './bake';
import type { UpAxis } from './raw';

/** What the height is counted from: the ground under the model (its lowest point), the project's finished floor, or sea level (NGF). */
export type HeightFrom = 'sol' | 'projet' | 'ngf';

export interface Placement {
  /** Middle of the model's foot, metres east and north of the parcel's centre. */
  at: Pt;
  from: HeightFrom;
  /** Metres from there to the model's lowest point. */
  up: number;
  /** Degrees, counter-clockwise seen from above, as in Rhino. */
  turn: number;
  /** Metres for one unit of the file. */
  unit: number;
  scale: number;
  axis: UpAxis;
  /** White card instead of the file's colours. */
  card: boolean;
  /** The model's own ground sheet is left out (outline.ts, floorOf). */
  bare: boolean;
  visible: boolean;
}

export type Fit = 'lambert' | 'polis' | 'centre';

export const UNITS: [number, string][] = [[0.001, 'mm'], [0.01, 'cm'], [1, 'm'], [1000, 'km'], [0.0254, 'pouces'], [0.3048, 'pieds']];
export const unitName = (u: number): string => UNITS.find(([v]) => Math.abs(v - u) < 1e-9 * v)?.[1] ?? `${u.toLocaleString('fr-FR', { maximumSignificantDigits: 4 })} m`;

/** How far from the parcel a model drawn in Lambert-93 may be and still be this site's. */
const NEAR = 1000;
const MARGIN = 10;
const RAD = Math.PI / 180;

export const centreOf = (parcel: Pt[]): Pt => {
  const mid = (k: 0 | 1) => (Math.min(...parcel.map((p) => p[k])) + Math.max(...parcel.map((p) => p[k]))) / 2;
  return [mid(0), mid(1)];
};

/**
 * First place of a model. Drawn over our DXF export (dxf/site.ts: near (0, 0), Y to Lambert-93's north, Z = 0 at the
 * project's finished floor) or in Lambert-93 itself, it goes back exactly where it was drawn. Otherwise: middle of the
 * parcel, on the ground.
 */
export function firstPlace(box: Box, unit: number, frame: Frame, parcel: Pt[], groundZ: number | null): Pick<Placement, 'at' | 'from' | 'up' | 'turn'> & { fit: Fit } {
  const put = placing(frame);
  const middle: Pt = [((box.min[0] + box.max[0]) / 2) * unit, (-(box.min[2] + box.max[2]) / 2) * unit];
  const low = box.min[1] * unit;
  const turn = -put.convergence;
  const [c, s] = [Math.cos(turn * RAD), Math.sin(turn * RAD)];
  const zero = put.place([0, 0]);
  /** From the drawing's axes to the workshop's. */
  const back = ([x, y]: Pt): Pt => {
    const [dx, dy] = [x - zero[0], y - zero[1]];
    return [dx * c - dy * s, dx * s + dy * c];
  };
  const far = back([middle[0] - put.origin[0], middle[1] - put.origin[1]]);
  if (Math.hypot(...far) < NEAR) {
    // Moved to Lambert-93 but not in height: its foot is then nearer to 0 than to the ground.
    const ngf = groundZ !== null && Math.abs(low - groundZ) < Math.abs(low);
    return { fit: 'lambert', at: far, turn, from: ngf ? 'ngf' : 'projet', up: low };
  }
  const near = back(middle);
  const inside = ([0, 1] as const).every((k) => near[k] > Math.min(...parcel.map((p) => p[k])) - MARGIN && near[k] < Math.max(...parcel.map((p) => p[k])) + MARGIN);
  if (inside) return { fit: 'polis', at: near, turn, from: 'projet', up: low };
  return { fit: 'centre', at: centreOf(parcel), turn: 0, from: 'sol', up: 0 };
}

/** From the model's own metres (middle of its foot) to the workshop's. */
export function toSite(p: Pick<Placement, 'at' | 'turn'>): (q: Pt) => Pt {
  const [c, s] = [Math.cos(p.turn * RAD), Math.sin(p.turn * RAD)];
  return ([x, y]) => [p.at[0] + x * c - y * s, p.at[1] + x * s + y * c];
}

const along = (ground: Ground, ring: Pt[], pick: (a: number, b: number) => number, first: number): number => {
  let z = first;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const steps = Math.max(1, Math.min(200, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)));
    for (let k = 0; k < steps; k++) z = pick(z, groundAt(ground, [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]));
  });
  return z;
};
/** Lowest ground under an outline: on a slope the model is dug in uphill, and never floats. */
export const lowestGround = (ground: Ground, ring: Pt[]): number => along(ground, ring, Math.min, Infinity);
export const highestGround = (ground: Ground, ring: Pt[]): number => along(ground, ring, Math.max, -Infinity);

const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;

/** Saved placements are read like any file: only known fields, each checked. */
export function readPlacement(v: unknown): Placement | null {
  if (typeof v !== 'object' || v === null) return null;
  const p = v as Record<string, unknown>;
  const at = p.at as unknown[];
  if (!Array.isArray(at) || at.length !== 2 || !at.every((c) => num(c, -5000, 5000)) || !num(p.up, -9000, 9000) || !num(p.turn, -360, 360) || !num(p.unit, 1e-7, 1e4) || !num(p.scale, 1e-4, 1e4)) return null;
  if (p.from !== 'sol' && p.from !== 'projet' && p.from !== 'ngf') return null;
  return { at: [at[0] as number, at[1] as number], from: p.from, up: p.up, turn: p.turn, unit: p.unit, scale: p.scale, axis: p.axis === 'z' ? 'z' : 'y', card: p.card === true, bare: p.bare === true, visible: p.visible !== false };
}
