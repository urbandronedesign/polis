/**
 * « Proposer », with the building free to slide and turn a little (design/smart-terracing-plan.md §1, step C). The whole drawing moves
 * as one piece, so its volumes never meet. Each place is worked out by `grade`, at the level where as much is dug as brought. It
 * looks step by step around the best place so far: a better one can exist farther, and nothing here says « the best ». Pure.
 */

import { allRings, type Block } from '../blocks';
import { turn } from '../edits';
import type { Pt } from '../frame';
import { areaOutsideAll, overlapArea, translate } from '../shape';
import { platformsOf, plotOf, type Finished, type Platform, type Plot } from './grade';
import type { Rules } from './part';
import { free, gradeAt, high, long, moved, type Solution, type Tried } from './propose';

/** Metres to the east and the north, degrees counter-clockwise. */
export interface Move { dx: number; dy: number; deg: number }
/** How far it may go from where it was drawn: 0 for not at all. */
export interface Room { slide: number; turn: number }
export const ROOM: Room = { slide: 3, turn: 15 };

/** Places looked at, for each of the two searches. */
const MOST = 40;
/** A gain smaller than this is not worth moving a building. */
const GAIN = { earth: 5, share: 0.05, high: 0.1, long: 2 };
const round = (v: number, d: number) => Math.round(v * d) / d;

