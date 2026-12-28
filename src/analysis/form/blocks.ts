/**
 * The form of the blocks: what stands on them, how much, how it meets the street and the neighbours.
 * A block (îlot) is a group of cadastral parcels that touch; the streets, which have no parcel, part them. Everything is counted
 * on parcels only, never on the street: a "net" density. It describes what is there. It is neither a rule nor a capacity.
 * Pure.
 */

import { areaPathsD, EndType, FillRule, inflatePathsD, intersectD, JoinType, unionD, type PathsD } from 'clipper2-ts';
import type { MapBuilding } from '../../context/data';
import { signedArea, type Pt } from '../../volume/frame';
import { inside } from '../../volume/shape';
import type { Drawn as Cadastre, Plot } from './load';
import { createWalls, type Shape } from './walls';

/** Parcels closer than twice this belong together: sheets of the cadastre do not meet exactly. Under any lane. */
const JOIN = 0.3;
/** A wall this near the edge of the parcel stands on it: the two IGN sources differ by a metre or two. */
export const ON_LINE = 2;
/** Beyond the line and up to here: set back. */
export const SET_BACK = 12;
/** Metres for one storey, when too few buildings around tell it. */
const STOREY = 3;
/** Smaller buildings do not make a parcel "built". */
const SHED = 15;
/** Shared wall needed before two buildings count as joined (m). */
const JOINED = 3;

const toPaths = (rs: Pt[][]): PathsD => rs.map((r) => r.map(([x, y]) => ({ x, y })));
const fromPaths = (ps: PathsD): Pt[][] => ps.map((p) => p.map(({ x, y }): Pt => [x, y]));
export const areaOf = (s: Shape): number => Math.abs(signedArea(s.ring)) - s.holes.reduce((t, h) => t + Math.abs(signedArea(h)), 0);
const boxOf = (r: Pt[]): [number, number, number, number] => {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
  return [a, b, c, d];
};
const meet = (a: number[], b: number[]) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

const byHeight = (height: number, storey: number): number => Math.max(1, Math.round(height / storey));
/** Metres for one declared storey outside which the count and the height do not go together. */
export const LOW = 2;
export const HIGH = 6;
/**
 * Storeys of a building: declared to the tax office when known, else its height by the storey of the place. Null: neither is known.
 * `other`: what the height gives when the declared count cannot be believed as it is. Near rue Crébillon (Nantes) IGN says one
 * storey for shops 16 to 21 m high, and seven for 8 m. Neither is chosen: a covered market does have one level.
 */
export function storeysOf(b: Pick<MapBuilding, 'floors' | 'height'>, storey = STOREY): { n: number; declared: boolean; other?: number } | null {
  if (!b.floors || b.floors <= 0) return b.height ? { n: byHeight(b.height, storey), declared: false } : null;
  const each = b.height ? b.height / b.floors : null;
  return { n: b.floors, declared: true, ...(each !== null && (each < LOW || each > HIGH) ? { other: byHeight(b.height!, storey) } : {}) };
}

/**
 * Height of one storey here: median of height ÷ storeys where both are known. Old streets have high rooms: on 27 December 2026 it
 * gave 2.9 m around rue Sedaine (Paris) and 3.2 to 3.3 m in the middle of Nantes.
 */
export function storeyHere(buildings: Pick<MapBuilding, 'floors' | 'height'>[]): { m: number; from: number } {
  const all = buildings.flatMap((b) => (b.floors && b.height && b.height / b.floors >= LOW && b.height / b.floors <= HIGH ? [b.height / b.floors] : [])).sort((a, b) => a - b);
  return all.length >= 30 ? { m: Math.min(4, Math.max(2.5, all[all.length >> 1])), from: all.length } : { m: STOREY, from: 0 };
}

