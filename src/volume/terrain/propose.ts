/**
 * « Proposer »: levels worth looking at for this building on this slope (design/smart-terracing-plan.md §1, step A). Every try is
 * worked out by `grade`, so what a card says is what will be drawn. A plain search: the same drawing gives the same answers. Pure.
 */

import type { Pt } from '../frame';
import { growRings, intersectRings } from '../shape';
import { grade, shares, type Finished, type Plot } from './grade';
import type { Rules } from './part';

export type Aim = 'balanced' | 'free' | 'lowest' | 'least';
/** `aims`: more than one when they come to the same level. `lowest`: no level goes without a wall at the limit. */
export interface Solution { aims: Aim[]; level: number; g: Finished }

/** Two levels nearer than this (m) are one solution. */
const SAME = 0.1;
/** Ground flatter than this (m) over the parcel has nothing to propose. */
export const FLAT = 0.5;
const cm = (z: number) => Math.round(z * 100) / 100;
export const moved = (g: Finished): number => g.dug + g.brought;
const long = (g: Finished): number => g.walls.length + g.against.length;
const high = (g: Finished): number => Math.max(g.walls.high, g.against.high);
const free = (g: Finished): boolean => long(g) < 0.5;

/**
 * Lowest and highest natural ground where the platform lies, and a little beyond. Lower or higher than that, the building only moves
 * more earth: levels far away would work the whole parcel, slowly, for nothing.
 */
function range({ land, x0, y1, step, nx, ny, n }: Plot, rings: Pt[][], margin: number): [number, number] {
  const near = shares(intersectRings(growRings(rings, margin + 2), land), x0, y1, step, nx, ny);
  let [low, top] = [Infinity, -Infinity];
  near.forEach((s, i) => {
    if (s < 0.5) return;
    const z = n[Math.floor(i / nx) * (nx + 1) + (i % nx)];
    [low, top] = [Math.min(low, z), Math.max(top, z)];
  });
  return [low, top];
}

/** One try at each step, so that whoever runs it can stop between two. Empty when nothing stands on the parcel, or on flat ground. */
export function* propose(plot: Plot, rings: Pt[][], rules: Rules): Generator<undefined, Solution[]> {
  if (plot.high - plot.low < FLAT) return [];
  const known = new Map<number, Finished>();
  function* at(z: number): Generator<undefined, Finished | null> {
    const level = cm(z);
    if (!known.has(level)) {
      const g = grade(plot, rings, level, rules);
      if (!g) return null;
      known.set(level, g);
      yield;
    }
    return known.get(level)!;
  }
  if (!rings.length) return [];
  const [low, top] = range(plot, rings, rules.margin);
  if (low > top) return [];
  const n = Math.min(24, Math.max(6, Math.ceil((top - low) / 0.15)));
  const step = Math.max(0.05, (top - low) / n);
  for (let i = 0; i <= n; i++) if (!(yield* at(low + i * step))) return [];
  const best = (score: (g: Finished) => number, from: Iterable<Finished> = known.values()): Finished => {
    let [one, s] = [null as Finished | null, Infinity];
    for (const g of from) { const v = score(g); if (v < s) [one, s] = [g, v]; }
    return one!;
  };
  let [first, last] = [low, low + n * step];
  /** Farther while the best is at an end, then closer and closer around it. */
  function* closer(score: (g: Finished) => number): Generator<undefined, Finished> {
    for (let i = 0; i < 40; i++) {
      const { level } = best(score);
      if (level <= cm(first)) yield* at(first -= step);
      else if (level >= cm(last)) yield* at(last += step);
      else break;
    }
    for (let d = step / 2; d > 0.004; d /= 2) {
      const { level } = best(score);
      yield* at(level - d);
      yield* at(level + d);
    }
    return best(score);
  }

  // Brought minus dug never falls as the level rises: halving finds where they meet.
  // On very steep ground they may meet farther than the levels tried so far.
  let [a, b] = [low, top];
  for (let i = 0; i < 6 && ((yield* at(a))!).brought > known.get(cm(a))!.dug; i++) a -= 2;
  for (let i = 0; i < 6 && ((yield* at(b))!).brought < known.get(cm(b))!.dug; i++) b += 2;
  while (b - a > 0.006) {
    const mid = (a + b) / 2;
    const g = (yield* at(mid))!;
    if (g.brought < g.dug) a = mid; else b = mid;
  }
  const balanced = best((g) => Math.abs(g.brought - g.dug));
  const least = yield* closer(moved);
  // The lowest wall first; among levels without any, the least earth.
  // Without a wall, near the middle first: nothing to look for farther.
  const wall = (g: Finished) => (free(g) ? Math.abs(g.level - balanced.level) : 1e6 + high(g));
  let open = yield* closer(wall);
  if (free(open)) {
    open = best((g) => (free(g) ? moved(g) : Infinity));
    // Towards the least earth, as long as no wall appears.
    let [ok, no] = [open.level, least.level];
    while (!free(least) && Math.abs(no - ok) > 0.015) {
      const mid = (ok + no) / 2;
      if (free((yield* at(mid))!)) ok = mid; else no = mid;
    }
    open = best((g) => (free(g) ? moved(g) : Infinity));
  }
  const out: Solution[] = [];
  for (const [aim, g] of [['balanced', balanced], [free(open) ? 'free' : 'lowest', open], ['least', least]] as [Aim, Finished][]) {
    // However near, never merged when one has a wall and the other none, or a higher one.
    const twin = out.find((s) => Math.abs(s.level - g.level) < SAME && free(s.g) === free(g) && Math.abs(high(s.g) - high(g)) < SAME / 2);
    if (twin) twin.aims.push(aim); else out.push({ aims: [aim], level: g.level, g });
  }
  return out;
}
