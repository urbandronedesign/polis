/**
 * The building as stacked volumes. Each block is a set of identical floors: an
 * outline, its courtyards, a height to start from, and a number of levels.
 * Every edit is a pure function returning new blocks, or null when impossible,
 * so a drag can always be recomputed from where it started.
 */

import type { BayMark } from './bays';
import { signedArea, type Pt } from './frame';
import { riseOf, type Pitch } from './pitch';
import { SHAPE_KEPT, SHAPE_MAX, fits, floorRings, groundOf, lowestOf, peakOf, shortestOf, slabRings, torn, type Shape } from './shaped';
import { areaOutsideAll, inside, moveWall, overlapArea, ringsCross, subtract, translate, unionArea } from './shape';

export interface Block {
  id: number;
  /** Counter-clockwise. */
  outline: Pt[];
  /** Courtyards and cuts, clockwise. */
  holes: Pt[][];
  /** Metres above « Sol fini », the project's ±0,00; below it for a platform lower down the slope, and what stands on it. */
  from: number;
  /** It stands on the ground at this height, on a platform of its own. At 0 it does without (`grounded`). */
  ground?: true;
  /** With `ground`: its height was set by hand, and no longer follows the slope. */
  fixed?: true;
  /** Held in the air on purpose: at 0 too, it does not stand on the ground. */
  air?: true;
  levels: number;
  floorH: number;
  /** Volumes with the same number are picked and moved together. Absent: alone. */
  group?: number;
  /** A sloped roof over the last floor (pitch.ts). Absent: flat. */
  roof?: Pitch;
  /** A free shape made with « Forme » (shaped.ts), in place of the stacked floors. Absent: a simple volume. */
  shape?: Shape;
  /** Walls with windows, or without, as the person marked them (bays.ts). */
  bays?: BayMark[];
}

export const MAX_LEVELS = 20;
/** What a .polis file accepts (project/file.ts reads with the same figures): beyond, a drawing could be saved and never opened again. */
export const LIMITS = { volumes: 500, corners: 1000, courtyards: 100, /** Metres from the parcel. */ far: 5000, /** Metres above the ground. */ high: 500, /** Metres under ±0,00. */ low: 50, /** Corners of the whole drawing: about 1.3 MB of the 2 MB of a file. */ all: 30_000 } as const;
const NEAR = 0.02;
const mm = (v: number) => Math.round(v * 1000) / 1000;

export const ringsOf = (b: Block): Pt[][] => [b.outline, ...b.holes];
/** Top of the last floor. A sloped roof or a free shape may stand above, or lower: `summitOf`. */
export const topOf = (b: Block): number => mm(b.from + b.levels * b.floorH);
export const summitOf = (b: Block): number => mm(peakOf(b) ?? topOf(b) + riseOf(b));
/** The same with a flat roof. */
export const bare = ({ roof: _, ...b }: Block): Block => b;
export const areaOf = (b: Block): number => ringsOf(b).reduce((s, r) => s + signedArea(r), 0);
/** What they cover, seen from above. */
export const allRings = (blocks: Block[]): Pt[][] => blocks.flatMap(groundOf);
export const byId = (blocks: Block[], id: number): Block | undefined => blocks.find((b) => b.id === id);

/** A corner of a shape takes the room of three in a file, with its faces. */
const weight = (b: Block) => (b.shape ? 3 * b.shape.v.length : 0) + (b.bays?.length ?? 0) * 2;
/** How far under the ground a free shape goes. */
const sunk = (b: Block) => (b.shape ? Math.max(0, Math.min(0, b.from) - lowestOf(b)) : 0);
/**
 * Why these volumes cannot be kept, in words; null when they can. Those already in `was` are not looked at again. A free shape under the ground, or squeezed, is refused only when it gets worse: a platform that follows the slope can
 * take it there by itself, and every way out must stay open. Without `was` it is not looked at.
 */
