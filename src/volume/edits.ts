/**
 * Edits of one or several volumes: move, copy, turn, stretch, cut, join, hollow, set back, line up.
 * Pure: new volumes, or null (or the reason, in words) when impossible. Volumes stay upright stacks of
 * identical floors: nothing here needs a solid modeller, and nothing pretends to be one.
 */

import { carriedBays } from './bays';
import { EndType, JoinType, inflatePathsD } from 'clipper2-ts';
import { carriedPitch } from './pitch';
import { SHAPE_KEPT, mirrored, torn } from './shaped';
import { LIMITS, MAX_LEVELS, aloft, byId, carriedBy, carve, footings, grounded, pushWall, resize, ringsOf, setRing, topOf, type Block } from './blocks';
import { ccw, signedArea, type Pt } from './frame';
import { evened } from './terrain/stages';
import { edge, overlapArea, soundRing, subtract, toSegment, translate } from './shape';

const NEAR = 0.02;
const mm = (v: number) => Math.round(v * 1000) / 1000;
export const nextId = (blocks: Block[]) => Math.max(0, ...blocks.map((b) => b.id)) + 1;
const dot = (p: Pt, u: Pt) => p[0] * u[0] + p[1] * u[1];
export const leftOf = (u: Pt): Pt => [-u[1], u[0]];

/** Volumes that move together: those named, and what stands on them. */
export function withCarried(blocks: Block[], ids: number[]): Set<number> {
  const all = new Set(ids.filter((i) => byId(blocks, i)));
  for (const id of [...all]) for (const c of carriedBy(blocks, id)) all.add(c);
  return all;
}

/** Those of the same groups come along. */
export function withGroups(blocks: Block[], ids: number[]): number[] {
  const groups = new Set(ids.flatMap((i) => byId(blocks, i)?.group ?? []));
  return [...ids, ...blocks.filter((b) => !ids.includes(b.id) && b.group !== undefined && groups.has(b.group)).map((b) => b.id)];
}

const rebuilt = (b: Block, f: (p: Pt) => Pt, flips = false): Block => {
  const turn = (r: Pt[]) => { const q = r.map(f); return flips ? q.reverse() : q; };
  const next = { ...b, outline: turn(b.outline), holes: b.holes.map(turn), ...(b.roof ? { roof: carriedPitch(b.roof, f) } : {}) };
  return carriedBays(b, flips ? mirrored(b, next, f) : next, f);
};

/**
 * How far these volumes can go down (0 or less): basements are not drawn. To ±0,00, or to the lowest volume when one is lower
 * down the slope; a volume that has a platform takes it along.
 */
/** Up or down, with several platforms: those that share a level with one of them come along, or what they carry would stand on two. */
const together = (blocks: Block[], ids: number[]): number[] => (blocks.some((b) => b.ground) ? [...new Set([...ids, ...footings(blocks).filter((u) => { const m = withCarried(blocks, ids); return u.some((i) => m.has(i)); }).flat()])] : ids);
export function lowering(blocks: Block[], ids: number[]): number {
  const moving = withCarried(blocks, together(blocks, ids));
  const mine = blocks.filter((b) => moving.has(b.id));
  const stepped = blocks.some((b) => b.ground);
  const ground = grounded(blocks);
  const taken = stepped ? withCarried(blocks, mine.filter((b) => ground.has(b.id)).map((b) => b.id)) : new Set<number>();
  const floor = Math.min(0, ...blocks.map((b) => b.from));
  return Math.min(0, Math.max(...mine.map((b) => (taken.has(b.id) ? -LIMITS.low : floor) - b.from)));
}

/** With several platforms, a volume on the ground stays on it when it is lifted or lowered: its platform comes along. */
export function moveBy(blocks: Block[], ids: number[], dx: number, dy: number, dz = 0): Block[] {
  const moving = withCarried(blocks, dz && !dx && !dy ? together(blocks, ids) : ids);
  const up = Math.max(lowering(blocks, ids), dz);
  const ground = up && blocks.some((b) => b.ground) ? grounded(blocks) : null;
  return blocks.map((b) => (moving.has(b.id) ? { ...b, ...(ground?.has(b.id) ? { ground: true as const } : {}), outline: translate(b.outline, dx, dy), holes: b.holes.map((h) => translate(h, dx, dy)), from: mm(b.from + up) } : b));
}