export interface Figures {
  /** Ground of its parcels, m². */
  area: number;
  cover: number;
  /** m² of floors, outside walls included. Buildings of unknown height are not in it: see `unknown`. */
  floors: number;
  /** The same counted from heights alone: tells how much the way of counting matters. */
  byHeight: number;
  /** Floors with the smaller, then the larger, of the two counts where declared storeys and height do not go together. */
  low: number;
  high: number;
}
/** The two counts are too far apart for one figure: a tenth of the floors, and more than what a point of the chart hides. */
export const doubtful = (f: Figures): boolean => (f.high - f.low) / f.area > 0.15 && f.high - f.low > 0.1 * f.high;
/** Above this share of the ground cover without height nor storeys, floors are a minimum. */
export const GAPS = 0.1;
export const partial = (b: Pick<Block, 'unknown'>): boolean => b.unknown > GAPS;
export interface Block extends Shape {
  id: number;
  /** m from the parcel studied; 0 for its own block. */
  away: number;
  own: boolean;
  /** Cut by the edge of the ground loaded: no figure. */
  cut: boolean;
  /** Where its number is written. */
  middle: Pt;
  now: Figures;
  /** Buildings whose declared storeys do not go with their height. */
  odd: number;
  /** Share of the ground covered by the buildings of the cadastre: without, then with its light ones. Null: not received. */
  cadastre: [number, number] | null;
  /** Share of the floor area read from declared storeys. */
  declared: number;
  /** Share of the ground cover whose storeys are unknown. */
  unknown: number;
  plots: { count: number; median: number; min: number; max: number };
  /** Shares of the edge on the street: wall on the line, set back, none. */
  front: { on: number; back: number; none: number; length: number };
  /** Built parcels: joined to buildings on two sides or more, on one, on none. */
  sides: { two: number; one: number; none: number };
  /** Limits between parcels of the block: built on both sides, on one, on none (m). */
  limits: { both: number; one: number; none: number };
}

/** Points of difference between BD TOPO and the cadastre above which the ground covered is not to be relied on. */
export const APART = 0.1;
/** BD TOPO and the cadastre do not agree on the ground covered. Light buildings may be in or out: only what lies beyond both counts. */
export const apart = (b: Block): boolean => !!b.cadastre && (cover(b.now) < b.cadastre[0] - APART || cover(b.now) > b.cadastre[1] + APART);

export const cover = (f: Figures): number => f.cover / f.area;
export const intensity = (f: Figures): number => f.floors / f.area;
/** Mean storeys: floors over the ground they cover. */
export const storeys = (f: Figures): number | null => (f.cover > 0 ? f.floors / f.cover : null);

/** Parcels that touch, as one shape. */
export function groupsOf(plots: Shape[]): Shape[] {
  const wide = inflatePathsD(toPaths(plots.map((p) => p.ring)), JOIN, JoinType.Miter, EndType.Polygon, 2, 3);
  const back = inflatePathsD(unionD(wide, FillRule.NonZero, 3), -JOIN, JoinType.Miter, EndType.Polygon, 2, 3);
  const rings = fromPaths(back).filter((r) => r.length > 2 && Math.abs(signedArea(r)) > 1);
  const out = rings.filter((r) => signedArea(r) > 0).map((ring): Shape => ({ ring, holes: [] })).sort((a, b) => signedArea(a.ring) - signedArea(b.ring));
  for (const h of rings.filter((r) => signedArea(r) < 0)) out.find((s) => inside(h[0], s.ring))?.holes.push(h);
  return out;
}

const coveredBy = (rings: Pt[][], area: PathsD): number => Math.abs(areaPathsD(intersectD(toPaths(rings), area, FillRule.NonZero, 3)));

/** Points every metre along a ring, with the direction out of it. `ring` counter-clockwise. */
function* along(ring: Pt[]): Generator<{ p: Pt; out: Pt; step: number }> {
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.05) continue;
    const u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const n = Math.max(1, Math.round(l));
    for (let k = 0; k < n; k++) yield { p: [a[0] + (u[0] * l * (k + 0.5)) / n, a[1] + (u[1] * l * (k + 0.5)) / n], out: [u[1], -u[0]], step: l / n };
  }
}

const distance = (parcel: Pt[], s: Shape): number => {
  let best = Infinity;
  for (const p of parcel) s.ring.forEach((a, i) => {
    const b = s.ring[(i + 1) % s.ring.length];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  });
  return best;
};

