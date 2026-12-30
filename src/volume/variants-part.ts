/**
 * The second variant of a project, as it is kept and saved: an optional part of the project file (src/project/parts.ts). The
 * drawing of the file stays the variant shown, so an older Polis opens it and keeps this part as it came. Pure, no page.
 */

import { LIMITS, MAX_LEVELS, refusal, type Block } from './blocks';
import type { Pt } from './frame';
import { readPitch } from './pitch';
import { readShape } from './shaped';

/** At most two: A and B. Buildings taken away and the test rule belong to the site: both share them. */
export interface Variants {
  /** Which one is the drawing: 0 = A, 1 = B. */
  on: 0 | 1;
  names: [string, string];
  /** The volumes of the one that is not shown. */
  other: Block[];
  /** Altitude of its lowest floor; the project's while it has none of its own. */
  z?: number;
}
export const NAME_MAX = 40;
export const MAX_TEXT = 600_000;
export const variantsSlot = (parcelId: string): string => `polis.variants.${parcelId}`;

const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
function ring(v: unknown): Pt[] {
  if (!Array.isArray(v) || v.length < 3 || v.length > 1000 || !v.every((p) => Array.isArray(p) && p.length === 2 && p.every((c) => num(c, -5000, 5000)))) throw new Error('contour');
  return (v as Pt[]).map(([x, y]) => [x, y]);
}
function block(v: unknown): Block {
  const { id, outline, holes, from, levels, floorH, group, roof, ground, fixed, air, shape } = (v ?? {}) as Record<string, unknown>;
  if (!num(id, 0, 1e9) || !Number.isInteger(id) || !num(from, -LIMITS.low, LIMITS.high) || !num(levels, 1, MAX_LEVELS) || !Number.isInteger(levels) || !num(floorH, 2, 8) || !Array.isArray(holes) || holes.length > 100) throw new Error('volume');
  const slope = readPitch(roof);
  const b: Block = { id, outline: ring(outline), holes: holes.map(ring), from, levels, floorH, ...(ground === true ? { ground } : {}), ...(ground === true && fixed === true ? { fixed } : {}), ...(air === true && ground !== true ? { air } : {}), ...(num(group, 1, 1e9) && Number.isInteger(group) ? { group } : {}), ...(slope ? { roof: slope } : {}) };
  if (shape === undefined) return b;
  const own = readShape(shape, b);
  // The whole variant is then kept as it came, and said: better than a volume that lost its shape.
  if (!own) throw new Error('forme');
  return { ...b, shape: own };
}
export function readVariants(v: unknown): Variants | null {
  const { on, names, other, z } = (v ?? {}) as Record<string, unknown>;
  if ((on !== 0 && on !== 1) || !Array.isArray(names) || names.length !== 2 || !Array.isArray(other) || other.length > 500) return null;
  try {
    const list = other.map(block);
    if (new Set(list.map((b) => b.id)).size !== list.length || refusal(list)) return null;
    const [a, b] = names.map((x, i) => (typeof x === 'string' && x.trim().slice(0, NAME_MAX).trim()) || `Variante ${'AB'[i]}`);
    return { on, names: [a, b], other: list, ...(num(z, -500, 9000) ? { z } : {}) };
  } catch {
    return null;
  }
}

export const variantsPart = {
  name: 'variantes', label: 'l’autre variante du volume', version: 1, maxText: MAX_TEXT, slot: variantsSlot,
  read: (data: unknown): Variants | null => readVariants(data),
};