/** Copies in place, with what stands on them; `ids` are the copies of those asked for. */
export function copyOf(blocks: Block[], ids: number[]): { blocks: Block[]; ids: number[]; all: number[] } {
  const moving = withCarried(blocks, ids);
  let id = nextId(blocks);
  let group = Math.max(0, ...blocks.map((b) => b.group ?? 0)) + 1;
  const groups = new Map<number, number>();
  const made = new Map<number, Block>();
  for (const b of blocks) {
    if (!moving.has(b.id)) continue;
    if (b.group !== undefined && !groups.has(b.group)) groups.set(b.group, group++);
    made.set(b.id, { ...b, id: id++, ...(b.group === undefined ? {} : { group: groups.get(b.group)! }) });
  }
  return { blocks: [...blocks, ...made.values()], ids: ids.flatMap((i) => made.get(i)?.id ?? []), all: [...made.values()].map((b) => b.id) };
}

export const spin = (deg: number, [cx, cy]: Pt) => {
  const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return ([x, y]: Pt): Pt => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};
/** Counter-clockwise, in degrees. */
export function turn(blocks: Block[], ids: number[], pivot: Pt, deg: number): Block[] {
  const moving = withCarried(blocks, ids);
  const f = spin(deg, pivot);
  return blocks.map((b) => (moving.has(b.id) ? rebuilt(b, f) : b));
}

/** Stretches along `u` and across it, from the pivot. */
export function stretch(blocks: Block[], ids: number[], pivot: Pt, u: Pt, along: number, across: number): Block[] | null {
  if (!(along > 0.01 && across > 0.01)) return null;
  const v = leftOf(u);
  const moving = withCarried(blocks, ids);
  let ok = true;
  const out = blocks.map((b) => {
    if (!moving.has(b.id)) return b;
    const n = rebuilt(b, (p) => {
      const d: Pt = [p[0] - pivot[0], p[1] - pivot[1]];
      const [s, t] = [dot(d, u) * along, dot(d, v) * across];
      return [pivot[0] + s * u[0] + t * v[0], pivot[1] + s * u[1] + t * v[1]];
    });
    ok &&= ringsOf(n).every((r, k) => soundRing(r, ringsOf(b)[k]));
    return n;
  });
  return ok ? out : null;
}

export function mirror(blocks: Block[], ids: number[], pivot: Pt, axis: Pt, copy: boolean): { blocks: Block[]; ids: number[] } {
  const from = copy ? copyOf(blocks, ids) : { blocks, ids };
  const moving = withCarried(from.blocks, from.ids);
  const n = leftOf(axis);
  return {
    ids: from.ids,
    blocks: from.blocks.map((b) => (moving.has(b.id) ? rebuilt(b, (p) => {
      const d = 2 * ((p[0] - pivot[0]) * n[0] + (p[1] - pivot[1]) * n[1]);
      return [p[0] - d * n[0], p[1] - d * n[1]];
    }, true) : b)),
  };
}

/** An exact height: whole floors, whose height is adjusted (2 to 8 m each). */
export function setHeight(blocks: Block[], id: number, h: number): Block[] | null {
  const b = byId(blocks, id);
  if (!b || !(h >= 2)) return null;
  const n = Math.max(1, Math.min(MAX_LEVELS, Math.round(h / b.floorH)));
  for (const levels of [n, n - 1, n + 1]) {
    const floorH = h / levels;
    if (levels >= 1 && levels <= MAX_LEVELS && floorH >= 2 && floorH <= 8) return resize(blocks, id, { levels, floorH });
  }
  return null;
}

export function moveCorner(blocks: Block[], id: number, ring: number, corner: number, to: Pt): Block[] | null {
  const r = byId(blocks, id) && ringsOf(byId(blocks, id)!)[ring];
  if (!r || corner >= r.length) return null;
  const next = r.map((p, i) => (i === corner ? to : p));
  return soundRing(next, r) ? setRing(blocks, id, ring, next) : null;
}

/** Turns one wall about its middle; the walls beside it are made longer or shorter. */
export function bendWall(blocks: Block[], id: number, ring: number, wall: number, deg: number): Block[] | null {
  const r = byId(blocks, id) && ringsOf(byId(blocks, id)!)[ring];
  if (!r || wall >= r.length) return null;
  const n = r.length;
  const e = edge(r, wall);
  const mid: Pt = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2];
  const dir = spin(deg, [0, 0])(e.dir);
  const cross = (p: Pt, u: Pt): Pt | null => {
    const det = u[0] * dir[1] - u[1] * dir[0];
    if (Math.abs(det) < 0.05) return null;
    const t = ((mid[0] - p[0]) * dir[1] - (mid[1] - p[1]) * dir[0]) / det;
    return [p[0] + t * u[0], p[1] + t * u[1]];
  };
  const [before, after] = [edge(r, (wall + n - 1) % n), edge(r, (wall + 1) % n)];
  const [a, b] = [cross(before.a, before.dir), cross(after.a, after.dir)];
  if (!a || !b) return null;
  const next = r.map((p, i): Pt => (i === wall ? a : i === (wall + 1) % n ? b : p));
  const same = [(wall + n - 1) % n, wall, (wall + 1) % n].every((k) => dot(edge(next, k).dir, edge(r, k).dir) > 0);
  return same && soundRing(next, r) ? setRing(blocks, id, ring, next) : null;
}

