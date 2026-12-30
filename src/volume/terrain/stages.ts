/**
 * « Un par volume »: each volume on a platform of its own (design/platforms-plan.md §3). Heights from ±0,00, which stays where it
 * is. Nothing is remembered here: a drawing with marked volumes has several platforms, one without has a single level, so that an
 * undo, the other variant and a file bring the choice back with the volumes. Pure.
 */

import { LIMITS, areaOf, byId, carriedBy, footings, grounded, restsOn, ringsOf, type Block } from '../blocks';
import type { Pt } from '../frame';
import { growRings, overlapArea } from '../shape';

/** The middle of the natural ground under rings (m NGF); null when it is not known there. */
export type Middle = (rings: Pt[][]) => number | null;
/** What is common to all: ±0,00, and how touching volumes are brought to whole or half storeys (0: they are not). */
export interface Staging { z: number; snap: number; middle: Middle }

const cm = (v: number) => Math.round(v * 100) / 100 || 0;
/** Heights are kept to the millimetre: half a storey of 2.75 m is not a whole number of centimetres. */
const mm = (v: number) => Math.round(v * 1000) / 1000 || 0;
const NEAR = 0.005;
export const stepped = (blocks: Block[]): boolean => blocks.some((b) => b.ground);

/** Puts volumes that share a level at another one, with what stands on them. */
export function putAt(blocks: Block[], ids: number[], level: number, more: Partial<Pick<Block, 'fixed'>> = {}): Block[] {
  const goal = mm(Math.max(-LIMITS.low, Math.min(LIMITS.high, level)));
  const up = new Map<number, number>();
  for (const i of ids) for (const c of carriedBy(blocks, i)) up.set(c, goal - byId(blocks, i)!.from);
  return blocks.map((b) => {
    if (ids.includes(b.id)) {
      const { fixed: _, air: __, ...rest } = b;
      return { ...rest, from: goal, ground: true as const, ...more };
    }
    return up.has(b.id) ? { ...b, from: mm(b.from + up.get(b.id)!) } : b;
  });
}

/** Volumes that have just been given one level between them, by a group, are brought to it: that of one set by hand, else of the largest. */
export function evened(blocks: Block[]): Block[] {
  if (!stepped(blocks)) return blocks;
  return footings(blocks).reduce((l, ids) => {
    const mine = ids.map((i) => byId(l, i)!);
    if (mine.every((b) => Math.abs(b.from - mine[0].from) <= NEAR)) return l;
    const set = mine.some((b) => b.fixed);
    const [first] = mine.filter((b) => !set || b.fixed).sort((a, b) => areaOf(b) - areaOf(a));
    return putAt(l, ids, first.from, set ? { fixed: true } : {});
  }, blocks);
}

