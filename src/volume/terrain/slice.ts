/**
 * « Couper en gradins »: one long building made into 2 to 4 pieces down the slope, each on its own platform (design/platforms-plan.md
 * §3, step D7). Cuts are square to the building, at equal distances. Pure.
 */

import { LIMITS, bare, byId, carriedBy, grounded, ringsOf, type Block } from '../blocks';
import { leftOf, reachAlong } from '../edits';
import { ccw, type Pt } from '../frame';
import { edge, subtract } from '../shape';
import { gradeAt, balance, FLAT, moved, range, SAME, tries, type Solution, type Tiers, type Tried } from './propose';
import { meanUnder, platformsOf, touched, type Plot } from './grade';
import type { Rules } from './part';
import { spread } from './stages';

/** Pieces at most, and their shortest length (m): an assumption, two rooms or a stair and a room. */
export const CUT = { most: 4, shortest: 6 } as const;
/** `whole`: the same building left in one piece, on its best level. `why`: when nothing is proposed. */
export interface Cut { list: Solution[]; whole: Tried | null; why: string }

/** Why this volume is left alone, in words; null when it can be cut. */
export function uncut(blocks: Block[], id: number, plot: Plot): string | null {
  const b = byId(blocks, id);
  if (!b) return 'Choisissez d’abord le volume à couper.';
  if (!grounded(blocks).has(id)) return 'Ce volume ne pose pas sur le sol : il n’a pas de plateforme.';
  if (b.holes.length) return 'Ce volume a une cour : Polis ne le coupe pas tout seul.';
  if (b.roof) return 'Ce volume a un toit en pente : remettez-le plat pour le couper.';
  if (carriedBy(blocks, id).size) return 'Un autre volume est posé dessus : il ne peut pas tenir sur plusieurs niveaux.';
  if (b.shape) return 'Ce volume a une forme libre : revenez au volume simple pour le couper en gradins.';
  return touched(plot, ringsOf(b)).length ? null : 'Ce volume est hors de la parcelle.';
}

/** Equal slices along `u`, each with its parts: one, or more in a building with wings. */
function slices(b: Block, u: Pt, n: number): Pt[][][] {
  const [low, high] = reachAlong([b], [b.id], u);
  const v = leftOf(u);
  const FAR = 20_000;
  const band = (s0: number, s1: number): Pt[] => ccw(([[s0, -FAR], [s1, -FAR], [s1, FAR], [s0, FAR]] as Pt[]).map(([s, t]): Pt => [s * u[0] + t * v[0], s * u[1] + t * v[1]]));
  const at = (i: number) => low + ((high - low) * i) / n;
  return Array.from({ length: n }, (_, i) => {
    const cut = [...(i ? [band(low - 10, at(i))] : []), ...(i < n - 1 ? [band(at(i + 1), high + 10)] : [])];
    return subtract([b.outline], cut).map((p) => p.outline);
  });
}
const inOne = (all: Pt[][][]): Pt[][] | null => (all.every((s) => s.length === 1) ? all.flat() : null);

/** The pieces in the place of the volume, out of its group. The first keeps its number. */
function inPlace(blocks: Block[], b: Block, outlines: Pt[][]): { blocks: Block[]; ids: number[] } {
  const next = Math.max(0, ...blocks.map((o) => o.id)) + 1;
  const { group, fixed: _, ...rest } = bare(b);
  const made = outlines.map((outline, i): Block => ({ ...rest, outline, id: i ? next + i - 1 : b.id }));
  // A group of one is no group.
  const alone = group !== undefined && blocks.filter((o) => o.group === group).length === 2;
  return { ids: made.map((m) => m.id), blocks: blocks.flatMap((o) => {
    if (o === b) return made;
    if (!alone || o.group !== group) return [o];
    const { group: __, ...free } = o;
    return [free];
  }) };
}

/**
 * Each number of pieces, on the side of the building along which the ground changes most. A drawing of one volume is then raised or
 * lowered as a whole until as much is dug as brought; with others in it, ±0,00 stays, so that they do not move.
 */