export function refusal(blocks: Block[], given?: Block[]): string | null {
  const was = given ?? [];
  const before = was.filter((b) => b.shape);
  if (blocks.length > LIMITS.volumes && blocks.length > was.length) return `Trop de volumes : ${LIMITS.volumes} au plus dans un dessin.`;
  const known = new Set(was);
  let corners = 0;
  for (const b of blocks) {
    const rings = ringsOf(b);
    for (const r of rings) corners += r.length;
    corners += weight(b);
    if (known.has(b)) continue;
    if (b.shape && (b.roof || !fits(b))) return SHAPE_KEPT;
    if (b.shape && (b.shape.v.length > SHAPE_MAX.corners || b.shape.f.flat(2).length > SHAPE_MAX.turns)) return 'Forme trop compliquée pour être enregistrée : retirez des coupes.';
    if (b.shape) {
      if (b.shape.v.some((p) => p.some((c) => !(Math.abs(c) <= SHAPE_MAX.far)))) return `Trop loin : la forme tient à moins de ${SHAPE_MAX.far / 1000} km de la parcelle.`;
      if (peakOf(b)! > 2 * LIMITS.high) return `Trop haut : une forme monte à ${2 * LIMITS.high} m au plus.`;
      if (given && sunk(b) > Math.max(0, ...before.map(sunk)) + 0.002) return 'La forme libre descendrait sous le sol : remontez d’abord ses points les plus bas.';
      if (given && shortestOf(b) < Math.min(0.01, ...before.map(shortestOf)) - 1e-4) return 'Trop serré : deux sommets de la forme libre seraient au même endroit.';
    }
    if (!(riseOf(b) <= 30)) return 'Toit trop haut : 30 m au plus de l’égout au faîtage. Réduisez l’angle ou la hauteur du toit.';
    if (b.from < -LIMITS.low) return `Trop bas : un volume part à ${LIMITS.low} m sous le sol fini au plus.`;
    if (!(b.from <= LIMITS.high)) return `Trop haut : un volume part à ${LIMITS.high} m du sol au plus.`;
    if (!(Number.isInteger(b.levels) && b.levels >= 1 && b.levels <= MAX_LEVELS && b.floorH >= 2 && b.floorH <= 8)) return `Des étages de 2 à 8 m, ${MAX_LEVELS} au plus.`;
    if (rings.length - 1 > LIMITS.courtyards || rings.some((r) => r.length < 3 || r.length > LIMITS.corners)) return 'Forme trop compliquée pour être enregistrée.';
    if (!rings.every((r) => r.every((p) => Math.abs(p[0]) <= LIMITS.far && Math.abs(p[1]) <= LIMITS.far))) return `Trop loin : le dessin tient à moins de ${LIMITS.far / 1000} km de la parcelle.`;
  }
  return corners > LIMITS.all && corners > was.reduce((s, b) => s + ringsOf(b).reduce((n, r) => n + r.length, weight(b)), 0) ? 'Dessin trop compliqué pour être enregistré : trop d’angles.' : null;
}

const newId = (blocks: Block[]) => Math.max(0, ...blocks.map((b) => b.id)) + 1;
/** Do their boxes overlap? Most pairs do not: no need of the exact area. */
const boxes = new WeakMap<Pt[], [number, number, number, number]>();
const boxOf = (r: Pt[]) => {
  let b = boxes.get(r);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of r) b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)];
    boxes.set(r, b);
  }
  return b;
};
const apart = (a: Block, b: Block) => { const [p, q] = [boxOf(a.outline), boxOf(b.outline)]; return p[2] <= q[0] || q[2] <= p[0] || p[3] <= q[1] || q[3] <= p[1]; };
const overlap = (a: Block, b: Block) => !apart(a, b) && overlapArea(ringsOf(a), ringsOf(b)) > 0.05;
const swap = (blocks: Block[], id: number, ...by: Block[]) => blocks.flatMap((b) => (b.id === id ? by : [b]));

/**
 * Volumes that stand on the ground: those marked, and those at 0 (every drawing made before platforms). At 0 on the roof of a volume
 * that starts lower down the slope, one stands on that roof, not on the ground.
 */
export function grounded(blocks: Block[]): Set<number> {
  const lower = blocks.filter((b) => b.from < -NEAR && Math.abs(topOf(b)) <= NEAR);
  return new Set(blocks.filter((b) => b.ground || (!b.air && Math.abs(b.from) < 0.005 && !lower.some((o) => overlap(o, b)))).map((b) => b.id));
}
/** A piece that starts higher than the volume it is made from: no longer on the ground. */
export const aloft = <T extends Omit<Block, 'id'>>({ ground: _, fixed: __, air: ___, ...b }: T): Omit<T, 'ground' | 'fixed' | 'air'> => b;