/** Two volumes with a piece of wall in common, seen from above. */
export const touching = (a: Block, b: Block): boolean => overlapArea(growRings(ringsOf(a), 0.05), ringsOf(b)) > 0.025;
const areaOn = (blocks: Block[], ids: number[]) => ids.reduce((s, i) => { const r = byId(blocks, i)!.outline; return s + r.reduce((t, p, k) => { const q = r[(k + 1) % r.length]; return t + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0); }, 0);

/** The storey height that a set of volumes has in common; null when it has none. */
const storey = (blocks: Block[], ids: number[]): number | null => {
  const [h, ...others] = ids.map((i) => byId(blocks, i)!.floorH);
  return others.every((x) => Math.abs(x - h) < 0.001) ? h : null;
};
/**
 * Each of these sets of volumes at the middle of its own ground. `snap`: one that touches another of the same storey height, already
 * in place, is a whole number of steps from it; of several, the nearest in height. The largest first, then always one that touches
 * those in place: in a row, each is lined up with the one before.
 */
function level(all: Block[], sets: number[][], s: Staging, snap: number): Block[] {
  let blocks = all;
  const placed = footings(all).filter((u) => !sets.some((x) => x.some((i) => u.includes(i))));
  const left = [...sets].sort((a, b) => areaOn(all, b) - areaOn(all, a));
  const meets = (u: number[], ids: number[]) => storey(all, u) === storey(all, ids) && u.some((i) => ids.some((j) => touching(byId(all, i)!, byId(all, j)!)));
  while (left.length) {
    const next = snap ? left.findIndex((ids) => placed.some((u) => meets(u, ids))) : 0;
    const [ids] = left.splice(Math.max(0, next), 1);
    const z = s.middle(ids.flatMap((i) => ringsOf(byId(blocks, i)!)));
    if (z !== null) {
      let want = cm(z - s.z);
      const h = snap ? storey(blocks, ids) : null;
      if (h) {
        const near = placed.filter((u) => storey(blocks, u) === h && u.some((i) => ids.some((j) => touching(byId(blocks, i)!, byId(blocks, j)!))))
          .map((u) => byId(blocks, u[0])!.from).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
        if (near !== undefined) want = near + Math.round((want - near) / (h * snap)) * h * snap;
      }
      blocks = putAt(blocks, ids, want);
    }
    placed.push(ids);
  }
  return blocks;
}

/** Every volume on the ground gets its platform, at its own middle; `only`: these alone. Those set by hand follow again. */
export const spread = (blocks: Block[], s: Staging, only?: number[]): Block[] => {
  const on = grounded(blocks);
  const marked = blocks.map((b): Block => (on.has(b.id) && !b.ground ? { ...b, ground: true } : b));
  return level(marked, footings(marked).filter((u) => !only || u.some((i) => only.includes(i))), s, s.snap);
};
/** The same level for all, at ±0,00, with what they carry. */
export function gather(blocks: Block[]): Block[] {
  return footings(blocks).reduce((l, ids) => putAt(l, ids, 0), blocks).map((b) => {
    const { ground: _, fixed: __, ...rest } = b;
    return b.ground ? rest : b;
  });
}
/** Off the ground, at the height it has: on pilotis, or hanging. */
export const lift = (blocks: Block[], ids: number[]): Block[] => blocks.map((b) => {
  if (!ids.includes(b.id)) return b;
  const { ground: _, fixed: __, ...rest } = b;
  return { ...rest, air: true };
});

/** What a volume rests on, for people to read. */
export type Footing = { on: 'sol'; fixed: boolean } | { on: 'volume'; which: number } | { on: 'air' };
export function footingOf(blocks: Block[], b: Block): Footing {
  if (grounded(blocks).has(b.id)) return { on: 'sol', fixed: !!b.fixed };
  const [under] = restsOn(blocks, b);
  return under ? { on: 'volume', which: blocks.indexOf(under) + 1 } : { on: 'air' };
}
/** Touching volumes at another level: how far this one is above (or under) each, and in how many storeys when they have the same. */
export function gaps(blocks: Block[], b: Block): { which: number; by: number; storeys: number | null }[] {
  const on = grounded(blocks);
  if (!on.has(b.id)) return [];
  return blocks.flatMap((o, i) => (o === b || !on.has(o.id) || Math.abs(o.from - b.from) < NEAR || !touching(b, o) ? []
    : [{ which: i + 1, by: b.from - o.from, storeys: storey([b, o], [b.id, o.id]) && (b.from - o.from) / b.floorH }]));
}

/** Do all volumes that touch stand a whole number of steps apart? Not always possible: one between two others is lined up with one of them. */
export const lined = (blocks: Block[], snap: number): boolean => blocks.every((b) => gaps(blocks, b).every((g) => g.storeys !== null && Math.abs(g.storeys / snap - Math.round(g.storeys / snap)) < 0.01));

const sameRing = (a: Pt[], b: Pt[]) => a === b || (a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 1e-9 && Math.abs(p[1] - b[i][1]) < 1e-9));
const samePlace = (a: Block, b: Block) => ringsOf(a).length === ringsOf(b).length && ringsOf(a).every((r, i) => sameRing(r, ringsOf(b)[i]));

/**
 * « Au milieu », with several platforms: after a change, those that moved on plan go to the middle of their new ground, and those
 * whose height was changed by hand keep it from now on. The others do not move.
 */
export function createFollower() {
  /** A volume as this rule left it, and as it was given: a drag hands back those it does not hold, and they must not climb at each step. */
  let raw = new WeakMap<Block, Block>();
  let of: Block[] | undefined;
  return (given: Block[], was: Block[], live: boolean, s: Staging): Block[] => {
    if (!live || of !== was) raw = new WeakMap();
    of = live ? was : undefined;
    const blocks = given.map((b) => raw.get(b) ?? b);
    const before = grounded(was);
    const on = grounded(blocks);
    const moved: number[][] = [];
    const held: number[] = [];
    let sets: number[][] | null = null;
    for (const ids of footings(blocks)) {
      const mine = ids.map((i) => byId(blocks, i)!);
      if (mine.some((b) => b.fixed)) continue;
      if (mine.some((b) => !before.has(b.id) || !samePlace(b, byId(was, b.id)!))) moved.push(ids);
      else if (mine.some((b) => Math.abs(b.from - byId(was, b.id)!.from) > NEAR)) {
        // Brought together by a new group: no hand gave this height.
        sets ??= footings(was);
        if (sets.some((u) => ids.every((i) => u.includes(i)))) held.push(...ids); else moved.push(ids);
      }
    }
    if (!moved.length && !held.length) return blocks.every((b, i) => b === given[i]) ? given : blocks;
    const marked = blocks.map((b): Block => (on.has(b.id) && (!b.ground || held.includes(b.id)) ? { ...b, ground: true, ...(held.includes(b.id) && { fixed: true as const }) } : b));
    const out = level(marked, moved, s, live ? 0 : s.snap);
    if (live) out.forEach((b, i) => { if (b !== blocks[i]) raw.set(b, blocks[i]); });
    return out;
  };
}
/** Their level and what they carry, for a height typed by hand. */
export const setByHand = (blocks: Block[], ids: number[], from: number): Block[] => putAt(blocks, ids, from, { fixed: true });
/** Volumes that share the level of this one. */
export const sharing = (blocks: Block[], id: number): number[] => footings(blocks).find((u) => u.includes(id)) ?? [id];
