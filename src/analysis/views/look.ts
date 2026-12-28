/** Colours of the views. Told apart by lightness first (colour-blind people), and always beside words. Pure. */

import type { Kind, Panorama } from './engine';
import { KINDS } from './engine';

export const INK: Record<Kind | 'seen', string> = { ciel: '#a9cdea', bati: '#b98f6b', projet: '#1f3b63', arbre: '#3f7d4f', sol: '#ece4cf', loin: '#ffffff', nu: '#9db58f', seen: '#f0b429' };
export const NAMES: Record<Exclude<Kind, 'nu'>, string> = { ciel: 'Ciel', bati: 'Bâtiments', projet: 'Projet', arbre: 'Arbres', sol: 'Sol', loin: 'Au-delà du modèle' };

/** One pixel a line of sight. What nobody knows is hatched; a tree without leaves is a paler green. */
export function paint(p: Panorama): ImageData {
  const out = new ImageData(p.w, p.h);
  const rgb = KINDS.map((k) => [1, 3, 5].map((i) => parseInt(INK[k].slice(i, i + 2), 16)));
  for (let i = 0; i < p.px.length; i++) {
    const [x, y] = [i % p.w, Math.floor(i / p.w)];
    const c = KINDS[p.px[i]] === 'loin' && (x + y) % 4 === 0 ? [95, 90, 76] : rgb[p.px[i]];
    out.data.set([c[0], c[1], c[2], 255], 4 * i);
  }
  return out;
}