/** Blocks standing on this one, and those standing on them. One on a platform of its own stands on nothing else. */
export function carriedBy(blocks: Block[], id: number): Set<number> {
  const found = new Set<number>();
  const queue = blocks.filter((b) => b.id === id);
  for (let b = queue.pop(); b; b = queue.pop()) {
    for (const o of blocks) {
      if (o.id === id || o.ground || found.has(o.id) || Math.abs(o.from - topOf(b)) > NEAR || !overlap(o, b)) continue;
      found.add(o.id);
      queue.push(o);
    }
  }
  return found;
}

/** Volumes whose roof this one stands on. */
export const restsOn = (blocks: Block[], b: Block): Block[] => (b.ground ? [] : blocks.filter((o) => o !== b && Math.abs(b.from - topOf(o)) <= NEAR && overlap(o, b)));
/** Volumes on the ground that have one level between them: those of a group, and those that carry the same volume, which cannot stand on two levels. */
export function footings(blocks: Block[]): number[][] {
  const on = [...grounded(blocks)];
  const of = new Map(on.map((i) => [i, i]));
  const root = (i: number): number => (of.get(i) === i ? i : root(of.get(i)!));
  const first = new Map<string, number>();
  for (const i of on) for (const key of [...(byId(blocks, i)!.group === undefined ? [] : [`g${byId(blocks, i)!.group}`]), ...[...carriedBy(blocks, i)].map((c) => `c${c}`)]) {
    const f = first.get(key);
    if (f === undefined) first.set(key, i); else of.set(root(i), root(f));
  }
  const sets = new Map<number, number[]>();
  for (const i of on) sets.set(root(i), [...(sets.get(root(i)) ?? []), i]);
  return [...sets.values()];
}

