/**
 * What one handle does, without a screen: from the drawing as it was and one or two numbers, the new drawing.
 * A drag, a typed value, an arrow key and a later correction all go through the same `apply`. Pure.
 */

import { aloft, MAX_LEVELS, byId, pullTop, pushWall, ringsOf, topOf, type Block } from './blocks';
import { bendWall, copyOf, lowering, moveBy, moveCorner, reachAlong, setHeight, stretch, turn, withCarried } from './edits';
import type { Pt } from './frame';
import type { Pick } from './model';
import { catchAngle, catchAxis, catchHeight, catchPlane, catchPoint, catchWall, squareLines, toLimit, type Guide, type Refs } from './refs';
import { readNumber, readPair } from './numbers';
import { edge } from './shape';

export type OpKind = 'free' | 'x' | 'y' | 'z' | 'turn' | 'sx' | 'sy' | 'height' | 'push' | 'bend' | 'corner' | 'ca' | 'cb';

/** `v`, `w`: metres along the frame's axes, degrees, or a factor. `exact`: an exact height, not whole floors. */
export interface Value { v: number; w: number; exact?: boolean }
export interface Aim { value: Value; label?: string; guide?: Guide }

export interface OpContext {
  blocks: Block[];
  pick: Pick;
  /** The first part of the parcel, and all of its land when there is more. */
  parcel: Pt[];
  land?: Pt[][];
  /** Without what moves. */
  refs: Refs;
  /** For a copy: what it leaves in place catches it too. */
  refsCopy?: () => Refs;
  /** Metres from the pivot to the handle held, for a stretch. */
  grip?: number;
  /** The gizmo's middle, and its two flat axes, as they point on screen: square to each other, either way round. */
  origin: Pt;
  u: Pt;
  v: Pt;
}

export interface Op {
  kind: OpKind;
  /** Can leave the original where it is. */
  copies: boolean;
  unit: 'm' | '°';
  /** What the number box asks, and an example. */
  ask: string;
  example: string;
  apply(value: Value, copy?: boolean): { blocks: Block[]; pick: Pick } | null;
  /** The number pad's keys beyond the digits. */
  keys: string[];
  /** From a raw reading: caught by something within `tol` metres, else rounded. Null: nothing catches. */
  aim(raw: Value, tol: number | null, copy?: boolean): Aim;
  /** The live dimension. */
  text(value: Value): string;
  /** From what was typed; words when it cannot be read. */
  parse(text: string): Value | string;
  /** One press of an arrow key. */
  nudge(way: 1 | -1, big: boolean): Value;
}

export const ZERO: Value = { v: 0, w: 0 };
const cm5 = (v: number) => Math.round(v * 20) / 20;
export const m2 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (v: number, d = 2) => `${v > 0.0005 ? '+' : v < -0.0005 ? '−' : ''}${Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })}`;

export const idsOf = (p: Pick | null): number[] => (p ? [p.block, ...(p.also ?? [])] : []);
/** The whole volumes named by these numbers. */
export const pickOf = (ids: number[]): Pick => ({ block: ids[0], ...(ids.length > 1 ? { also: ids.slice(1) } : {}) });
/** Of the size and shape, not of one face. */
export const isWhole = (p: Pick) => p.wall === undefined && p.corner === undefined;

/** A fact about the drawing and the cadastre, never a rule. `rings`: outlines with their courtyards; `land`: all the rings of the parcel. */
export function limitText(rings: Pt[][], land: Pt[][]): string {
  const { d, out } = toLimit(rings, land);
  return out ? 'dépasse la limite de la parcelle' : d < 0.005 ? 'touche la limite de la parcelle' : `à ${m2(d)} m de la limite`;
}