export function* slice(plot: Plot, { blocks, z, snap }: Tiers, id: number, rules: Rules): Generator<undefined, Cut> {
  const none = (why: string): Cut => ({ list: [], whole: null, why });
  const no = uncut(blocks, id, plot);
  if (no) return none(no);
  const b = byId(blocks, id)!;
  const middle = (r: Pt[][]) => meanUnder(plot.ground, r);
  const { dir } = b.outline.map((_, i) => edge(b.outline, i)).reduce((a, e) => (e.len > a.len + 1e-6 ? e : a));
  const sides = [dir, leftOf(dir)].map((u) => {
    const [low, high] = reachAlong([b], [id], u);
    const most = Math.min(CUT.most, Math.floor((high - low) / CUT.shortest + 1e-6));
    const zs = most < 2 ? [] : slices(b, u, most).map((r) => middle(r)).filter((x) => x !== null);
    const cuts = Array.from({ length: Math.max(0, most - 1) }, (_, i) => inOne(slices(b, u, i + 2)));
    return { most, cuts, rise: zs.length ? Math.max(...zs) - Math.min(...zs) : 0 };
  });
  if (sides.every((s) => s.most < 2)) return none(`Ce volume est trop court : il faut au moins ${2 * CUT.shortest} m pour deux morceaux de ${CUT.shortest} m.`);
  const FORM = 'La forme de ce volume donnerait des morceaux en plusieurs parties : coupez-le à la main.';
  const can = sides.filter((s) => s.cuts.some(Boolean));
  // The shape is to blame when it bars the side where the ground changes most.
  const best = can.length ? can.reduce((a, s) => (s.rise > a.rise ? s : a)) : null;
  const barred = sides.some((s) => s.most > 1 && s.rise >= FLAT / 2 && !can.includes(s) && s.rise > (best?.rise ?? 0));
  if (!best || best.rise < FLAT / 2) return none(barred ? FORM : 'Le terrain ne monte pas assez d’un bout à l’autre de ce volume : les morceaux seraient presque au même niveau.');
  const own = middle([b.outline]);
  if (own === null) return none('Le terrain n’est pas connu sous ce volume.');
  const alone = blocks.length === 1;
  if (!alone && Math.abs(own - z) > LIMITS.low - 10) return none('Le terrain est trop loin du ±0,00 du projet : réglez d’abord « ±0,00 » ou « Sol fini ».');

  function* put(outlines: Pt[][]): Generator<undefined, { there: Block[]; levels: number[]; best: Tried; earth: number } | null> {
    const cut = inPlace(blocks, b, outlines);
    const there = spread(cut.blocks, { z: alone ? own! : z, snap, middle }, cut.ids);
    const on = platformsOf(there);
    const levels = cut.ids.map((i) => byId(there, i)!.from);
    if (!alone) {
      const g = gradeAt(plot, on, z, rules);
      yield;
      // What the cut saves is judged on this volume's own earth, not on that of its neighbours.
      const mine = gradeAt(plot, platformsOf(there.filter((o) => cut.ids.includes(o.id))), z, rules);
      yield;
      return g && mine && { there, levels, best: { z, g }, earth: moved(mine) };
    }
    const [low, top] = range(plot, on, rules.margin);
    if (low > top) return null;
    const t = yield* balance(tries(plot, on, rules), low, top);
    return { there, levels, best: t, earth: moved(t.g) };
  }

  const one = yield* put([b.outline]);
  if (!one) return none('Le terrain n’est pas connu sous ce volume.');
  const whole = one.best;
  const list: Solution[] = [];
  let [out, level, dear] = [false, false, false];
  for (const outlines of best.cuts) {
    if (!outlines) continue;
    // Its level would be worked out from ground that is not the project's, or not known.
    if (outlines.some((r) => !touched(plot, [r]).length || middle([r]) === null)) { out = true; continue; }
    const got = yield* put(outlines);
    if (!got) continue;
    // Two neighbours on one level: fewer pieces would do the same.
    if (got.levels.some((l, i) => i && Math.abs(l - got.levels[i - 1]) < SAME)) { level = true; continue; }
    if (got.earth > 0.95 * one.earth) { dear = true; continue; }
    list.push({ aims: ['sliced'], pieces: outlines.length, level: got.best.z, g: got.best.g, rules, blocks: got.there });
  }
  if (list.length) return { list, whole, why: '' };
  return { list, whole, why: barred ? FORM : level ? (snap ? 'La pente est trop faible pour des étages calés : des morceaux resteraient au même niveau. Essayez « Libre », dans « Caler les étages ».' : 'Des morceaux resteraient au même niveau : la pente est trop faible sous ce volume.')
    : dear ? 'Couper ce volume ne ferait presque pas bouger moins de terre.'
      : out ? 'Un des morceaux serait hors de la parcelle, ou là où le terrain n’est pas connu.' : FORM };
}
