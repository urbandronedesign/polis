/** How the building meets the ground, as it is kept and saved: an optional part of the project file (src/project/parts.ts). Pure, no page. */

/** Banks as metres along for one metre up; the flat ground kept around the building, in metres. */
export interface Rules { margin: number; fill: number; cut: number }
/** For a soil nobody knows yet: gentle enough for most (rules.ts). What was saved keeps its own. */
export const RULES: Rules = { margin: 2, fill: 2, cut: 2 };
export const LIMITS: Record<keyof Rules, [number, number]> = { margin: [0, 10], fill: [0.5, 5], cut: [0.5, 5] };

export type Way = 'aucun' | 'terrasser';
export type Level = 'fixe' | 'milieu';
export const SOIL_IDS = ['sable', 'gravier', 'vegetale', 'remblai', 'argile', 'marne', 'rocher'] as const;
export type Soil = (typeof SOIL_IDS)[number];
/** The banks are those typed: what the soil allows is applied afterwards. No `soil`: unknown. */
export interface Earthworks extends Rules { way: Way; level: Level; soil?: Soil }
export const NONE: Earthworks = { way: 'aucun', level: 'fixe', ...RULES };

export const terrainSlot = (parcelId: string): string => `polis.terrain.${parcelId}`;
/** Null when a figure is not one that can be chosen here: guessed earthworks would be worse than none. */
export function readTerrain(v: unknown): Earthworks | null {
  const { way, level, margin, fill, cut, soil } = (v ?? {}) as Record<string, unknown>;
  if ((way !== 'aucun' && way !== 'terrasser') || (level !== 'fixe' && level !== 'milieu')) return null;
  const ok = (k: keyof Rules, x: unknown): x is number => typeof x === 'number' && x >= LIMITS[k][0] && x <= LIMITS[k][1];
  return ok('margin', margin) && ok('fill', fill) && ok('cut', cut)
    // A soil that this Polis does not know is an unknown soil: the rest is still good.
    ? { way, level, margin, fill, cut, ...(SOIL_IDS.includes(soil as Soil) ? { soil: soil as Soil } : {}) } : null;
}
export const terrainPart = {
  name: 'terrain', label: 'les réglages du terrain', version: 1, maxText: 1000, slot: terrainSlot,
  read: (data: unknown): Earthworks | null => readTerrain(data),
};