// --- cutting and joining -----------------------------------------------------

/** Cuts along the straight line through two points, drawn on as far as the volumes go. */
export function split(blocks: Block[], ids: number[], a: Pt, b: Pt): { blocks: Block[]; ids: number[] } | null {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len < 0.05) return null;
  const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  const n = leftOf(u);
  const at = (s: number, t: number): Pt => [a[0] + s * u[0] + t * n[0], a[1] + s * u[1] + t * n[1]];
  const FAR = 2000;
  const sides = [ccw([at(-FAR, 0), at(FAR, 0), at(FAR, FAR), at(-FAR, FAR)]), ccw([at(-FAR, 0), at(FAR, 0), at(FAR, -FAR), at(-FAR, -FAR)])];
  let id = nextId(blocks);
  const made: number[] = [];
  let cut = false;
  const out = blocks.flatMap((k) => {
    if (!ids.includes(k.id)) return [k];
    const [one, two] = sides.map((s) => subtract(ringsOf(k), [s]));
    if (!one.length || !two.length) { made.push(k.id); return [k]; }
    cut = true;
    return [...one, ...two].map((p, i) => {
      const own = i ? id++ : k.id;
      made.push(own);
      return { ...torn(k), ...p, id: own };
    });
  });
  return cut ? { blocks: out, ids: made } : null;
}

const sameShape = (a: Pt[][], b: Pt[][]) => {
  const area = (r: Pt[][]) => Math.abs(r.reduce((s, q) => s + signedArea(q), 0));
  const [x, y, both] = [area(a), area(b), overlapArea(a, b)];
  return Math.abs(x - both) < 0.05 && Math.abs(y - both) < 0.05;
};

/** One volume where several touch or overlap, floor by floor. Their floors must fall at the same heights. */
export function unite(blocks: Block[], ids: number[]): { blocks: Block[]; ids: number[] } | string {
  const list = ids.flatMap((i) => byId(blocks, i) ?? []);
  if (list.length < 2) return 'Choisissez au moins deux volumes.';
  if (list.some((b) => b.shape)) return SHAPE_KEPT;
  const { floorH, from } = list[0];
  // A piece could otherwise rest half on the ground, half on a volume.
  const ground = grounded(blocks);
  const feet = list.filter((b) => ground.has(b.id));
  const marked = list.some((b) => b.ground);
  const foot = feet[0]?.from ?? 0;
  if ((marked || blocks.some((b) => b.ground)) && feet.length && (feet.some((b) => Math.abs(b.from - foot) > NEAR) || list.some((b) => !ground.has(b.id) && b.from < foot + NEAR))) {
    return 'Ces volumes ne posent pas au même niveau. Mettez-les sur la même plateforme.';
  }
  if (list.some((b) => Math.abs(b.floorH - floorH) > 0.001 || Math.abs((b.from - from) / floorH - Math.round((b.from - from) / floorH)) * floorH > NEAR)) {
    return 'Les étages de ces volumes ne tombent pas aux mêmes hauteurs. Donnez-leur la même hauteur d’étage.';
  }
  const cuts = [...new Set(list.flatMap((b) => [b.from, topOf(b)]).map(mm))].sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > NEAR);
  let parts: Omit<Block, 'id'>[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [z0, z1] = [cuts[i], cuts[i + 1]];
    const here = list.filter((b) => b.from < z0 + NEAR && topOf(b) > z1 - NEAR);
    for (const p of here.length ? subtract(here.flatMap(ringsOf), []) : []) {
      const levels = Math.round((z1 - z0) / floorH);
      const under = parts.find((q) => Math.abs(q.from + q.levels * q.floorH - z0) < NEAR && q.levels + levels <= MAX_LEVELS && sameShape([q.outline, ...q.holes], [p.outline, ...p.holes]));
      if (under) parts = parts.map((q) => (q === under ? { ...q, levels: q.levels + levels } : q));
      else parts.push({ ...p, from: z0, levels, floorH });
    }
  }
  const volume = (l: Omit<Block, 'id'>[]) => l.reduce((s, b) => s + b.levels * [b.outline, ...b.holes].reduce((a, r) => a + signedArea(r), 0), 0);
  const joined = parts.length < list.length || Math.abs(volume(parts) - volume(list)) > 0.05
    || list.some((b, i) => list.some((o, j) => j > i && touches(b, o)));
  if (!joined) return 'Ces volumes ne se touchent pas.';
  const free = nextId(blocks);
  const { group } = list[0];
  const kept = group !== undefined && list.every((b) => b.group === group) ? { group } : {};
  const low = Math.min(...parts.map((p) => p.from));
  const mark = (from: number): Partial<Block> => {
    if (marked && Math.abs(from - foot) < NEAR) return { ground: true, ...(feet.some((b) => b.fixed) && { fixed: true as const }) };
    return !feet.length && list.some((b) => b.air) && Math.abs(from - low) < NEAR ? { air: true } : {};
  };
  const made = parts.map((p, i): Block => ({ ...p, ...kept, ...mark(p.from), id: i < list.length ? list[i].id : free + i }));
  return { blocks: [...blocks.filter((b) => !ids.includes(b.id)), ...made], ids: made.map((b) => b.id) };
}
/** Share a piece of wall, on at least one common floor. */
function touches(a: Block, b: Block): boolean {
  if (Math.min(topOf(a), topOf(b)) - Math.max(a.from, b.from) < NEAR) return false;
  return subtract([...ringsOf(a), ...ringsOf(b)], []).length < 2;
}