/** The level each volume stands on, from ±0,00: its own platform, or the lowest that carries it. Those in the air are not there. */
export function standsAt(blocks: Block[]): Map<number, number> {
  const at = new Map<number, number>();
  const on = grounded(blocks);
  for (const b of blocks) if (on.has(b.id)) for (const i of [b.id, ...carriedBy(blocks, b.id)]) at.set(i, Math.min(at.get(i) ?? Infinity, b.from));
  return at;
}
const feet = (blocks: Block[]): number[] => { const on = grounded(blocks); return blocks.filter((b) => on.has(b.id)).map((b) => b.from); };
/** The lowest platform, from ±0,00: heights of the project are counted from there. 0 with a single level. */
export const lowOf = (blocks: Block[]): number => { const z = blocks.some((b) => b.ground) ? feet(blocks) : []; return z.length ? Math.min(...z) : 0; };
/** Platforms at different levels. */
export const uneven = (blocks: Block[]): boolean => { const z = blocks.some((b) => b.ground) ? feet(blocks) : []; return z.length > 1 && Math.max(...z) - Math.min(...z) > 0.005; };
/** From ±0,00, as on an architect's drawing: « +2,45 », « −0,55 », « ±0,00 ». */
export const signedLevel = (v: number): string => `${Math.abs(v) < 0.005 ? '±' : v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function addBlock(blocks: Block[], outline: Pt[], from = 0, floorH = 3, levels = 1): { blocks: Block[]; id: number } {
  const id = newId(blocks);
  return { blocks: [...blocks, { id, outline, holes: [], from: mm(from), levels, floorH }], id };
}

/** Changes levels or floor height; what stands on the block follows its roof. */
export function resize(blocks: Block[], id: number, patch: { levels?: number; floorH?: number }): Block[] | null {
  const b = byId(blocks, id);
  if (!b) return null;
  const next = { ...b, ...patch };
  if (!Number.isInteger(next.levels) || next.levels < 1 || next.levels > MAX_LEVELS || !(next.floorH >= 2 && next.floorH <= 8)) return null;
  const up = topOf(next) - topOf(b);
  const carried = carriedBy(blocks, id);
  return blocks.map((o) => (o.id === id ? next : carried.has(o.id) ? { ...o, from: mm(o.from + up) } : o));
}

const raised = (b: Block, floors: number): Block => (floors ? aloft(b) : b);

/** Removes a shape from the floors lying entirely between two heights. */
export function carve(blocks: Block[], shape: Pt[][], bottom: number, top: number): Block[] {
  let out: Block[] = [];
  let id = newId(blocks);
  for (const b of blocks) {
    const cut = Array.from({ length: b.levels }, (_, k) => k).filter((k) => b.from + k * b.floorH >= bottom - NEAR && b.from + (k + 1) * b.floorH <= top + NEAR);
    if (!cut.length || overlapArea(ringsOf(b), shape) < 0.05) {
      out.push(b);
      continue;
    }
    const pieces = subtract(ringsOf(b), shape);
    const own = torn(b);
    const [k0, k1] = [cut[0], cut[cut.length - 1] + 1];
    const parts: Omit<Block, 'id'>[] = [
      ...(k0 > 0 ? [{ ...bare(b), levels: k0 }] : []),
      ...pieces.map((p) => ({ ...raised(k1 < b.levels ? bare(own) : own, k0), ...p, from: mm(b.from + k0 * b.floorH), levels: k1 - k0, floorH: b.floorH })),
      ...(k1 < b.levels ? [{ ...aloft(b), from: mm(b.from + k1 * b.floorH), levels: b.levels - k1 }] : []),
    ];
    out = out.concat(parts.map((p, i) => ({ ...p, id: i ? id++ : b.id })));
  }
  return out;
}

/**
 * Push/pull a roof by `d` metres, in whole floors. Up: more levels. Down: fewer,
 * and once below its own base, a block drawn on a roof digs into what is under it.
 */
export function pullTop(blocks: Block[], id: number, d: number): Block[] {
  const b = byId(blocks, id);
  if (!b) return blocks;
  const goal = topOf(b) + d;
  const hosts = b.ground ? [] : blocks.filter((o) => o.id !== id && Math.abs(topOf(o) - b.from) < NEAR && overlap(o, b));
  if (hosts.length && !carriedBy(blocks, id).size) {
    const h = hosts[0].floorH;
    const n = Math.round((b.from - goal) / h);
    if (n >= 1) return carve(blocks.filter((o) => o.id !== id), ringsOf(b), b.from - n * h, b.from);
  }
  const levels = Math.min(MAX_LEVELS, Math.max(1, Math.round((goal - b.from) / b.floorH)));
  return levels === b.levels ? blocks : resize(blocks, id, { levels })!;
}

/** Makes one floor a block of its own, which keeps the id. */
export function isolate(blocks: Block[], id: number, level: number): Block[] {
  const b = byId(blocks, id);
  if (!b || b.levels === 1 || level < 0 || level >= b.levels) return blocks;
  const next = newId(blocks);
  const parts: Block[] = [];
  if (level > 0) parts.push({ ...bare(b), id: next, levels: level });
  parts.push({ ...raised(level < b.levels - 1 ? bare(b) : b, level), from: mm(b.from + level * b.floorH), levels: 1 });
  if (level < b.levels - 1) parts.push({ ...aloft(b), id: next + 1, from: mm(b.from + (level + 1) * b.floorH), levels: b.levels - level - 1 });
  return swap(blocks, id, ...parts);
}

/** Push/pull a wall of a whole block, or of one floor only. */
export function pushWall(blocks: Block[], id: number, ring: number, wall: number, d: number, level: number | null = null): Block[] | null {
  if (!d) return blocks;
  const b = byId(blocks, id);
  const r = b && ringsOf(b)[ring];
  const moved = r && wall < r.length ? moveWall(r, wall, d) : null;
  return moved && setRing(level === null ? blocks : isolate(blocks, id, level), id, ring, moved);
}

export function setRing(blocks: Block[], id: number, ring: number, r: Pt[]): Block[] | null {
  const b = byId(blocks, id);
  if (!b) return null;
  const rings = ringsOf(b).map((q, k) => (k === ring ? r : q));
  const [outline, ...holes] = rings;
  if (rings.some((q, i) => rings.some((o, j) => j > i && ringsCross(q, o))) || holes.some((h) => !h.every((p) => inside(p, outline)))) return null;
  return swap(blocks, id, { ...b, outline, holes });
}

/** Moves a block and everything standing on it. */
export function shift(blocks: Block[], id: number, dx: number, dy: number): Block[] {
  const moving = carriedBy(blocks, id).add(id);
  return blocks.map((b) => (moving.has(b.id) ? { ...b, outline: translate(b.outline, dx, dy), holes: b.holes.map((h) => translate(h, dx, dy)) } : b));
}

/** Removes a block; what stood on it comes down, onto its platform when it had one. */
export function remove(blocks: Block[], id: number): Block[] {
  const b = byId(blocks, id);
  if (!b) return blocks;
  const carried = carriedBy(blocks, id);
  return blocks.filter((o) => o.id !== id).map((o) => {
    if (!carried.has(o.id)) return o;
    const from = mm(o.from - b.levels * b.floorH);
    return b.ground && Math.abs(from - b.from) < NEAR ? { ...aloft(o), from, ground: true as const } : { ...o, from };
  });
}

/**
 * With one platform, every volume on the ground has the mark, those at 0 too: a neighbour whose roof comes to that height must not
 * carry them away. The same list when there is nothing to write.
 */
function withMarks(blocks: Block[]): Block[] {
  if (!blocks.some((b) => b.ground)) return blocks;
  const on = grounded(blocks);
  return blocks.every((b) => b.ground || !on.has(b.id)) ? blocks : blocks.map((b) => (on.has(b.id) && !b.ground ? { ...b, ground: true as const } : b));
}
/** After each change. A volume that something stands on is flat: its slope goes when another is drawn or put on it. */
export function settle(all: Block[]): Block[] {
  const blocks = withMarks(all);
  const under = (b: Block) => !!b.roof && blocks.some((o) => o !== b && !o.ground && Math.abs(o.from - topOf(b)) < NEAR && overlap(o, b));
  return blocks.some(under) ? blocks.map((b) => (under(b) ? bare(b) : b)) : blocks;
}

/**
 * A drag is recomputed from the volumes as they were when it began. Meanwhile something else may have changed
 * another volume (the assistant, the other view): the drag only brings what is its own, and leaves the rest as it is now.
 */
export function ownChange(start: Block[]): ((now: Block[], next: Block[]) => { blocks: Block[]; mixed: boolean }) & { /** What the model made of the last answer: volumes its level rule put elsewhere were moved by nobody else. */ took(now: Block[]): void; /** The model did not take the last answer: the drawing is as it was. */ refused(): void } {
  /** Volumes this drag has changed, made or removed, at any moment. */
  const own = new Set<number>();
  /** Removed by someone else while the drag went on: they do not come back. */
  const lost = new Set<number>();
  /** What this drag last left in the drawing. */
  let left = start;
  let kept0 = start;
  /** A volume made by the drag may find its number taken. */
  const renamed = new Map<number, number>();
  const ruled = new WeakSet<Block>();
  const change = (now: Block[], next: Block[]) => {
    kept0 = left;
    for (const b of left) if (!byId(now, b.id)) lost.add(b.id);
    for (const b of start) if (byId(next, b.id) !== b) own.add(b.id);
    for (const b of next) {
      if (byId(start, b.id) || own.has(b.id) || renamed.has(b.id)) continue;
      if (byId(now, b.id)) renamed.set(b.id, Math.max(newId(now), newId(next)));
      else own.add(b.id);
    }
    const mine = next.map((b) => (renamed.has(b.id) ? { ...b, id: renamed.get(b.id)! } : b)).filter((b) => !lost.has(b.id));
    for (const id of renamed.values()) own.add(id);
    const others = now.filter((b) => !own.has(b.id));
    const mixed = lost.size > 0 || others.some((b) => byId(mine, b.id) !== b && !(ruled.has(b) && byId(mine, b.id))) || mine.some((b) => !own.has(b.id) && !byId(now, b.id));
    if (!mixed) return { blocks: left = mine, mixed };
    const kept = mine.filter((b) => own.has(b.id));
    left = [...now.filter((b) => !own.has(b.id) || byId(kept, b.id)).map((b) => (own.has(b.id) ? byId(kept, b.id)! : b)), ...kept.filter((b) => !byId(now, b.id))];
    return { blocks: left, mixed };
  };
  return Object.assign(change, {
    took(now: Block[]) { for (const b of now) if (byId(left, b.id) !== b) ruled.add(b); },
    refused() { left = kept0; },
  });
}

export interface Floor {
  /** "RDC", "R+1"… or a height when the volumes' floors do not line up. */
  name: string;
  /** The same without « (RDC du volume 1) »: for a floor of one volume, which is not the ground floor of another. */
  plain: string;
  z: number;
  top: number;
  rings: Pt[][];
  /** m², a part drawn twice counted once. */
  area: number;
}

export function floorsOf(blocks: Block[]): Floor[] {
  const at = new Map<number, { top: number; rings: Pt[][] }>();
  for (const b of blocks) {
    for (let k = 0; k < b.levels; k++) {
      const z = Math.round((b.from + k * b.floorH) * 100) / 100;
      const own = floorRings(b, k);
      // Above the shape there is no floor. Where it only leaves a gap, the floor stays, of 0 m²: the names of the others hold.
      if (!own.length && z >= (peakOf(b) ?? Infinity) - 0.011) continue;
      const f = at.get(z) ?? { top: -Infinity, rings: [] };
      at.set(z, { top: Math.max(f.top, mm(z + b.floorH)), rings: [...f.rings, ...own] });
    }
  }
  const list = [...at].sort((a, b) => a[0] - b[0]);
  // From the platform when there is one level; with several, « R+1 » of one is not that of the other: each floor by its height.
  const several = uneven(blocks);
  const low = lowOf(blocks);
  const aligned = !several && list.every(([z], i) => (i ? Math.abs(list[i - 1][1].top - z) < NEAR : Math.abs(z - low) < NEAR));
  const on = several ? grounded(blocks) : new Set<number>();
  const first = (z: number): string => {
    const own = blocks.flatMap((b, i) => (on.has(b.id) && Math.abs(b.from - z) < 0.006 ? [i + 1] : []));
    return !own.length ? '' : own.length > 1 ? ` (RDC des volumes ${own.slice(0, -1).join(', ')} et ${own[own.length - 1]})` : ` (RDC du volume ${own[0]})`;
  };
  return list.map(([z, f], i) => {
    const plain = !aligned ? `${several || z < 0 ? signedLevel(z) : `+${z.toFixed(2).replace('.', ',')}`} m` : i ? `R+${i}` : 'RDC';
    return { name: plain + first(z), plain, z, top: f.top, rings: f.rings, area: f.rings.length ? unionArea(f.rings) : 0 };
  });
}

/**
 * What a setback is tested on: each storey, and for a free shape everything it builds from its lowest to its highest point, in slices
 * one storey high. The last slice stops at the real top.
 */
export function slabsOf(blocks: Block[]): Pick<Floor, 'name' | 'z' | 'top' | 'rings'>[] {
  const floors = floorsOf(blocks);
  if (!blocks.some((b) => b.shape)) return floors;
  const names = new Map(floors.map((f) => [f.z, f.name]));
  const at = new Map<number, { top: number; rings: Pt[][] }>();
  for (const b of blocks) {
    const [low, high] = b.shape ? [lowestOf(b), summitOf(b)] : [b.from, topOf(b)];
    const last = Math.max(Math.ceil((high - b.from) / b.floorH - 1e-4), Math.floor((low - b.from) / b.floorH + 1e-4) + 1) - 1;
    for (let k = Math.floor((low - b.from) / b.floorH + 1e-4); k <= last; k++) {
      const [z0, z1] = [b.from + k * b.floorH, k === last ? high : b.from + (k + 1) * b.floorH];
      const rings = slabRings(b, z0, k === last ? Infinity : z1);
      if (!rings.length) continue;
      const z = Math.round(z0 * 100) / 100;
      const f = at.get(z) ?? { top: -Infinity, rings: [] };
      at.set(z, { top: Math.max(f.top, mm(z1)), rings: [...f.rings, ...rings] });
    }
  }
  return [...at].sort((a, b) => a[0] - b[0]).map(([z, f]) => ({ name: names.get(z) ?? `${signedLevel(z)} m`, z, ...f }));
}

/** Two volumes run through each other with floors at different heights: summed floor areas then count the shared part twice. */
export function tangled(blocks: Block[]): boolean {
  const lines = (b: Block) => Array.from({ length: b.levels }, (_, k) => b.from + k * b.floorH);
  return blocks.some((a, i) => blocks.slice(i + 1).some((b) => {
    if (Math.min(topOf(a), topOf(b)) - Math.max(a.from, b.from) < NEAR || !overlap(a, b)) return false;
    const [za, zb] = [lines(a), lines(b)];
    const shared = (zs: number[], o: Block, others: number[]) => zs.filter((z) => z > o.from - NEAR && z < topOf(o) - NEAR).every((z) => others.some((q) => Math.abs(q - z) < NEAR));
    return Math.abs(a.floorH - b.floorH) > 0.001 || !shared(za, b, zb) || !shared(zb, a, za);
  }));
}

export const outsideOf = (blocks: Block[], region: Pt[][]): number => (blocks.length ? areaOutsideAll(allRings(blocks), region) : 0);
export const coverOf = (blocks: Block[]): number => (blocks.length ? unionArea(allRings(blocks)) : 0);
