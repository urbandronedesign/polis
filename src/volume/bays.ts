/**
 * Which walls have windows, and of which kind: said by the person, never guessed. Kept on the volume itself, so it follows its moves,
 * its copies and « Annuler ». A mark says where its wall is (way it looks, place from the middle of the volume), not its number: numbers
 * change with every corner. A mark whose wall cannot be told any more is no longer read, and the wall is to be marked again. Pure.
 */

import { topOf, type Block } from './blocks';
import { middle, normalOf, type P3 } from './forme/solid';
import { signedArea, type Pt } from './frame';
import { shapeOf } from './shaped';

export const BAYS = ['main', 'other', 'blind'] as const;
export type Bay = (typeof BAYS)[number];
export const BAY_NAMES: Record<Bay, { chip: string; said: string }> = {
  main: { chip: 'Baies de pièces principales', said: 'avec des baies de pièces principales' },
  other: { chip: 'Autres baies', said: 'avec d’autres baies' },
  blind: { chip: 'Sans baie', said: 'sans baie' },
};
export interface BayMark {
  /** Middle of the wall, from the middle of the outline and the foot of the volume. */
  at: P3;
  /** The way it looks, seen from above. */
  out: Pt;
  kind: Bay;
}
export interface Wall {
  /** Around the wall, z from ±0,00. The first ring is the outside one. */
  rings: P3[][];
  mid: P3;
  out: Pt;
  kind?: Bay;
}

/** Less upright than this, it is a roof. */
const ROOF = 0.9;
/** About 10°. */
const SAME = 0.985;
/** With several walls looking the same way, a mark is not carried further than this (m). */
const NEAR = 4;
const MAX = 2000;

function heart(r: Pt[]): Pt {
  const s = signedArea(r);
  if (Math.abs(s) < 1e-9) return r[0];
  const c = r.reduce(([x, y], p, i): Pt => { const q = r[(i + 1) % r.length]; const k = p[0] * q[1] - q[0] * p[1]; return [x + (p[0] + q[0]) * k, y + (p[1] + q[1]) * k]; }, [0, 0] as Pt);
  return [c[0] / (6 * s), c[1] / (6 * s)];
}
function bareWalls(b: Block): (Wall & { face: number })[] {
  const s = shapeOf(b);
  if (s) return s.f.flatMap((f, face) => {
    const n = normalOf(s.v, f[0]);
    const flat = Math.hypot(n[0], n[1]);
    if (Math.abs(n[2]) > ROOF || !flat) return [];
    const rings = f.map((r) => r.map((i) => s.v[i]));
    return [{ face, rings, mid: middle(rings[0]), out: [n[0] / flat, n[1] / flat] as Pt }];
  });
  const [z0, z1] = [b.from, topOf(b)];
  let face = -1;
  return [b.outline, ...b.holes].flatMap((r) => r.flatMap((p, i) => {
    face += 1;
    const q = r[(i + 1) % r.length];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l < 1e-6) return [];
    const ring: P3[] = [[...p, z0], [...q, z0], [...q, z1], [...p, z1]];
    return [{ face, rings: [ring], mid: middle(ring), out: [(q[1] - p[1]) / l, (p[0] - q[0]) / l] as Pt }];
  }));
}
const known = new WeakMap<Block, (Wall & { face: number })[]>();
/** Its walls. `face`: number of the wall, ring by ring, or of the face of a free shape. */
export function wallsOf(b: Block): (Wall & { face: number })[] {
  let all = known.get(b);
  if (all) return all;
  all = bareWalls(b);
  const c = b.bays?.length ? heart(b.outline) : [0, 0];
  for (const k of b.bays ?? []) {
    const same = all.filter((w) => w.out[0] * k.out[0] + w.out[1] * k.out[1] > SAME);
    // The height tells two faces of a free shape apart; a straight wall goes up and down with its floors.
    const off = (w: Wall) => Math.hypot(w.mid[0] - c[0] - k.at[0], w.mid[1] - c[1] - k.at[1], b.shape ? w.mid[2] - b.from - k.at[2] : 0);
    const best = same.sort((v, w) => off(v) - off(w))[0];
    if (best && (same.length === 1 || off(best) < NEAR)) best.kind = k.kind;
  }
  known.set(b, all);
  return all;
}

const mm = (v: number) => Math.round(v * 1000) / 1000 || 0;
/** Written anew from where the walls are now. */
function written(b: Block, kindOf: (w: Wall & { face: number }) => Bay | undefined): Block {
  const c = heart(b.outline);
  const bays = wallsOf(b).flatMap((w): BayMark[] => { const kind = kindOf(w); return kind ? [{ at: [mm(w.mid[0] - c[0]), mm(w.mid[1] - c[1]), mm(w.mid[2] - b.from)], out: [mm(w.out[0]), mm(w.out[1])], kind }] : []; });
  const { bays: _, ...rest } = b;
  return bays.length ? { ...rest, bays } : rest;
}
/** One wall; the same kind a second time takes it back. */
export const markWall = (blocks: Block[], id: number, face: number, kind: Bay): Block[] =>
  blocks.map((b) => (b.id === id ? written(b, (w) => (w.face !== face ? w.kind : w.kind === kind ? undefined : kind)) : b));
/** Every wall not marked yet; null: none is marked any more. */
export const markRest = (blocks: Block[], kind: Bay | null): Block[] => blocks.map((b) => written(b, (w) => (kind ? w.kind ?? kind : undefined)));

/** `next` is `b` turned, stretched or turned over by `f`: its marks go along. */
export function carriedBays(b: Block, next: Block, f: (p: Pt) => Pt): Block {
  if (!b.bays) return next;
  const [c, d] = [heart(b.outline), heart(next.outline)];
  return { ...next, bays: b.bays.map((k): BayMark => {
    // A wall is carried by its own line, not by the way it looks: stretched, the two are no longer square.
    const at: Pt = [c[0] + k.at[0], c[1] + k.at[1]];
    const [p, q, o] = [f(at), f([at[0] - k.out[1], at[1] + k.out[0]]), f([at[0] + k.out[0], at[1] + k.out[1]])];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const n: Pt = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
    const s = n[0] * (o[0] - p[0]) + n[1] * (o[1] - p[1]) < 0 ? -1 : 1;
    return { ...k, at: [mm(p[0] - d[0]), mm(p[1] - d[1]), k.at[2]], out: [mm(n[0] * s), mm(n[1] * s)] };
  }) };
}

/** As a file or the browser holds them; undefined when there is nothing that can be read. */
export function readBays(v: unknown): BayMark[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const ok = (l: unknown, n: number, max: number): boolean => Array.isArray(l) && l.length === n && l.every((x) => typeof x === 'number' && Math.abs(x) <= max);
  const list = v.slice(0, MAX).flatMap((k: Partial<BayMark> | null): BayMark[] => (k && ok(k.at, 3, 5000) && ok(k.out, 2, 1.01) && BAYS.includes(k.kind as Bay) ? [{ at: [...k.at!], out: [...k.out!], kind: k.kind! }] : []));
  return list.length ? list : undefined;
}