/** The named volumes hollow out all the others they go through, then disappear. Whole floors only. */
export function dig(blocks: Block[], ids: number[]): Block[] | string {
  const tools = ids.flatMap((i) => byId(blocks, i) ?? []);
  const rest = blocks.filter((b) => !ids.includes(b.id));
  const hit = rest.filter((b) => tools.some((t) => Math.min(topOf(b), topOf(t)) - Math.max(b.from, t.from) > NEAR && overlapArea(ringsOf(b), ringsOf(t)) > 0.05));
  if (!hit.length) return 'Ce volume n’en traverse aucun autre.';
  if ([...tools, ...hit].some((b) => b.shape)) return SHAPE_KEPT;
  const out = tools.reduce((l, t) => carve(l, ringsOf(t), t.from, topOf(t)), rest);
  return out.every((b, i) => b === rest[i]) && out.length === rest.length ? 'Il ne couvre aucun étage entier de l’autre volume. Faites-le partir d’un plancher et monter d’au moins un étage.' : out;
}

// --- outlines ----------------------------------------------------------------

/** An outline moved outwards (or inwards, negative) by `d` on every side. Null when it vanishes or breaks up. */
export function offsetRing(r: Pt[], d: number): Pt[] | null {
  const got = subtract(inflatePathsD([r.map(([x, y]) => ({ x, y }))], d, JoinType.Miter, EndType.Polygon, 6, 4).map((p) => p.map(({ x, y }): Pt => [x, y])), []);
  return got.length === 1 && !got[0].holes.length && signedArea(got[0].outline) >= 1 ? got[0].outline : null;
}

export function offset(blocks: Block[], id: number, d: number): Block[] | null {
  const b = byId(blocks, id);
  const r = b && offsetRing(b.outline, d);
  return r ? setRing(blocks.map((o) => (o === b ? torn(o) : o)), id, 0, r) : null;
}

/** The upper floors stand back, on every outer side or on one wall only. */
export function setBack(blocks: Block[], id: number, floors: number, d: number, wall?: number): { blocks: Block[]; id: number } | null {
  const b = byId(blocks, id);
  if (!b || !(d > 0) || !Number.isInteger(floors) || floors < 1 || floors >= b.levels) return null;
  const up = nextId(blocks);
  const cut = blocks.flatMap((o): Block[] => (o !== b ? [o] : [
    { ...b, levels: b.levels - floors }, { ...aloft(b), id: up, from: mm(b.from + (b.levels - floors) * b.floorH), levels: floors }]));
  const next = wall === undefined ? offset(cut, up, -d) : pushWall(cut, up, 0, wall, -d);
  return next && { blocks: next, id: up };
}

/** An open courtyard that leaves `depth` metres of building all around. */
export function courtyard(blocks: Block[], id: number, depth: number): Block[] | null {
  const b = byId(blocks, id);
  const r = b && !b.holes.length && depth >= 1 ? offsetRing(b.outline, -depth) : null;
  return r && signedArea(r) >= 4 ? blocks.map((o) => (o.id === id ? { ...o, holes: [[...r].reverse()] } : o)) : null;
}

// --- several volumes ---------------------------------------------------------

