/** Two calculations of the same places under two assumptions: which class each gives, and where the class is another. Pure. */

import type { Cells } from '../facades/cells';
import type { SentLayer } from '../../simulation/worker';
import type { Receivers } from '../../simulation/receivers';
import { classIn, type Scale } from '../../simulation/classes';

/** The same cells calculated twice. NaN: a building stands there, or nothing is read. */
export interface Twice {
  a: Float32Array;
  b: Float32Array;
  /** 1 = the engine cannot tell (too narrow for the wind's grid). */
  blindA?: Uint8Array;
  blindB?: Uint8Array;
}
export type State = 'avec' | 'actuel';
export interface Surface {
  id: string;
  /** One of the two: a grid on the ground, or the cells of walls. */
  ground?: Receivers;
  /** The same cells beside the project, once the earth is moved. */
  moved?: SentLayer['moved'];
  walls?: Cells;
  /** Null: this surface is not there in that state. */
  states: Record<State, Twice | null>;
}
export interface Answer {
  surfaces: Surface[];
  scale: Scale;
  /** Smallest difference told, in the unit of the scale. */
  least: number;
}
export type View = 'a' | 'b' | 'change';

/** What a cell shows in « ce qui change ». */
export const MORE = 0;
export const SAME = 1;
export const LESS = 2;
/** Nothing there; the engine cannot tell. */
export const NOTHING = -1;
export const UNKNOWN = -2;

/** The answer flips when the class is another AND the difference is large enough to be told: a hair's breadth over a limit is no flip. */
export function flipOf(s: Scale, least: number, a: number, b: number): number {
  if (Number.isNaN(a) || Number.isNaN(b)) return NOTHING;
  if (classIn(s, a) === classIn(s, b) || Math.abs(b - a) < least - 1e-6) return SAME;
  return b > a ? MORE : LESS;
}

/** Class of a cell in a view, or NOTHING, or UNKNOWN. */
export function codeOf(x: Answer, t: Twice, view: View, i: number): number {
  const [noA, noB] = [!!t.blindA?.[i], !!t.blindB?.[i]];
  if (view === 'change') return noA || noB ? UNKNOWN : flipOf(x.scale, x.least, t.a[i], t.b[i]);
  if (view === 'a' ? noA : noB) return UNKNOWN;
  const v = (view === 'a' ? t.a : t.b)[i];
  return Number.isNaN(v) ? NOTHING : classIn(x.scale, v);
}

/** Share (0..1) of the surface read in each class; `unknown` counts in the whole, so that a gap is never hidden. */
export function sharesOf(x: Answer, state: State, view: View): { classes: number[]; unknown: number } {
  const classes = new Array<number>(view === 'change' ? 3 : x.scale.from.length).fill(0);
  let [unknown, all] = [0, 0];
  for (const s of x.surfaces) {
    const t = s.states[state];
    if (!t) continue;
    for (let i = 0; i < t.a.length; i++) {
      const c = codeOf(x, t, view, i);
      if (c === NOTHING) continue;
      const w = s.walls ? s.walls.area[i] : 1;
      all += w;
      if (c === UNKNOWN) unknown += w; else classes[c] += w;
    }
  }
  return { classes: classes.map((v) => v / (all || 1)), unknown: unknown / (all || 1) };
}
