/** How finely Google's city is drawn: a choice kept on this computer, since it depends on its graphics card. */

import { keep } from '../data/keep';

export type Quality = 'light' | 'normal' | 'fine';

interface Level {
  label: string;
  /** Largest error allowed on screen, in pixels, near the parcel: smaller loads finer tiles. */
  error: number;
  /** Most real pixels drawn for one page pixel, on screens enlarged by the system. */
  pixels: number;
  /** Memory for the tiles, in megabytes. Cesium goes back to coarser tiles by itself when it is exceeded. */
  memory: number;
}

/**
 * Measured in Paris (Dec. 2026): within 100 m, Google's finest tiles already come at « Légère », and only the pixels change.
 * Over the whole city « Fine » shows five times the triangles of « Légère »; an error twice smaller still adds nothing.
 */
export const LEVELS: Record<Quality, Level> = {
  light: { label: 'Légère', error: 16, pixels: 1, memory: 512 },
  normal: { label: 'Normale', error: 8, pixels: 1.5, memory: 512 },
  fine: { label: 'Fine', error: 4, pixels: 2, memory: 1024 },
};

const KEY = 'polis.realistic-quality';

export function readQuality(store: Storage = localStorage): Quality {
  const q = store.getItem(KEY);
  return q && Object.hasOwn(LEVELS, q) ? (q as Quality) : 'fine';
}

export const saveQuality = (q: Quality): boolean => keep(KEY, q);

/** The error for this reach (metres around the parcel, 0 = the whole city): fewer buildings leave room for finer ones. */
export const errorFor = (q: Quality, radius: number): number => LEVELS[q].error * (radius && radius <= 200 ? 1 : 2);

/** Cesium's scale on top of the screen's own ratio, so that the cap holds. */
export const scaleFor = (q: Quality, ratio: number): number => Math.min(1, LEVELS[q].pixels / (ratio || 1));
