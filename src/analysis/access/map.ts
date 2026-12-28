/** The walking map and its sheet: streets by minutes, places of one family. Pure. */

import type { Pt } from '../../volume/frame';
import { esc } from '../../context/sheet';
import { scale, type Ink } from '../form/draw';
import type { Reached } from './places';

/** Darkest and widest is nearest: read by width alone in black and white. Ordered blues of src/context/classes.ts. */
export const BANDS = [{ color: '#0e3d7e', width: 4.2 }, { color: '#2370cd', width: 2.6 }, { color: '#84b9f3', width: 1.6 }] as const;

const n = (v: number): string => String(+v.toFixed(1));
const d = (ls: Pt[][], to: (p: Pt) => Pt): string => ls.map((l) => `M${l.map((p) => to(p).map(n).join(' ')).join('L')}`).join('');

export interface WalkMap { svg: string; back(p: Pt): Pt; to(p: Pt): Pt }
export function walkMap(ways: Pt[][], bands: Pt[][][], parcel: Pt[], places: Reached[], picked: Reached | null, half: number, size: number, k: number, c: Ink, look: readonly { color: string; width: number }[]): WalkMap {
  const f = size / (2 * half);
  const to = ([x, y]: Pt): Pt => [(x + half) * f, (half - y) * f];
  const back = ([x, y]: Pt): Pt => [x / f - half, half - y / f];
  const spot = (p: Reached): string => {
    const [x, y] = to(p.at);
    const on = p === picked;
    // Diamonds: no street has that shape. Hollow when the source places it roughly.
    const r = (on ? 7.5 : 4.2) * k;
    return `<path d="M${n(x)} ${n(y - r)}L${n(x + r)} ${n(y)}L${n(x)} ${n(y + r)}L${n(x - r)} ${n(y)}Z" fill="${on ? '#ffd23f' : p.vague ? c.ground : c.ink}" stroke="${on ? '#1c1b16' : p.vague ? c.ink : c.ground}" stroke-width="${n((on ? 2 : 1) * k)}"/>`;
  };
  const at = to(parcel.reduce<Pt>((s, p) => [s[0] + p[0] / parcel.length, s[1] + p[1] / parcel.length], [0, 0]));
  const svg = `<path d="${d(ways, to)}" fill="none" stroke="${c.line}" stroke-width="${n(0.8 * k)}"/>`
    + bands.map((b, i) => ({ b, i })).reverse().map(({ b, i }) => `<path d="${d(b, to)}" fill="none" stroke="${look[i].color}" stroke-width="${n(look[i].width * k)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')
    + places.filter((p) => p !== picked).map(spot).join('') + (picked ? spot(picked) : '')
    + `<circle cx="${n(at[0])}" cy="${n(at[1])}" r="${n(7 * k)}" fill="${c.accent}" stroke="${c.ground}" stroke-width="${n(2 * k)}"/><circle cx="${n(at[0])}" cy="${n(at[1])}" r="${n(2.2 * k)}" fill="${c.ground}"/>`
    + scale(half * 2, size, k, c);
  return { svg, back, to };
}
export const label = (x: number, y: number, size: number, s: string, fill: string, more = ''): string => `<text x="${n(x)}" y="${n(y)}" font-size="${size}" fill="${fill}" ${more}>${esc(s)}</text>`;
