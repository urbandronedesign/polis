/**
 * « Proposer »: levels worth looking at for this building on this slope (design/smart-terracing-plan.md §1, step A). Every try is
 * worked out by `grade`, so what a card says is what will be drawn. A plain search: the same drawing gives the same answers.
 * A drawing with several platforms keeps the differences between them: they all go up or down together. Pure.
 */

import { byId, footings, ringsOf, topOf, type Block } from '../blocks';
import { growRings, intersectRings, overlapArea } from '../shape';
import { gradeAll, meanUnder, platformsOf, shares, touched, type Finished, type Platform, type Plot } from './grade';
import { STEPS, type Rules, type Steps } from './part';
import type { Move } from './shift';
import { bankHeights, LIMITS_OF } from './rules';
import { spread } from './stages';

export type Aim = 'balanced' | 'free' | 'lowest' | 'least' | 'steps' | 'terraced' | 'sliced' | 'moved' | 'cleared';
/** `aims`: more than one when they come to the same level. `lowest`: no level goes without a wall at the limit. `rules`: those it was worked out with; `steps`: banks in steps, which was not asked; `move` and `blocks`: the building elsewhere (shift.ts); `blocks` alone: the same place, on several platforms. `pieces`: one volume cut into as many (slice.ts). `level`: that of ±0,00. */
export interface Solution { aims: Aim[]; level: number; g: Finished; rules: Rules; steps?: Steps; move?: Move; blocks?: Block[]; pieces?: number }

/** The drawing, for « En gradins », with ±0,00 at `z`; `snap`: as in stages.ts. */
export interface Tiers { blocks: Block[]; z: number; snap: number }
/** The ground with ±0,00 at `z`. */
export interface Tried { z: number; g: Finished }
export const gradeAt = (plot: Plot, on: Platform[], z: number, rules: Rules): Finished | null => gradeAll(plot, on.map((p) => ({ ...p, level: z + p.level })), rules);

/** Two levels nearer than this (m) are one solution. */
export const SAME = 0.1;
/** Ground flatter than this (m) over the parcel has nothing to propose. */
export const FLAT = 0.5;
const cm = (z: number) => Math.round(z * 100) / 100;
export const moved = (g: Finished): number => g.dug + g.brought;
export const long = (g: Finished): number => g.walls.length + g.against.length;
export const high = (g: Finished): number => Math.max(g.walls.high, g.against.high);
export const free = (g: Finished): boolean => long(g) < 0.5;

/**
 * Lowest and highest natural ground where the platforms lie, and a little beyond, as levels of ±0,00. Lower or higher than that, the building only moves
 * more earth: levels far away would work the whole parcel, slowly, for nothing.
 */
export function range({ land, x0, y1, step, nx, ny, n }: Plot, on: Platform[], margin: number): [number, number] {
  let [low, top] = [Infinity, -Infinity];
  for (const { level, rings } of on) shares(intersectRings(growRings(rings, margin + 2), land), x0, y1, step, nx, ny).forEach((s, i) => {
    if (s < 0.5) return;
    const z = n[Math.floor(i / nx) * (nx + 1) + (i % nx)] - level;
    [low, top] = [Math.min(low, z), Math.max(top, z)];
  });
  return [low, top];
}

type Try = (z: number) => Generator<undefined, Tried | null>;
/** Every level tried with these rules, each worked out once. */
export function tries(plot: Plot, on: Platform[], rules: Rules): { known: Map<number, Tried>; at: Try } {
  const known = new Map<number, Tried>();
  return { known, *at(z) {
    const level = cm(z);
    if (!known.has(level)) {
      const g = gradeAt(plot, on, level, rules);
      if (!g) return null;
      known.set(level, { z: level, g });
      yield;
    }
    return known.get(level)!;
  } };
}
const lowest = (score: (t: Tried) => number, from: Iterable<Tried>): Tried => {
  let [one, s] = [null as Tried | null, Infinity];
  for (const t of from) { const v = score(t); if (v < s) [one, s] = [t, v]; }
  return one!;
};
/**
 * Brought minus dug never falls as the level rises: halving finds where they meet. On very steep ground they may meet farther than
 * the ground of the building. Something must stand on the parcel.
 */
export function* balance({ known, at }: ReturnType<typeof tries>, low: number, top: number): Generator<undefined, Tried> {
  let [a, b] = [low, top];
  for (let i = 0; i < 6; i++) { const { g } = (yield* at(a))!; if (g.brought <= g.dug) break; a -= 2; }
  for (let i = 0; i < 6; i++) { const { g } = (yield* at(b))!; if (g.brought >= g.dug) break; b += 2; }
  while (b - a > 0.006) {
    const mid = (a + b) / 2;
    const { g } = (yield* at(mid))!;
    if (g.brought < g.dug) a = mid; else b = mid;
  }
  return lowest(({ g }) => Math.abs(g.brought - g.dug), known.values());
}

/**
 * Each volume at the middle of its own ground, touching ones at whole or half storeys, then all together where as much is dug as
 * brought. A volume set by hand keeps its height from ±0,00, and one off the parcel too. Null when that gives the platforms the
 * drawing already has, or a single level on the parcel.
 */