export function createOp(kind: OpKind, c: OpContext): Op {
  const { blocks, pick, origin, u, v } = c;
  const { refs } = c;
  let others: Refs | null = null;
  const seen = (copy?: boolean): Refs => (copy && c.refsCopy ? (others ??= c.refsCopy()) : refs);
  const ids = idsOf(pick);
  const block = byId(blocks, pick.block)!;
  const outlines = blocks.filter((b) => ids.includes(b.id)).map((b) => b.outline);
  const corners = outlines.flatMap((r) => r.flatMap((p, i): Pt[] => [p, [(p[0] + r[(i + 1) % r.length][0]) / 2, (p[1] + r[(i + 1) % r.length][1]) / 2]]));
  const at = (s: number, t: number): Pt => [s * u[0] + t * v[0], s * u[1] + t * v[1]];
  const one = (text: string, eg: string, unit: 'm' | '°' = 'm'): Value | string => { const n = readNumber(text, unit); return n ? { v: n.v, w: 0 } : `Tapez un seul nombre, par exemple « ${eg} ».`; };

  /** Slid, lifted or turned: the original may stay. */
  const whole = (copy: boolean | undefined, f: (blocks: Block[], ids: number[]) => Block[] | null) => {
    const from = copy ? copyOf(blocks, ids) : { blocks, ids };
    const next = f(from.blocks, from.ids);
    return next && { blocks: next, pick: pickOf(from.ids) };
  };
  const base = { kind, copies: true, unit: 'm' as const, keys: [] as string[], nudge: (way: 1 | -1, big: boolean): Value => ({ v: way * (big ? 1 : 0.1), w: 0 }) };

  if (kind === 'free') return {
    ...base, ask: 'Déplacer de', example: '3 ; 1,50', keys: [';'],
    apply: (d, copy) => whole(copy, (b, i) => moveBy(b, i, ...at(d.v, d.w))),
    aim(raw, tol, copy) {
      const d = at(raw.v, raw.w);
      const got = tol === null ? null : catchPlane(corners, d, seen(copy), tol);
      if (!got) return { value: { v: cm5(raw.v), w: cm5(raw.w) } };
      return { value: { v: got.d[0] * u[0] + got.d[1] * u[1], w: got.d[0] * v[0] + got.d[1] * v[1] }, label: got.label, guide: got.guide };
    },
    text: (d) => `${m2(Math.hypot(d.v, d.w))} m`,
    parse(text) {
      const n = readPair(text);
      return n ? { v: n[0].v, w: n[1]?.v ?? 0 } : 'Tapez une ou deux distances, par exemple « 3 ; 1,50 ».';
    },
  };

  if (kind === 'x' || kind === 'y') {
    const dir = kind === 'x' ? u : v;
    return {
      ...base, ask: 'Déplacer de', example: '3,50',
      apply: (d, copy) => whole(copy, (b, i) => moveBy(b, i, d.v * dir[0], d.v * dir[1])),
      aim(raw, tol, copy) {
        const got = tol === null ? null : catchAxis(corners, dir, raw.v, seen(copy), tol);
        return got ? { value: { v: got.d, w: 0 }, label: got.label, guide: got.guide } : { value: { v: cm5(raw.v), w: 0 } };
      },
      text: (d) => `${signed(d.v)} m`,
      parse: (text) => one(text, '3,50'),
    };
  }

  if (kind === 'z') {
    const moving = withCarried(blocks, ids);
    const low = Math.min(...blocks.filter((b) => moving.has(b.id)).map((b) => b.from));
    const most = lowering(blocks, ids);
    const held = (d: number) => Math.max(most, d);
    return {
      ...base, ask: 'Monter de', example: '3 ou -3',
      apply: (d, copy) => whole(copy, (b, i) => {
        const next = moveBy(b, i, 0, 0, held(d.v));
        // A copy put higher stands on the original or in the air: it has no platform.
        return copy && d.v > 0 ? next.map((k) => (k.ground && !byId(blocks, k.id) ? aloft(k) : k)) : next;
      }),
      aim(raw, tol, copy) {
        const goal = low + raw.v;
        const got = tol === null ? null : catchHeight(goal, [{ z: 0, label: 'sol fini' }, ...seen(copy).heights], tol);
        return got ? { value: { v: got.z - low, w: 0 }, label: got.label } : { value: { v: held(cm5(raw.v)), w: 0 } };
      },
      text: (d) => `${signed(held(d.v))} m · bas à ${m2(low + held(d.v))} m`,
      parse: (text) => one(text, '3'),
    };
  }

  if (kind === 'turn') {
    const own = blocks.filter((b) => ids.includes(b.id)).flatMap((b) => b.outline.map((_, i) => edge(b.outline, i)).filter((e) => e.len > 1).map((e) => e.dir));
    return {
      ...base, unit: '°', ask: 'Tourner de', example: '15 ou -15',
      apply: (d, copy) => whole(copy, (b, i) => turn(b, i, origin, d.v)),
      aim(raw, tol, copy) {
        const got = tol === null ? null : catchAngle(own, raw.v, seen(copy), 2);
        return got ? { value: { v: got.deg, w: 0 }, label: got.label } : { value: { v: Math.round(raw.v * 2) / 2, w: 0 } };
      },
      text: (d) => `${signed(d.v, 1)}°`,
      parse: (text) => one(text, '15', '°'),
      nudge: (way, big) => ({ v: way * (big ? 15 : 1), w: 0 }),
    };
  }

  if (kind === 'sx' || kind === 'sy') {
    const dir = kind === 'sx' ? u : v;
    const mid = origin[0] * dir[0] + origin[1] * dir[1];
    const [a, b] = reachAlong(blocks, ids, dir);
    const size = b - a;
    /** The side that follows the handle: the one it points to, or the other when the pivot is on that one. */
    const way = b - mid > 0.25 ? 1 : -1;
    const side = way > 0 ? b : a;
    const reach = Math.abs(side - mid);
    const ofSide = corners.filter((p) => Math.abs(p[0] * dir[0] + p[1] * dir[1] - side) < 0.01);
    return {
      ...base, ask: 'Nouvelle largeur', example: '12,50, ×1,2 ou 120 %', keys: ['×', '%'],
      /** `w` = 1: the same factor both ways. */
      apply: (d, copy) => whole(copy, (l, i) => stretch(l, i, origin, dir, d.v, d.w ? d.v : 1)),
      /** The handle stays under the hand: twice as far from the pivot is twice as large, wherever the pivot is. */
      aim(raw, tol, copy) {
        const grip = c.grip ?? reach;
        const f = (grip + raw.v) / grip;
        const got = tol === null ? null : catchAxis(ofSide, dir, reach * way * (f - 1), seen(copy), tol);
        if (got && (reach + got.d * way) > 0.25) return { value: { v: (reach + got.d * way) / reach, w: raw.w }, label: got.label, guide: got.guide };
        const goal = Math.max(0.5, cm5(size * f));
        return { value: { v: goal / size, w: raw.w } };
      },
      text: (d) => `${m2(size * d.v)} m (×${d.v.toLocaleString('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}${d.w ? ', en gardant les proportions' : ''})`,
      parse(text) {
        const share = /^([^%]*)%\s*$/.exec(text);
        const times = /^\s*[x×*]([^x×*]*)$/i.exec(text) ?? /^([^x×*]*)[x×*]\s*$/i.exec(text);
        const n = readNumber(share?.[1] ?? times?.[1] ?? text, share || times ? null : 'm');
        if (!n || n.sign || !(n.v > 0)) return 'Tapez une largeur « 12,50 », ou un facteur « ×1,2 », sans signe.';
        return { v: share ? n.v / 100 : times ? n.v : n.v / size, w: 0 };
      },
      nudge: (w, big) => ({ v: (size + w * (big ? 1 : 0.1)) / size, w: 0 }),
    };
  }

  if (kind === 'height') {
    const h = topOf(block) - block.from;
    return {
      ...base, copies: false, ask: 'Hauteur du volume', example: '15,50, +3 ou R+4', keys: ['+', 'R+'],
      apply(d) {
        const next = d.exact ? setHeight(blocks, block.id, h + d.v) : pullTop(blocks, block.id, d.v);
        return next && { blocks: next, pick: { block: block.id } };
      },
      aim(raw, tol) {
        const top = topOf(block) + raw.v;
        const got = tol === null ? null : catchHeight(top, refs.heights.filter((x) => x.z - block.from >= 2 && !x.label.startsWith('plancher')), tol);
        // A height of whole floors says it better.
        if (got && Math.abs((got.z - block.from) / block.floorH - Math.round((got.z - block.from) / block.floorH)) > 0.01 && setHeight(blocks, block.id, got.z - block.from)) return { value: { v: got.z - topOf(block), w: 0, exact: true }, label: got.label };
        return { value: { v: raw.v, w: 0 }, ...(got && Math.abs(got.z - top) < block.floorH / 2 ? { label: got.label } : {}) };
      },
      text(d) {
        const next = this.apply(d)?.blocks;
        const b = next && byId(next, block.id);
        if (!b || b.from !== block.from || b.outline !== block.outline) return 'creusé';
        return `${m2(b.levels * b.floorH)} m · ${b.levels} niv. de ${m2(b.floorH)} m`;
      },
      parse(text) {
        const r = /^\s*r\s*\+\s*(\d{1,3})\s*$/i.exec(text);
        if (r || /^\s*rdc\s*$/i.test(text)) return { v: (Number(r?.[1] ?? 0) + 1) * block.floorH - h, w: 0, exact: true };
        const n = readNumber(text);
        if (!n) return 'Tapez une hauteur « 15,50 », un ajout « +3 » ou un nombre d’étages « R+4 ».';
        const goal = n.sign ? h + n.v : n.v;
        // Below its own floor, a volume drawn on a roof digs into it.
        if (n.sign === '-' && goal <= 0 && pullTop(blocks, block.id, n.v) !== blocks) return { v: n.v, w: 0 };
        return setHeight(blocks, block.id, goal) ? { v: goal - h, w: 0, exact: true } : `Impossible : des étages de 2 à 8 m, ${MAX_LEVELS} au plus.`;
      },
      nudge: (way) => ({ v: way * block.floorH, w: 0 }),
    };
  }

  const ring = pick.ring ?? 0;
  const r = ringsOf(block)[ring];
  if (kind === 'push' || kind === 'bend') {
    const wall = pick.wall!;
    const e = edge(r, wall);
    if (kind === 'bend') return {
      ...base, copies: false, unit: '°', ask: 'Tourner le mur de', example: '10',
      apply(d) { const next = bendWall(blocks, block.id, ring, wall, d.v); return next && { blocks: next, pick: { block: block.id, ring, wall } }; },
      aim(raw, tol) {
        const got = tol === null ? null : catchAngle([e.dir], raw.v, refs, 2);
        return got ? { value: { v: got.deg, w: 0 }, label: got.label } : { value: { v: Math.round(raw.v * 2) / 2, w: 0 } };
      },
      text: (d) => `${signed(d.v, 1)}°`,
      parse: (text) => one(text, '10', '°'),
      nudge: (way, big) => ({ v: way * (big ? 15 : 1), w: 0 }),
    };
    /** The ends slide along the walls beside: `d` metres of push are more than `d` when those are not square. */
    const ways = [edge(r, (wall + r.length - 1) % r.length).dir, edge(r, (wall + 1) % r.length).dir].map((w): Pt => { const k = w[0] * e.out[0] + w[1] * e.out[1]; return Math.abs(k) < 0.02 ? e.out : [w[0] / k, w[1] / k]; }) as [Pt, Pt];
    return {
      ...base, copies: false, ask: 'Pousser le mur de', example: '1,50 ou -1,50',
      apply(d) {
        const next = pushWall(blocks, block.id, ring, wall, d.v, pick.level ?? null);
        // The floor pushed alone is now a volume of its own: its only level is 0.
        return next && { blocks: next, pick: pick.level === undefined || next === blocks ? pick : { ...pick, level: 0 } };
      },
      aim(raw, tol) {
        const got = tol === null ? null : catchWall(e.a, e.b, e.out, raw.v, refs, tol, ways);
        return got ? { value: { v: got.d, w: 0 }, label: got.label, guide: got.guide } : { value: { v: cm5(raw.v), w: 0 } };
      },
      text: (d) => `${signed(d.v)} m`,
      parse: (text) => one(text, '1,50'),
    };
  }

  // A corner: an upright edge of the volume, since its walls are upright.
  const k = pick.corner!;
  const p = r[k];
  const along = kind === 'ca' ? edge(r, k).dir : kind === 'cb' ? edge(r, (k + r.length - 1) % r.length).dir.map((x) => -x) as Pt : null;
  const own: Refs = { ...refs, lines: [...refs.lines, ...squareLines(r, k)] };
  const to = (d: Value): Pt => (along ? [p[0] + d.v * along[0], p[1] + d.v * along[1]] : [p[0] + at(d.v, d.w)[0], p[1] + at(d.v, d.w)[1]]);
  const lengths = (d: Value) => {
    const q = to(d);
    const [a, b] = [r[(k + r.length - 1) % r.length], r[(k + 1) % r.length]];
    return `${m2(Math.hypot(q[0] - a[0], q[1] - a[1]))} m et ${m2(Math.hypot(b[0] - q[0], b[1] - q[1]))} m`;
  };
  return {
    ...base, copies: false, ask: 'Déplacer l’angle de', example: along ? '1,50' : '1 ; 0,50', keys: along ? [] : [';'],
    apply(d) { const next = moveCorner(blocks, block.id, ring, k, to(d)); return next && { blocks: next, pick: { block: block.id, ring, corner: k } }; },
    aim(raw, tol) {
      if (along) {
        const got = tol === null ? null : catchAxis([p], along, raw.v, own, tol);
        return got ? { value: { v: got.d, w: 0 }, label: got.label, guide: got.guide } : { value: { v: cm5(raw.v), w: 0 } };
      }
      const got = tol === null ? null : catchPoint(to(raw), own, tol);
      if (!got) return { value: { v: cm5(raw.v), w: cm5(raw.w) } };
      const d: Pt = [got.p[0] - p[0], got.p[1] - p[1]];
      return { value: { v: d[0] * u[0] + d[1] * u[1], w: d[0] * v[0] + d[1] * v[1] }, label: got.label, guide: got.guide };
    },
    text: lengths,
    parse(text) {
      const n = readPair(text);
      return n && (n.length === 1 || !along) ? { v: n[0].v, w: n[1]?.v ?? 0 } : 'Tapez une distance, par exemple « 1,50 ».';
    },
  };
}
