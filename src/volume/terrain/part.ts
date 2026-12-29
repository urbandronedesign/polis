/** How the building meets the ground, as it is kept and saved: an optional part of the project file (src/project/parts.ts). Pure, no page. */

/** Banks as metres along for one metre up; the flat ground kept around the building, in metres. */
export interface Rules { margin: number; fill: number; cut: number; /** Banks in steps; none: in one piece. */ steps?: Steps }
/** « En paliers »: a bank as high as `high`, ground flat over `flat` metres, and again. */
export interface Steps { high: number; flat: number }
export const STEPS: Steps = { high: 1, flat: 2 };
export const STEP_LIMITS: Record<keyof Steps, [number, number]> = { high: [0.5, 3], flat: [1, 10] };
type Figure = 'margin' | 'fill' | 'cut';
/** For a soil nobody knows yet: gentle enough for most (rules.ts). What was saved keeps its own. */
export const RULES: Rules = { margin: 2, fill: 2, cut: 2 };
export const LIMITS: Record<Figure, [number, number]> = { margin: [0, 10], fill: [0.5, 5], cut: [0.5, 5] };

export type Way = 'aucun' | 'terrasser';
export type Level = 'fixe' | 'milieu';
/** « Caler les étages »: free, by half storeys (when nothing is written), by whole ones. */
export type Snap = 0 | 0.5 | 1;
export const SOIL_IDS = ['sable', 'gravier', 'vegetale', 'remblai', 'argile', 'marne', 'rocher'] as const;
export type Soil = (typeof SOIL_IDS)[number];
/** The banks are those typed: what the soil allows is applied afterwards. No `soil`: unknown. */
export interface Earthworks extends Rules { way: Way; level: Level; soil?: Soil; /** With one platform per volume, storeys between two that touch are multiples of this. */ snap?: Snap }
export const NONE: Earthworks = { way: 'aucun', level: 'fixe', ...RULES };

export const terrainSlot = (parcelId: string): string => `polis.terrain.${parcelId}`;
/** Null when a figure is not one that can be chosen here: guessed earthworks would be worse than none. */
export function readTerrain(v: unknown): Earthworks | null {
  const { way, level, margin, fill, cut, soil, steps, snap } = (v ?? {}) as Record<string, unknown>;
  if ((way !== 'aucun' && way !== 'terrasser') || (level !== 'fixe' && level !== 'milieu')) return null;
  const within = ([min, max]: [number, number], x: unknown): x is number => typeof x === 'number' && x >= min && x <= max;
  const ok = (k: Figure, x: unknown): x is number => within(LIMITS[k], x);
  const { high, flat } = (steps ?? {}) as Record<string, unknown>;
  if (steps !== undefined && !(within(STEP_LIMITS.high, high) && within(STEP_LIMITS.flat, flat))) return null;
  return ok('margin', margin) && ok('fill', fill) && ok('cut', cut)
    // A soil that this Polis does not know is an unknown soil: the rest is still good.
    ? { way, level, margin, fill, cut, ...(steps !== undefined && { steps: { high, flat } as Steps }), ...(SOIL_IDS.includes(soil as Soil) ? { soil: soil as Soil } : {}), ...(snap === 0 || snap === 1 ? { snap: snap as Snap } : {}) } : null;
}
export const terrainPart = {
  name: 'terrain', label: 'les réglages du terrain', version: 1, maxText: 1000, slot: terrainSlot,
  read: (data: unknown): Earthworks | null => readTerrain(data),
};
