/** Colours of the flows, the same on the model, in the key and in a saved picture. */

import * as THREE from 'three';
import { SPEEDS } from '../data/wind';

/** The wind rose's own classes and colours (src/styles/app.css, --wr-0 to --wr-3): the same wind looks the same. */
export const LIMITS = SPEEDS;
export const RAMP = {
  light: ['#8fb0cc', '#5f8bb0', '#386388', '#1b3a58'],
  dark: ['#3f6488', '#648fb8', '#94b9dc', '#d3e5f7'],
};
/** Thin edge that keeps a trail apart from any ground. */
export const EDGE = { light: '#14283c', dark: '#0c0f12' };
export type Ground = keyof typeof RAMP;

/** What the model lies on now: the white card model is light in both themes. */
export function groundOf(scene: THREE.Scene): Ground {
  const b = scene.background;
  if (!(b instanceof THREE.Color)) return 'light';
  const c = b.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return 0.3 * c.r + 0.59 * c.g + 0.11 * c.b < 0.45 ? 'dark' : 'light';
}

/** Under the first limit is calm: it keeps the first colour, and its short trail says the rest. */
export const classOf = (speed: number): number => Math.max(0, LIMITS.filter((v) => speed >= v).length - 1);
const fr = (v: number) => v.toLocaleString('fr-FR');
export const classNames = LIMITS.map((v, i) => (i === 0 ? `moins de ${fr(LIMITS[1])} m/s` : LIMITS[i + 1] ? `${fr(v)} à ${fr(LIMITS[i + 1])} m/s` : `${fr(v)} m/s et plus`));

/** Red, green, blue as the screen takes them, 0 to 1: the drawing goes straight to the canvas. */
export function screen(css: string): THREE.Vector3 {
  const c = new THREE.Color(css).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return new THREE.Vector3(c.r, c.g, c.b);
}