/** A point well inside, for the number: the middle of the widest crossing near the centre. */
export function middleOf(s: Shape): Pt {
  const [x0, y0, x1, y1] = boxOf(s.ring);
  let best: { p: Pt; w: number } = { p: [(x0 + x1) / 2, (y0 + y1) / 2], w: 0 };
  for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
    const y = y0 + (y1 - y0) * f;
    const xs = [s.ring, ...s.holes].flatMap((r) => r.flatMap((a, i) => { const b = r[(i + 1) % r.length]; return a[1] > y !== b[1] > y ? [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])] : []; })).sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best.w * 1.3) best = { p: [(xs[i] + xs[i + 1]) / 2, y], w: xs[i + 1] - xs[i] };
  }
  return best.p;
}

export interface Around { blocks: Block[]; own: Block | null; storey: { m: number; from: number }; /** Blocks near the parcel but cut by the edge of the ground loaded: not counted. */ left: number }
/** Farthest block looked at, m from the parcel. */
export const NEAR = 150;
/** Smaller groups are traffic islands, transformers, strips. */
const LEAST = 400;

/** `half`: half side of the square the parcels were asked for: a block reaching past it may be missing some. */
export function blocksAround(parcel: Pt[], plots: Plot[], buildings: MapBuilding[], half: number, cadastre: Cadastre | null = null): Around {
  const groups = groupsOf(plots);
  const shapes = buildings.flatMap((b) => b.polys.map((p) => ({ ...p, b })));
  const walls = createWalls(shapes);
  const land = createWalls(plots);
  const storey = storeyHere(buildings);
  const cut = (g: Shape) => g.ring.some(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) > half);
  const plotAt = middleOf({ ring: parcel, holes: [] });
  const has = (g: Shape, p = plotAt) => inside(p, g.ring) && !g.holes.some((h) => inside(p, h));
  const all = groups.map((g) => ({ g, own: has(g), away: has(g) ? 0 : distance(parcel, g) })).filter((x) => x.own || (x.away <= NEAR && areaOf(x.g) >= LEAST));
  const near = all.filter((x) => x.own || !cut(x.g)).sort((a, b) => Number(b.own) - Number(a.own) || a.away - b.away);

  const middles = plots.map(middleOf);
  const boxes = plots.map((p) => boxOf(p.ring));
  const zones = plots.map((p) => toPaths([p.ring, ...p.holes]));
  /** Building pieces on each parcel, m²: cut parcel by parcel, many small cuts being far quicker than a few by a whole block. */
  const wanted = new Set<number>();
  const members = near.map(({ g }) => { const box = boxOf(g.ring); const m = plots.flatMap((_, i) => (meet(boxes[i], box) && has(g, middles[i]) ? [i] : [])); m.forEach((i) => wanted.add(i)); return m; });
  const pieces = new Map<number, { m2: number; b: MapBuilding }[]>();
  const index = [...wanted];
  const share = <T extends Shape>(list: T[], put: (i: number, m2: number, s: T) => void) => {
    for (const s of list) {
      const box = boxOf(s.ring);
      const on = index.filter((i) => meet(boxes[i], box));
      if (!on.length) continue;
      const full = on.length === 1 ? null : new Set(s.ring.map((p) => land.at(p)));
      for (const i of on) {
        const m2 = full?.size === 1 && full.has(i) ? areaOf(s) : coveredBy([s.ring, ...s.holes], zones[i]);
        if (m2 >= 0.5) put(i, m2, s);
      }
    }
  };
  share(shapes, (i, m2, { b }) => { const l = pieces.get(i); if (l) l.push({ m2, b }); else pieces.set(i, [{ m2, b }]); });
  const [solid, light] = [new Map<number, number>(), new Map<number, number>()];
  if (cadastre) for (const [list, to] of [[cadastre.solid, solid], [cadastre.light, light]] as const) share(list, (i, m2) => void to.set(i, (to.get(i) ?? 0) + m2));

  const blocks = near.map(({ g, own, away }, id): Block => {
    const mine = members[id];
    const now: Figures = { area: areaOf(g), cover: 0, floors: 0, byHeight: 0, low: 0, high: 0 };
    let [declared, unknown] = [0, 0];
    const odd = new Set<MapBuilding>();
    for (const { m2, b } of mine.flatMap((i) => pieces.get(i) ?? [])) {
      now.cover += m2;
      const n = storeysOf(b, storey.m);
      if (!n) { unknown += m2; continue; }
      now.floors += m2 * n.n;
      now.low += m2 * Math.min(n.n, n.other ?? n.n);
      now.high += m2 * Math.max(n.n, n.other ?? n.n);
      if (n.other !== undefined) odd.add(b);
      if (n.declared) declared += m2 * n.n;
      now.byHeight += m2 * (b.height ? byHeight(b.height, storey.m) : n.n);
    }
    const sizes = mine.map((i) => areaOf(plots[i])).sort((a, b) => a - b);

    // The street side: from two metres outside, straight in.
    const front = { on: 0, back: 0, none: 0, length: 0 };
    for (const { p, out, step } of along(g.ring)) {
      const from: Pt = [p[0] + out[0] * ON_LINE, p[1] + out[1] * ON_LINE];
      const hit = walls.at(from) >= 0 ? 0 : walls.meet(from, [-out[0], -out[1]], ON_LINE + SET_BACK)?.d ?? Infinity;
      front.length += step;
      front[hit <= 2 * ON_LINE ? 'on' : hit < Infinity ? 'back' : 'none'] += step;
    }
    for (const k of ['on', 'back', 'none'] as const) front[k] /= front.length || 1;

    // Limits between parcels, read from each side: half counts each time.
    const limits = { both: 0, one: 0, none: 0 };
    const sides = { two: 0, one: 0, none: 0 };
    for (const i of mine) {
      const p = plots[i];
      const joined = new Map<number, number>();
      for (const { p: q, out, step } of along(p.ring)) {
        const other = land.at([q[0] + out[0] * (JOIN + 0.2), q[1] + out[1] * (JOIN + 0.2)]);
        if (other < 0 || other === i) continue;
        const [a, b] = [-1.5, 1.5].map((d) => walls.at([q[0] + out[0] * d, q[1] + out[1] * d]) >= 0);
        limits[a && b ? 'both' : a || b ? 'one' : 'none'] += step / 2;
        if (a && b) joined.set(other, (joined.get(other) ?? 0) + step);
      }
      const built = (pieces.get(i) ?? []).reduce((t, x) => t + x.m2, 0);
      if (built < SHED) continue;
      const n = [...joined.values()].filter((l) => l >= JOINED).length;
      sides[n > 1 ? 'two' : n ? 'one' : 'none']++;
    }
    const sum = (m: Map<number, number>) => mine.reduce((t, i) => t + (m.get(i) ?? 0), 0) / now.area;
    return {
      ...g, id: id + 1, own, away, now, odd: odd.size, cadastre: cadastre ? [sum(solid), sum(solid) + sum(light)] : null, limits, sides, front, middle: middleOf(g),
      cut: cut(g),
      declared: now.floors ? declared / now.floors : 0, unknown: now.cover ? unknown / now.cover : 0,
      plots: { count: sizes.length, median: sizes.length ? (sizes[(sizes.length - 1) >> 1] + sizes[sizes.length >> 1]) / 2 : 0, min: sizes[0] ?? 0, max: sizes[sizes.length - 1] ?? 0 },
    };
  });
  return { blocks, own: blocks.find((b) => b.own) ?? null, storey, left: all.length - near.length };
}

export interface Drawn { cover: number; floors: number }
/** The own block once the project stands: the buildings of the parcel leave it when they are hidden in the workshop. */
export function withProject(own: Block, project: Drawn, gone: MapBuilding[], storey = STOREY): Figures {
  const zone = toPaths([own.ring, ...own.holes]);
  const f = { ...own.now };
  for (const b of gone) {
    const n = storeysOf(b, storey);
    const m2 = b.polys.reduce((t, p) => t + coveredBy([p.ring, ...p.holes], zone), 0);
    f.cover -= m2;
    f.floors -= m2 * (n?.n ?? 0);
    f.low -= m2 * Math.min(n?.n ?? 0, n?.other ?? n?.n ?? 0);
    f.high -= m2 * Math.max(n?.n ?? 0, n?.other ?? n?.n ?? 0);
    f.byHeight -= m2 * (b.height ? byHeight(b.height, storey) : n?.n ?? 0);
  }
  return { area: f.area, cover: Math.max(0, f.cover) + project.cover, floors: Math.max(0, f.floors) + project.floors, byHeight: Math.max(0, f.byHeight) + project.floors, low: Math.max(0, f.low) + project.floors, high: Math.max(0, f.high) + project.floors };
}
