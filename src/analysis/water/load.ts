/** Ground, buildings, streets and water within 400 m. The altitudes are kept a month (data/cache.ts), to the centimetre. */

import { fetchContext, type ContextData } from '../../context/data';
import { cached } from '../../data/cache';
import type { Frame } from '../../volume/frame';
import { fetchGround, type Ground } from '../../volume/site3d';
import { REACH, SIDE } from './site';

/** Centimetres from one altitude to the next, one byte each; 128 announces a wider step, written on the next four. */
export function packHeights(z: ArrayLike<number>): string {
  const out: number[] = [];
  let was = 0;
  for (let i = 0; i < z.length; i++) {
    const v = Math.round(z[i] * 100);
    const d = v - was;
    if (Math.abs(d) < 128) out.push(d & 255); else out.push(128, (v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
    was = v;
  }
  let s = '';
  for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode(...out.slice(i, i + 8192));
  return btoa(s);
}
export function unpackHeights(text: string, size: number): Float32Array {
  const s = atob(text);
  const out = new Float32Array(size);
  let [k, was] = [0, 0];
  for (let i = 0; i < s.length; i++) {
    const b = s.charCodeAt(i);
    if (b === 128) { was = (s.charCodeAt(i + 1) << 24) | (s.charCodeAt(i + 2) << 16) | (s.charCodeAt(i + 3) << 8) | s.charCodeAt(i + 4); i += 4; } else was += b < 128 ? b : b - 256;
    out[k++] = was / 100;
  }
  if (k !== size) throw new Error('altitudes gardées incomplètes');
  return out;
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
export async function loadAround(frame: Frame): Promise<{ ground: Ground; around: ContextData }> {
  const box = { x0: -REACH, y0: -REACH, x1: REACH, y1: REACH };
  const [kept, around] = await Promise.all([
    cached(`eau:sol:${frame.lon0.toFixed(6)},${frame.lat0.toFixed(6)}`, MONTH, async () => {
      const g = await fetchGround(frame, REACH, SIDE);
      if (!g) throw new Error('Altitudes non récupérées : le service de l’IGN ne répond pas');
      return { source: g.source, z: packHeights(g.z) };
    }),
    fetchContext(frame, box, 0),
  ]);
  // Without its buildings the water would cross the blocks: no map rather than a false one.
  if (!around.buildings.ok) throw new Error(`Bâtiments non récupérés : ${around.buildings.error}`);
  return { ground: { z: unpackHeights(kept.z, SIDE * SIDE), n: SIDE, half: REACH, source: kept.source }, around };
}
