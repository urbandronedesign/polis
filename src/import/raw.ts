/** What a model file holds once read, whatever its format, and the limits it must keep to. */

export type UpAxis = 'y' | 'z';

/** An image of the file, decoded; it can go from a worker to the page. */
export interface Picture { id: string; bitmap: ImageBitmap; wrap: [number, number]; offset: [number, number]; repeat: [number, number]; rotation: number }

/** Triangles sharing one colour, in the file's own axes and units. */
export interface Part {
  /** 64-bit where the file has it: a model drawn in Lambert-93 is millions of metres from its origin. */
  position: Float32Array | Float64Array;
  /** Null: three corners after three corners. */
  index: Uint32Array | null;
  /** Null: flat faces. */
  normal: Float32Array | null;
  uv?: Float32Array | null;
  /** Column by column, like three.js; null when already in place. */
  matrix: number[] | null;
  /** sRGB, 0xrrggbb. */
  colour: number;
  opacity: number;
  map?: Picture | null;
}

export interface Raw {
  parts: Part[];
  /** Metres for one unit of the file; null when the file does not say. */
  unit: number | null;
  up: UpAxis;
  /** What was left out, in words to show. */
  notes: string[];
}

export class BadModel extends Error {}

export const MAX_FILE = 100 * 1024 * 1024;
export const TOO_BIG = `Fichier trop gros : ${MAX_FILE / 1024 / 1024} Mo au plus. Importez le bâtiment seul, sans terrain ni mobilier.`;
/** Above, a laptop without a graphics card of its own turns the view slowly. */
export const HEAVY = 500_000;
export const MAX_TRIANGLES = 3_000_000;

export const DAMAGED = 'Ce fichier est abîmé ou n’est pas dans le format annoncé par son nom.';

/** Objects, empty ones included. */
export const MAX_OBJECTS = 50_000;
export const TOO_MANY = `Modèle découpé en trop d’éléments : plus de ${MAX_OBJECTS / 1000} 000. Joignez les objets dans votre logiciel 3D, ou importez le bâtiment seul.`;

/** Counted before anything is copied: a small file can repeat one object millions of times. */
export function counter(): (triangles: number) => void {
  let sum = 0;
  return (triangles) => {
    // An empty object still takes time, and can be repeated too.
    sum += Math.max(1, triangles);
    if (sum > MAX_TRIANGLES) throw new BadModel(`Modèle trop lourd : plus de ${MAX_TRIANGLES / 1e6} millions de triangles. Importez le bâtiment seul, sans mobilier ni végétation.`);
  };
}