function* terraced(plot: Plot, { blocks, z: now, snap }: Tiers, rules: Rules, from: number): Generator<undefined, Solution | null> {
  const here = footings(blocks).filter((ids) => touched(plot, ids.flatMap((id) => ringsOf(byId(blocks, id)!))).length);
  const byHand = (ids: number[]) => ids.some((id) => byId(blocks, id)!.fixed);
  const loose = here.filter((ids) => !byHand(ids)).flat();
  if (here.length < 2 || !loose.length) return null;
  const there = spread(blocks, { z: here.some(byHand) ? now : from, snap, middle: (r) => meanUnder(plot.ground, r) }, loose);
  const on = platformsOf(there);
  const levels = here.map(([id]) => byId(there, id)!.from);
  if (Math.max(...levels) - Math.min(...levels) < SAME) return null;
  const moves = here.map(([id], i) => levels[i] - byId(blocks, id)!.from);
  if (Math.max(...moves) - Math.min(...moves) < SAME) return null;
  const [low, top] = range(plot, on, rules.margin);
  if (low > top) return null;
  const { z, g } = yield* balance(tries(plot, on, rules), low, top);
  return { aims: ['terraced'], level: z, g, rules, blocks: there };
}

/** Pairs of volumes that come to be one inside the other, by their place in `after`: one stays where another goes up or down. `cut`: the volume that new ones were made from. */
export function clashes(before: Block[], after: Block[], cut?: Block): [number, number][] {
  const meet = (a: Block, b: Block) => Math.min(topOf(a), topOf(b)) - Math.max(a.from, b.from) > 0.05 && overlapArea(ringsOf(a), ringsOf(b)) > 0.5;
  const was = after.map((a) => byId(before, a.id) ?? cut ?? a);
  return after.flatMap((a, i) => after.slice(i + 1).flatMap((b, k): [number, number][] => (meet(a, b) && !meet(was[i], was[i + 1 + k]) ? [[i, i + 1 + k]] : [])));
}

/** `on`: what stands on the ground, from ±0,00. `steps`: those of the card in steps. One try at each step, so that whoever runs it can stop between two. Empty when nothing stands on the parcel, or on flat ground. */
export function* propose(plot: Plot, on: Platform[], rules: Rules, steps: Steps = STEPS, tiers?: Tiers): Generator<undefined, Solution[]> {
  if (plot.high - plot.low < FLAT) return [];
  const all = tries(plot, on, rules);
  const { known, at } = all;
  if (!on.length) return [];
  const [low, top] = range(plot, on, rules.margin);
  if (low > top) return [];
  const n = Math.min(24, Math.max(6, Math.ceil((top - low) / 0.15)));
  const step = Math.max(0.05, (top - low) / n);
  for (let i = 0; i <= n; i++) if (!(yield* at(low + i * step))) return [];
  const best = (score: (t: Tried) => number): Tried => lowest(score, known.values());
  let [first, last] = [low, low + n * step];
  /** Farther while the best is at an end, then closer and closer around it. */
  function* closer(score: (t: Tried) => number): Generator<undefined, Tried> {
    for (let i = 0; i < 40; i++) {
      const { z } = best(score);
      if (z <= cm(first)) yield* at(first -= step);
      else if (z >= cm(last)) yield* at(last += step);
      else break;
    }
    for (let d = step / 2; d > 0.004; d /= 2) {
      const { z } = best(score);
      yield* at(z - d);
      yield* at(z + d);
    }
    return best(score);
  }

  const balanced = yield* balance(all, low, top);
  const least = yield* closer((t) => moved(t.g));
  // The lowest wall first; among levels without any, the least earth.
  // Without a wall, near the middle first: nothing to look for farther.
  const wall = ({ z, g }: Tried) => (free(g) ? Math.abs(z - balanced.z) : 1e6 + high(g));
  let open = yield* closer(wall);
  if (free(open.g)) {
    open = best(({ g }) => (free(g) ? moved(g) : Infinity));
    // Towards the least earth, as long as no wall appears.
    let [ok, no] = [open.z, least.z];
    while (!free(least.g) && Math.abs(no - ok) > 0.015) {
      const mid = (ok + no) / 2;
      if (free((yield* at(mid))!.g)) ok = mid; else no = mid;
    }
    open = best(({ g }) => (free(g) ? moved(g) : Infinity));
  }
  const out: Solution[] = [];
  for (const [aim, { z, g }] of [['balanced', balanced], [free(open.g) ? 'free' : 'lowest', open], ['least', least]] as [Aim, Tried][]) {
    // However near, never merged when one has a wall and the other none, or a higher one.
    const twin = out.find((s) => Math.abs(s.level - z) < SAME && free(s.g) === free(g) && Math.abs(high(s.g) - high(g)) < SAME / 2);
    if (twin) twin.aims.push(aim); else out.push({ aims: [aim], level: z, g, rules });
  }
  // A bank too high to stand in one piece: the same earth in steps, balanced.
  const tall = (g: Finished) => { const h = bankHeights(g, rules); return Math.max(h.cut.high, h.fill.high) > LIMITS_OF.bankHigh.value; };
  if (!rules.steps && out.some((s) => tall(s.g))) {
    const stepped = { ...rules, steps };
    const { z, g } = yield* balance(tries(plot, on, stepped), low, top);
    out.push({ aims: ['steps'], level: z, g, rules: stepped, steps });
  }
  const tiered = tiers && (yield* terraced(plot, tiers, rules, balanced.z));
  if (tiered) out.push(tiered);
  return out;
}
