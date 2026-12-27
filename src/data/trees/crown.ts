/**
 * Width of a crown nobody recorded, from the height or the girth of the trunk.
 *
 * Medians of 182 599 trees whose height and crown are both in the registers of Grand Lyon and Strasbourg (27 December 2026):
 * half of the trees lie between 0.40 and 0.67 times their height, so this is an order of size, never a measure.
 */

import type { Form, Latin, Shape, TreeRecord } from './model';
import { registerOf } from './registers';

/** Crown diameter / height. Genera far from the general median, each with over 300 trees. */
const ALL = 0.55;
/** Fastigiate trees of any genus, then where the genus differs. */
const COLUMN = 0.4;
const COLUMNS: Record<string, number> = { populus: 0.25, quercus: 0.29, carpinus: 0.54, pyrus: 0.44, cupressus: 0.25 };
/** Round grafted heads: as wide as the tree is high (11 trees only). */
const GLOBE = 1;
const BY_GENUS: Record<string, number> = {
  platanus: 0.63, celtis: 0.67, styphnolobium: 0.73, cedrus: 0.64, koelreuteria: 0.67, cercis: 0.67, morus: 0.9,
  alnus: 0.42, ulmus: 0.4, populus: 0.4, tilia: 0.57, picea: 0.4, ginkgo: 0.43, cupressus: 0.25,
};
/** Girth in cm → crown diameter in m, medians by class. */
const BY_GIRTH: [number, number][] = [[20, 2], [45, 4], [80, 6], [125, 8], [175, 10], [250, 13], [400, 15]];
const WIDEST = 24;

/** Half of the trees lie between these shares of their estimated width: 0.40 and 0.67 times the height for the general median. The spread is close to it for every genus above. */
const SPREAD = [0.4 / ALL, 0.67 / ALL];

export interface Crown {
  radius: number;
  /** `given`: published by the source, which seldom says how it was obtained. */
  basis: 'given' | 'estimated';
  /** When the source says that its figure is an estimate. */
  by?: string;
  /** Estimated from the height only: the width in metres of the middle half of such trees. */
  range?: [number, number];
}
/** "12,4 m, donnée par la source"; "≈ 6 m, estimée (le plus souvent 4 à 7 m)": an estimate never has a decimal. */
export function crownText(c: Crown): string {
  const wide = 2 * c.radius;
  if (c.basis === 'given') return `${wide.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m, ${c.by ?? 'donnée par la source'}`;
  const [a, b] = (c.range ?? [0, 0]).map(Math.round);
  return `≈ ${Math.round(wide)} m, estimée${b > a ? ` (le plus souvent ${Math.max(1, a)} à ${b} m)` : ''}`;
}

export const isCoppice = (f: Form | null | undefined): boolean => /cépée/.test(f?.label ?? '');

/** `height` in metres and the genus, when the tree is not a record (LiDAR top). */
export function widthFrom(height: number, taxon: Latin | null = null, shape: Shape = 'rond'): number {
  const g = taxon?.genus.toLowerCase() ?? '';
  const k = shape === 'boule' ? GLOBE : shape === 'colonne' ? COLUMNS[g] ?? COLUMN : BY_GENUS[g] ?? ALL;
  return Math.min(WIDEST, Math.max(1, height * k));
}

/**
 * `given`: in a register or in OpenStreetMap. Null when there is neither crown, height nor girth, or when the trunk alone is known of a tree
 * whose crown is held by pruning, or of a coppiced one: draw the trunk only.
 * `metres`: a better height than the record's, such as LiDAR's.
 */
export function crownOf(t: Pick<TreeRecord, 'crown' | 'height' | 'girth' | 'taxon' | 'shape'> & Partial<Pick<TreeRecord, 'form' | 'doubtful' | 'register'>>, metres?: number): Crown | null {
  if (t.doubtful) return null;
  if (t.crown) return { radius: t.crown.value / 2, basis: 'given', by: t.crown.source === 'registre' ? registerOf(t.register ?? null)?.crowns : undefined };
  const h = metres ?? (t.height ? middle(t.height.value) : null);
  if (h) {
    const wide = widthFrom(h, t.taxon, t.shape);
    return { radius: wide / 2, basis: 'estimated', range: [wide * SPREAD[0], wide * SPREAD[1]] };
  }
  const g = t.girth?.value;
  // Several stems from one stump: no trunk to go by.
  if (!g || t.form?.cut || isCoppice(t.form)) return null;
  const i = BY_GIRTH.findIndex(([x]) => x >= g);
  const [a, b] = i < 0 ? [BY_GIRTH[BY_GIRTH.length - 1], null] : i ? [BY_GIRTH[i - 1], BY_GIRTH[i]] : [[0, 0.8] as [number, number], BY_GIRTH[0]];
  const wide = b ? a[1] + ((g - a[0]) / (b[0] - a[0])) * (b[1] - a[1]) : a[1];
  return { radius: wide / 2, basis: 'estimated' };
}

/** One height for drawing when the source gives a class: its middle; the lower limit when it has no upper one. */
export const middle = (h: { min: number; max: number | null }): number => (h.max === null ? h.min : (h.min + h.max) / 2);