/** `n` more copies, each one step further. */
export function array(blocks: Block[], ids: number[], dx: number, dy: number, n: number): { blocks: Block[]; ids: number[] } {
  let [now, all] = [blocks, [...ids]];
  for (let i = 1; i <= n; i++) {
    const c = copyOf(now, ids);
    now = moveBy(c.blocks, c.ids, dx * i, dy * i);
    all = all.concat(c.ids);
  }
  return { blocks: now, ids: all };
}

/** What lines up as one: a group, or a volume alone. */
function units(blocks: Block[], ids: number[]): number[][] {
  const by = new Map<string, number[]>();
  // One that already stands on another of the selection follows it.
  const carried = new Set(ids.flatMap((i) => [...carriedBy(blocks, i)]));
  for (const i of ids) {
    if (carried.has(i)) continue;
    const g = byId(blocks, i)?.group;
    const key = g === undefined ? `v${i}` : `g${g}`;
    by.set(key, [...(by.get(key) ?? []), i]);
  }
  return [...by.values()];
}
export function reachAlong(blocks: Block[], ids: number[], u: Pt): [number, number] {
  const at = blocks.filter((b) => ids.includes(b.id)).flatMap((b) => b.outline.map((p) => dot(p, u)));
  return [Math.min(...at), Math.max(...at)];
}

/** Lines the others up with the first one: their near ends (-1), middles (0) or far ends (1) along `u`. */
export function align(blocks: Block[], ids: number[], u: Pt, side: -1 | 0 | 1): Block[] | null {
  const [first, ...others] = units(blocks, ids);
  if (!first || !others.length) return null;
  const mark = (list: number[]) => { const [a, b] = reachAlong(blocks, list, u); return side < 0 ? a : side > 0 ? b : (a + b) / 2; };
  const goal = mark(first);
  return others.reduce((now, list) => { const d = goal - mark(list); return moveBy(now, list, d * u[0], d * u[1]); }, blocks);
}

/** The same gap between all, the two at the ends staying where they are. */
export function distribute(blocks: Block[], ids: number[], u: Pt): Block[] | null {
  const list = units(blocks, ids).map((l) => ({ l, at: reachAlong(blocks, l, u) })).sort((a, b) => a.at[0] + a.at[1] - b.at[0] - b.at[1]);
  if (list.length < 3) return null;
  const last = list[list.length - 1];
  const gap = (last.at[1] - list[0].at[0] - list.reduce((s, x) => s + x.at[1] - x.at[0], 0)) / (list.length - 1);
  let next = list[0].at[1] + gap;
  let now = blocks;
  for (const x of list.slice(1, -1)) {
    const d = next - x.at[0];
    now = moveBy(now, x.l, d * u[0], d * u[1]);
    next += x.at[1] - x.at[0] + gap;
  }
  return now;
}

/** Turns the volumes parallel to the nearest side of the parcel, and brings them to `gap` metres of it, inside. */
export function stick(blocks: Block[], ids: number[], parcel: Pt[], gap: number): { blocks: Block[]; side: number } | null {
  const mine = blocks.filter((b) => ids.includes(b.id));
  if (!mine.length) return null;
  const corners = mine.flatMap((b) => b.outline);
  let [side, best] = [-1, Infinity];
  parcel.forEach((_, i) => {
    const e = edge(parcel, i);
    if (e.len < 1) return;
    const d = Math.min(...corners.map((p) => toSegment(p, e.a, e.b)));
    if (d < best - 1e-6) [side, best] = [i, d];
  });
  if (side < 0) return null;
  const e = edge(parcel, side);
  const wall = mine.flatMap((b) => b.outline.map((_, i) => edge(b.outline, i))).reduce((a, b) => (dot(b.out, e.out) > dot(a.out, e.out) + 1e-6 ? b : a));
  const deg = (Math.atan2(e.dir[1], e.dir[0]) - Math.atan2(wall.dir[1], wall.dir[0])) * (180 / Math.PI);
  const turned = turn(blocks, ids, [(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2], ((deg + 540) % 360) - 180);
  const d = dot(e.a, e.out) - gap - reachAlong(turned, ids, e.out)[1];
  return { blocks: moveBy(turned, ids, d * e.out[0], d * e.out[1]), side };
}

export function setGroup(blocks: Block[], ids: number[], on: boolean): Block[] {
  const g = Math.max(0, ...blocks.map((b) => b.group ?? 0)) + 1;
  const next = blocks.map((b) => {
    if (!ids.includes(b.id)) return b;
    if (on) return { ...b, group: g };
    const { group: _, ...alone } = b;
    return alone;
  });
  // With several platforms, a group stands on one.
  return on ? evened(next) : next;
}
