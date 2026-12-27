/**
 * The building as stacked volumes. Each block is a set of identical floors: an
 * outline, its courtyards, a height to start from, and a number of levels.
 * Every edit is a pure function returning new blocks, or null when impossible,
 * so a drag can always be recomputed from where it started.
 */

import { signedArea, type Pt } from './frame';
import { areaOutsideAll, inside, moveWall, overlapArea, ringsCross, subtract, translate, unionArea } from './shape';

export interface Block {
  id: number;
  /** Counter-clockwise. */
  outline: Pt[];
  /** Courtyards and cuts, clockwise. */
  holes: Pt[][];
  /** Metres above the building's lowest floor. */
  from: number;
  levels: number;
  floorH: number;
}

export const MAX_LEVELS = 20;
const NEAR = 0.02;
const mm = (v: number) => Math.round(v * 1000) / 1000;

export const ringsOf = (b: Block): Pt[][] => [b.outline, ...b.holes];
export const topOf = (b: Block): number => mm(b.from + b.levels * b.floorH);
export const areaOf = (b: Block): number => ringsOf(b).reduce((s, r) => s + signedArea(r), 0);
export const allRings = (blocks: Block[]): Pt[][] => blocks.flatMap(ringsOf);
export const byId = (blocks: Block[], id: number): Block | undefined => blocks.find((b) => b.id === id);

const newId = (blocks: Block[]) => Math.max(0, ...blocks.map((b) => b.id)) + 1;
const overlap = (a: Block, b: Block) => overlapArea(ringsOf(a), ringsOf(b)) > 0.05;
const swap = (blocks: Block[], id: number, ...by: Block[]) => blocks.flatMap((b) => (b.id === id ? by : [b]));

/** Blocks standing on this one, and those standing on them. */
export function carriedBy(blocks: Block[], id: number): Set<number> {
  const found = new Set<number>();
  const queue = blocks.filter((b) => b.id === id);
  for (let b = queue.pop(); b; b = queue.pop()) {
    for (const o of blocks) {
      if (o.id === id || found.has(o.id) || Math.abs(o.from - topOf(b)) > NEAR || !overlap(o, b)) continue;
      found.add(o.id);
      queue.push(o);
    }
  }
  return found;
}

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
    const [k0, k1] = [cut[0], cut[cut.length - 1] + 1];
    const parts: Omit<Block, 'id'>[] = [
      ...(k0 > 0 ? [{ ...b, levels: k0 }] : []),
      ...pieces.map((p) => ({ ...p, from: mm(b.from + k0 * b.floorH), levels: k1 - k0, floorH: b.floorH })),
      ...(k1 < b.levels ? [{ ...b, from: mm(b.from + k1 * b.floorH), levels: b.levels - k1 }] : []),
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
  const hosts = blocks.filter((o) => o.id !== id && Math.abs(topOf(o) - b.from) < NEAR && overlap(o, b));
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
  if (level > 0) parts.push({ ...b, id: next, levels: level });
  parts.push({ ...b, from: mm(b.from + level * b.floorH), levels: 1 });
  if (level < b.levels - 1) parts.push({ ...b, id: next + 1, from: mm(b.from + (level + 1) * b.floorH), levels: b.levels - level - 1 });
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

/** Removes a block; what stood on it comes down. */
export function remove(blocks: Block[], id: number): Block[] {
  const b = byId(blocks, id);
  if (!b) return blocks;
  const carried = carriedBy(blocks, id);
  return blocks.filter((o) => o.id !== id).map((o) => (carried.has(o.id) ? { ...o, from: mm(o.from - b.levels * b.floorH) } : o));
}

/**
 * A drag is recomputed from the volumes as they were when it began. Meanwhile something else may have changed
 * another volume (the assistant, the other view): the drag only brings what is its own, and leaves the rest as it is now.
 */
export function ownChange(start: Block[]): (now: Block[], next: Block[]) => { blocks: Block[]; mixed: boolean } {
  /** Volumes this drag has changed, made or removed, at any moment. */
  const own = new Set<number>();
  const gone = new Set<number>();
  /** A volume made by the drag may find its number taken. */
  const renamed = new Map<number, number>();
  return (now, next) => {
    for (const b of start) if (byId(next, b.id) !== b) own.add(b.id);
    for (const b of next) {
      if (byId(start, b.id) || own.has(b.id) || renamed.has(b.id)) continue;
      if (byId(now, b.id)) renamed.set(b.id, Math.max(newId(now), newId(next)));
      else own.add(b.id);
    }
    const mine = next.map((b) => (renamed.has(b.id) ? { ...b, id: renamed.get(b.id)! } : b));
    for (const id of renamed.values()) own.add(id);
    const others = now.filter((b) => !own.has(b.id));
    const mixed = others.some((b) => byId(mine, b.id) !== b) || mine.some((b) => !own.has(b.id) && !byId(now, b.id));
    if (!mixed) {
      for (const b of start) if (!byId(mine, b.id)) gone.add(b.id);
      return { blocks: mine, mixed };
    }
    // Removed by someone else, not by this drag: it does not come back.
    const kept = mine.filter((b) => (own.has(b.id) ? byId(now, b.id) || gone.has(b.id) || !byId(start, b.id) : false));
    for (const b of start) if (!byId(mine, b.id)) gone.add(b.id);
    const order = [...now.filter((b) => !own.has(b.id) || byId(kept, b.id)).map((b) => (own.has(b.id) ? byId(kept, b.id)! : b)), ...kept.filter((b) => !byId(now, b.id))];
    return { blocks: order, mixed };
  };
}

export interface Floor {
  /** "RDC", "R+1"… or a height when the volumes' floors do not line up. */
  name: string;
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
      const f = at.get(z) ?? { top: 0, rings: [] };
      at.set(z, { top: Math.max(f.top, mm(z + b.floorH)), rings: [...f.rings, ...ringsOf(b)] });
    }
  }
  const list = [...at].sort((a, b) => a[0] - b[0]);
  const aligned = list.every(([z], i) => (i ? Math.abs(list[i - 1][1].top - z) < NEAR : Math.abs(z) < NEAR));
  return list.map(([z, f], i) => ({
    name: !aligned ? `+${z.toFixed(2).replace('.', ',')} m` : i ? `R+${i}` : 'RDC', z, top: f.top, rings: f.rings, area: unionArea(f.rings),
  }));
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