export function shifted(blocks: Block[], pivot: Pt, { dx, dy, deg }: Move): Block[] {
  const there = (r: Pt[]) => translate(r, dx, dy);
  return (deg ? turn(blocks, blocks.map((b) => b.id), pivot, deg) : blocks).map((b) => (dx || dy ? { ...b, outline: there(b.outline), holes: b.holes.map(there) } : b));
}
/** Middle of the box round what stands on the ground: where it turns. */
export function pivotOf(blocks: Block[]): Pt {
  const all = platformsOf(blocks).flatMap((p) => p.rings).flat();
  const mid = (k: 0 | 1) => (Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2;
  return [mid(0), mid(1)];
}

interface Seen { move: Move; level: number; earth: number; /** Retaining walls: how high, how long; both 0 when there is none. */ high: number; long: number }
const earthOf = (g: Finished) => 2 * Math.max(g.dug, g.brought);
const wallOf = (g: Finished) => (free(g) ? { high: 0, long: 0 } : { high: high(g), long: long(g) });
/** The lowest wall first, then the shortest, then the least earth. On rounded figures, a true order: going round in circles is impossible. */
const lessWall = (a: Seen, b: Seen) => round(a.high, 50) - round(b.high, 50) || round(a.long, 5) - round(b.long, 5) || a.earth - b.earth;

export interface Around {
  plot: Plot;
  blocks: Block[];
  rules: Rules;
  room: Room;
  /** The balanced solution where the building is. */
  here: Tried;
  /** A level without any wall exists where the building is: moving it to keep a wall would be pointless. */
  freeHere?: boolean;
  /** Buildings that stay: it never covers more of them than it does now. */
  kept: Pt[][];
  /** Asked between two tries: give what was found so far. */
  enough?: () => boolean;
}

/** One try at each step. At most two solutions, and none when moving gains next to nothing. */
export function* around({ plot, blocks, rules, room, here, freeHere = false, kept, enough = () => false }: Around): Generator<undefined, Solution[]> {
  if (!platformsOf(blocks).length || !(room.slide || room.turn)) return [];
  const pivot = pivotOf(blocks);
  // What stood outside the parcel may stay there, not go to another neighbour's. Courtyards count as covered.
  const allowed = [...plot.land, ...blocks.map((b) => b.outline)];
  const out = (b: Block[]) => areaOutsideAll(b.map((x) => x.outline), allowed);
  const over = (b: Block[]) => (kept.length ? kept.reduce((s, r) => s + overlapArea(allRings(b), [r]), 0) : 0);
  const covered = over(blocks);

  // Places are compared on cells twice as wide, four times as fast; what is given is worked out on the real ones.
  const rough = (plot.step < 1 && plotOf(plot.ground, plot.land, 2)) || plot;
  /** Level where as much is dug as brought, from a level nearby. `fine`: to the centimetre. */
  function* level(on: Platform[], from: number, fine: boolean): Generator<undefined, Tried | null> {
    let [z, was, best] = [from, null as Tried | null, null as Tried | null];
    // Under the line of balance, over it: the answer stays between them.
    let [low, top] = [-Infinity, Infinity];
    for (let i = 0; i < (fine ? 14 : 6); i++) {
      const g = gradeAt(fine ? plot : rough, on, z, rules);
      if (!g) return null;
      yield;
      const gap = g.brought - g.dug;
      if (!best || Math.abs(gap) < Math.abs(best.g.brought - best.g.dug)) best = { z, g };
      if (Math.abs(gap) <= (fine ? 0.5 : Math.max(2, 0.02 * moved(g)))) break;
      if (gap < 0) low = Math.max(low, z); else top = Math.min(top, z);
      const rate = was && Math.abs(z - was.z) > 1e-6 ? (gap - (was.g.brought - was.g.dug)) / (z - was.z) : 0;
      let next = rate > 1 ? z - Math.max(-1.5, Math.min(1.5, gap / rate)) : z - Math.sign(gap) * 0.4;
      if (!(next > low && next < top)) next = (low + top) / 2;
      next = round(next, 100);
      if (next === z || next === was?.z) break;
      was = { z, g };
      z = next;
    }
    return best;
  }

  const seen = new Map<string, Seen | null>();
  const key = (m: Move) => `${m.dx},${m.dy},${m.deg}`;
  const now = (yield* level(platformsOf(blocks), here.z, false)) ?? here;
  const start: Seen = { move: { dx: 0, dy: 0, deg: 0 }, level: now.z, earth: earthOf(now.g), ...wallOf(now.g) };
  seen.set(key(start.move), start);
  let left = 0;
  function* look(m: Move, near: Seen): Generator<undefined, Seen | null> {
    const k = key(m);
    if (seen.has(k)) return seen.get(k)!;
    seen.set(k, null);
    if (Math.hypot(m.dx, m.dy) > room.slide + 1e-6 || Math.abs(m.deg) > room.turn) return null;
    const there = shifted(blocks, pivot, m);
    if (out(there) > 0.05 || over(there) > covered + 0.05) return null;
    left--;
    const t = yield* level(platformsOf(there), near.level, false);
    const one = t && { move: m, level: t.z, earth: earthOf(t.g), ...wallOf(t.g) };
    seen.set(k, one);
    return one;
  }
  /** Around the best so far, then closer and closer. */
  function* search(better: (a: Seen, b: Seen) => boolean): Generator<undefined, Seen> {
    left = MOST;
    let best = start;
    for (const s of seen.values()) if (s && better(s, best)) best = s;
    for (let step = 1; step >= 0.125 && left > 0 && !enough(); ) {
      const from = best;
      const { dx, dy, deg } = from.move;
      const [d, a] = [1.6 * step, 8 * step];
      const ways: Move[] = [
        ...(room.slide ? [[d, 0], [-d, 0], [0, d], [0, -d]].map(([x, y]) => ({ dx: round(dx + x, 100), dy: round(dy + y, 100), deg })) : []),
        ...(room.turn ? [a, -a].map((t) => ({ dx, dy, deg: deg + t })) : []),
      ];
      for (const m of ways) {
        if (left <= 0 || enough()) break;
        const s = yield* look(m, from);
        if (s && better(s, best)) best = s;
      }
      if (best === from) step /= 2;
    }
    return best;
  }
  const earth = yield* search((a, b) => a.earth < b.earth);
  const wall = start.long ? yield* search((a, b) => lessWall(a, b) < 0) : earth;

  const found: Solution[] = [];
  /** Worth it on the real cells, or not said. */
  const gains = (aim: 'moved' | 'cleared', g: Finished): boolean => {
    if (aim === 'moved') return earthOf(here.g) - earthOf(g) >= Math.max(GAIN.earth, GAIN.share * earthOf(here.g));
    const [a, b] = [wallOf(here.g), wallOf(g)];
    return !!a.long && !(freeHere && b.long) && (!b.long || a.high - b.high >= GAIN.high || (a.high - b.high > -0.01 && a.long - b.long >= GAIN.long));
  };
  const add = function* (aim: 'moved' | 'cleared', s: Seen): Generator<undefined, void> {
    if (s === start) return;
    const twin = found.find(({ move: m }) => m && Math.hypot(m.dx - s.move.dx, m.dy - s.move.dy) < 0.3 && Math.abs(m.deg - s.move.deg) < 2);
    if (twin) { if (gains(aim, twin.g)) twin.aims.push(aim); return; }
    const there = shifted(blocks, pivot, s.move);
    const t = yield* level(platformsOf(there), s.level, true);
    if (t && gains(aim, t.g)) found.push({ aims: [aim], level: t.z, g: t.g, rules, move: s.move, blocks: there });
  };
  yield* add('moved', earth);
  yield* add('cleared', wall);
  return found;
}

const WINDS = ['l’est', 'le nord-est', 'le nord', 'le nord-ouest', 'l’ouest', 'le sud-ouest', 'le sud', 'le sud-est'];
/** « glisse de 1,8 m vers le nord et tourne de 4° dans le sens des aiguilles d’une montre ». */
export function told({ dx, dy, deg }: Move): string {
  const far = Math.hypot(dx, dy);
  const fr = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  return [
    ...(far > 0.005 ? [`glisse de ${far.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m vers ${WINDS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]}`] : []),
    ...(deg ? [`tourne de ${fr(Math.abs(deg))}° ${deg < 0 ? 'dans le sens' : 'dans le sens inverse'} des aiguilles d’une montre`] : []),
  ].join(' et ');
}
