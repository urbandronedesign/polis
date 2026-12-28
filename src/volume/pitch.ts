/**
 * A sloped roof on a drawn volume: one slope or two, over the last floor. Its walls stop at the eaves (`topOf`), the roof
 * stands above. One plane, or two that meet halfway, over the whole outline whatever its shape: no hips, no valleys, no
 * eaves overhang; those would need a true solid modeller. Pure: no DOM, no three.js, no page (the project file reads it).
 */

import type { Block } from './blocks';
import type { Pt } from './frame';

export interface Pitch {
  slopes: 1 | 2;
  /** Degrees counter-clockwise from east: where the water runs. With two slopes, this way and the opposite one. */
  way: number;
  /** What the person gave, kept when the volume is stretched: the angle, or the height from eaves to ridge. */
  by: 'angle' | 'hauteur';
  /** Degrees or metres. */
  value: number;
}
export const PITCH_LIMITS = { angle: [1, 60], hauteur: [0.1, 20] } as const;

const turned = (deg: number) => Math.round((((deg % 360) + 360) % 360) * 1e4) / 1e4;

/** From any file: null when it cannot be read; the volume is then flat. */
export function readPitch(v: unknown): Pitch | null {
  const { slopes, way, by, value } = (v ?? {}) as Partial<Pitch>;
  if ((slopes !== 1 && slopes !== 2) || (by !== 'angle' && by !== 'hauteur') || typeof way !== 'number' || !Number.isFinite(way) || typeof value !== 'number') return null;
  const [lo, hi] = PITCH_LIMITS[by];
  return value >= lo && value <= hi ? { slopes, way: turned(way), by, value } : null;
}

export interface Lie {
  /** Across the ridge, downhill. */
  d: Pt;
  /** Ends of the outline along `d`, and the ridge. */
  lo: number;
  hi: number;
  mid: number;
  /** From eaves to ridge, m. */
  rise: number;
  /** Degrees. */
  angle: number;
}
export function lieOf(outline: Pt[], roof: Pitch): Lie {
  const a = (roof.way * Math.PI) / 180;
  const d: Pt = [Math.cos(a), Math.sin(a)];
  const along = outline.map((p) => p[0] * d[0] + p[1] * d[1]);
  const [lo, hi] = [Math.min(...along), Math.max(...along)];
  const run = Math.max(0.01, (hi - lo) / roof.slopes);
  const rise = roof.by === 'angle' ? run * Math.tan((roof.value * Math.PI) / 180) : roof.value;
  return { d, lo, hi, mid: (lo + hi) / 2, rise, angle: (Math.atan(rise / run) * 180) / Math.PI };
}
/** Height of the roof above the eaves, over a point. */
export function overEaves(l: Lie, slopes: 1 | 2, [x, y]: Pt): number {
  const s = Math.min(1, Math.max(0, (x * l.d[0] + y * l.d[1] - l.lo) / (l.hi - l.lo || 1)));
  return l.rise * (slopes === 1 ? 1 - s : 1 - Math.abs(2 * s - 1));
}

/** Metres above the eaves of the highest point; 0 for a flat roof. */
export const riseOf = (b: Pick<Block, 'outline' | 'roof'>): number => (b.roof ? lieOf(b.outline, b.roof).rise : 0);

/** Top line of a cut through the volume between two distances from `a` along `u`: [distance, metres above the eaves]. */
export function profile(b: Block, a: Pt, u: Pt, from: number, to: number): Pt[] {
  const { roof } = b;
  if (!roof) return [[from, 0], [to, 0]];
  const l = lieOf(b.outline, roof);
  const at = (t: number): Pt => [a[0] + u[0] * t, a[1] + u[1] * t];
  const across = u[0] * l.d[0] + u[1] * l.d[1];
  const ridge = roof.slopes === 2 && Math.abs(across) > 1e-6 ? (l.mid - a[0] * l.d[0] - a[1] * l.d[1]) / across : NaN;
  return [from, ...(ridge > from && ridge < to ? [ridge] : []), to].map((t): Pt => [t, overEaves(l, roof.slopes, at(t))]);
}

/** The roof after the volume was turned or mirrored by `f`. */
export function carriedPitch(roof: Pitch, f: (p: Pt) => Pt): Pitch {
  const a = (roof.way * Math.PI) / 180;
  const [o, q] = [f([0, 0]), f([Math.cos(a), Math.sin(a)])];
  return { ...roof, way: turned((Math.atan2(q[1] - o[1], q[0] - o[0]) * 180) / Math.PI) };
}

const fr = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** For the panel; null for a flat roof. */
export function pitchText(b: Block): string | null {
  if (!b.roof) return null;
  const { rise, angle } = lieOf(b.outline, b.roof);
  return `${b.roof.slopes === 1 ? 'Un pan' : 'Deux pans'}, ${fr(angle, 0)}° (${fr(Math.tan((angle * Math.PI) / 180) * 100, 0)} %), faîtage à ${fr(rise)} m au-dessus de l’égout`;
}
/** Said with the roof: where the slope counts, and where it does not. */
export const PITCH_NOTE = 'La pente compte dans les vues 3D, le soleil et les ombres calculés, le plan, la coupe et le DXF. Elle ne compte pas dans la somme des planchers (combles et hauteur sous 1,80 m ignorés), ni dans le cas d’essai de recul, compté au haut des étages, ni dans le vent et les particules, qui voient le volume jusqu’à l’égout. L’ombre reçue par ce toit est dessinée à plat sur le plan. Pas de croupe, de noue ni de débord de toit.';
