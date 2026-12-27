/**
 * What a standing person feels outdoors.
 * - Mean radiant temperature: the published equations of SOLWEIG 1D (Lindberg, Holmer & Thorsson 2008; Lindberg et al. 2016),
 *   for a standing cylinder. Ground and wall temperatures are ESTIMATED from the height of the sun, not measured,
 *   with UMEP's formula as corrected in 2021. By day only: nothing here estimates the heat surfaces give back at night.
 * - UTCI: the official polynomial (utci-terms.ts).
 * Pure.
 */

import { outside } from './sky';
import { UTCI_TERMS } from './utci-terms';

const D = Math.PI / 180;
const SIGMA = 5.67051e-8;
const K = 273.15;

/** Vapour pressure (kPa) of saturated air over water, Hardy 1998, as in the UTCI's own code. */
export function saturation(ta: number): number {
  const t = ta + K;
  const g = [-2.8365744e3, -6.028076559e3, 1.954263612e1, -2.737830188e-2, 1.6261698e-5, 7.0229056e-10, -1.8680009e-13];
  return Math.exp(g.reduce((s, c, i) => s + c * t ** (i - 2), 2.7150305 * Math.log(t))) * 1e-3;
}

/** Limits within which the polynomial was fitted. */
export const VALID = { ta: [-50, 50], gap: [-30, 70], wind: [0.5, 17], vapour: [0, 5] } as const;

/** `wind` at 10 m in open ground (m/s), `rh` in %. Null outside the limits; wind under 0.5 m/s counts as 0.5. */
export function utci(ta: number, tmrt: number, wind: number, rh: number): number | null {
  const pa = saturation(ta) * (rh / 100);
  const v = Math.max(VALID.wind[0], wind);
  const gap = tmrt - ta;
  const ok = (x: number, [a, b]: readonly [number, number]) => x >= a && x <= b;
  if (!ok(ta, VALID.ta) || !ok(gap, VALID.gap) || !ok(v, VALID.wind) || !ok(pa, VALID.vapour)) return null;
  const pow = [ta, v, gap, pa].map((x) => { const p = [1]; for (let i = 1; i < 7; i++) p.push(p[i - 1] * x); return p; });
  let s = 0;
  for (const { k, p } of UTCI_TERMS) s += k * pow[0][p[0]] * pow[1][p[1]] * pow[2][p[2]] * pow[3][p[3]];
  return s;
}

/** Official classes of thermal stress (Bröde et al. 2012), French wording. `from`: lower limit. */
export const STRESS = [
  { from: -Infinity, name: 'froid extrême' }, { from: -40, name: 'froid très fort' }, { from: -27, name: 'froid fort' }, { from: -13, name: 'froid modéré' },
  { from: 0, name: 'froid léger' }, { from: 9, name: 'pas de stress thermique' }, { from: 26, name: 'chaleur modérée' }, { from: 32, name: 'chaleur forte' },
  { from: 38, name: 'chaleur très forte' }, { from: 46, name: 'chaleur extrême' },
];
export const stressOf = (v: number): string => [...STRESS].reverse().find((s) => v >= s.from)!.name;

/** Ground materials with SOLWEIG's own figures: reflected share, emissivity, and how much warmer than the air in full sun. */
export const GROUNDS = {
  enrobe: { name: 'Enrobé sombre', albedo: 0.18, emissivity: 0.95, slope: 0.58, start: -9.78, peak: 15 },
  pave: { name: 'Pavé ou béton', albedo: 0.2, emissivity: 0.95, slope: 0.37, start: -3.41, peak: 15 },
  herbe: { name: 'Herbe', albedo: 0.16, emissivity: 0.94, slope: 0.21, start: -3.38, peak: 14 },
} as const;
export type GroundKind = keyof typeof GROUNDS;
const WALL = { albedo: 0.2, emissivity: 0.9, slope: 0.37, start: -3.41, peak: 15 };

/** The hour, the same for everyone on the site. */
export interface Hour {
  ta: number;
  rh: number;
  wind: number;
  dni: number;
  dhi: number;
  /** Degrees; its highest value that day; sunrise and now in solar time (h). */
  altitude: number;
  noon: number;
  sunrise: number;
  solar: number;
  day: number;
}

/** A cloudless total after Crawford & Duchon 1999, with the correction of Lindberg et al. 2008 for a low sun. 40 to 50° north. */
export function clearTotal(altitude: number, day: number, ta: number, rh: number): number {
  const c = Math.sin(altitude * D);
  if (c <= 0) return 0;
  const m = 35 * c * (1224 * c * c + 1) ** -0.5;
  const g = day > 335 || day <= 60 ? 2.7 : day <= 152 ? 2.95 : day <= 244 ? 2.77 : 2.71;
  const q = (17.27 * ta) / (237.7 + ta) + Math.log(Math.max(1, rh) / 100);
  const dew = ((237.7 * q) / (17.27 - q)) * 1.8 + 32;
  const u = Math.exp(0.1133 - Math.log(g + 1) + 0.0393 * dew);
  const scatter = 1.021 - 0.084 * (m * (0.000949 * 1013 + 0.051)) ** 0.5;
  return outside(day) * c * scatter * (1 - 0.077 * (u * m) ** 0.3) * 0.935 ** m;
}
const lowSun = (altitude: number) => 0.1473 * Math.log(Math.max(0.1, altitude)) + 0.3454;
/** 1 = cloudless. */
export const clearness = (ghi: number, altitude: number, day: number, ta: number, rh: number): number =>
  Math.min(1, Math.max(0, ghi / Math.max(1e-6, clearTotal(altitude, day, ta, rh)) + 1 - lowSun(altitude)));

/** Share of the walls around in the shade: a round courtyard of the same sky view (Lindberg et al. 2008). */
export function shadedWalls(altitude: number, svf: number): number {
  if (altitude <= 0) return 1;
  const tan = Math.tan(Math.asin(Math.sqrt(Math.min(1, Math.max(0, 1 - svf - 0.001)))));
  if (tan < 1e-3) return 0;
  const zen = Math.tan((90 - altitude) * D);
  const ha = 2 / (tan * zen);
  const xa = 1 - ha;
  const ba = 1 / tan;
  let u = 0;
  if (xa < 0) {
    const qa = zen / 2;
    const za = Math.sqrt(Math.max(0, ba * ba - (qa * qa) / 4));
    const phi = Math.atan(za / qa);
    u = 2 * ba * xa * ((Math.sin(phi) - phi * Math.cos(phi)) / (1 - Math.cos(phi)));
  }
  const lit = 2 * ba * ha + u;
  return Math.min(1, Math.max(0, (2 * Math.PI * ba - lit) / (2 * Math.PI * ba)));
}

const warmer = (g: { slope: number; start: number; peak: number }, h: Hour): number =>
  Math.max(0, (g.slope * h.noon + g.start) * Math.sin(((h.solar - h.sunrise) / (g.peak - h.sunrise)) * (Math.PI / 2)));

/**
 * `sun`: share of the beam reaching the person (0 shade, 1 full sun). `svf`: sky view of a level surface at 1.1 m;
 * `side`: sky seen by an upright one, all directions averaged (0.5 in the open). The sun must be up.
 */
export function radiant(h: Hour, sun: number, svf: number, side: number, ground: GroundKind): number {
  const g = GROUNDS[ground];
  const s = Math.sin(h.altitude * D);
  const ghi = h.dni * s + h.dhi;
  const clear = clearness(ghi, h.altitude, h.day, h.ta, h.rh);
  const shaded = shadedWalls(h.altitude, svf);

  // Surfaces: warmer than the air only in the sun, less so under cloud.
  const tg = warmer(g, h) * clear * sun;
  const tw = warmer(WALL, h) * clear * (1 - shaded);

  // Short waves.
  const walls = WALL.albedo * (ghi * (1 - shaded) + h.dhi * shaded);
  const down = h.dni * sun * s + h.dhi * svf + walls * (1 - svf);
  const back = g.albedo * down;
  const around = h.dhi * side + walls * (0.5 - side) + back * 0.5;
  // Long waves. Clear-sky emissivity after Prata 1996; cloud closes the sky towards a black body.
  const t4 = (t: number) => SIGMA * (t + K) ** 4;
  const e = 6.107 * 10 ** ((7.5 * h.ta) / (237.3 + h.ta)) * (h.rh / 100);
  const w = (46.5 * e) / (h.ta + K);
  const clearE = 1 - (1 + w) * Math.exp(-Math.sqrt(1.2 + 3 * w));
  const c = clear < 0.95 ? 1 - clear : 0;
  const sky = (clearE * (1 - c) + c) * t4(h.ta);
  const wall = WALL.emissivity * t4(h.ta + tw) + (1 - WALL.emissivity) * clearE * t4(h.ta);
  const lDown = svf * sky + (1 - svf) * wall;
  const lUp = g.emissivity * t4(h.ta + tg);
  const lSide = side * sky + (0.5 - side) * wall + 0.5 * lUp;

  const [absK, absL] = [0.7, 0.95];
  const got = absK * (h.dni * sun * Math.cos(h.altitude * D) * 0.28 + (down + back) * 0.06 + 4 * around * 0.22)
    + absL * ((lDown + lUp) * 0.06 + 4 * lSide * 0.22);
  return (got / (absL * SIGMA)) ** 0.25 - K;
}

/** Between buildings the wind is often much weaker than at the station: this share of it stands for a sheltered place. */
export const SHELTER = 0.3;
/** UTCI with the station's wind, and with a sheltered place's: the truth is somewhere between, nobody has measured where. */
export function felt(h: Hour, tmrt: number): [number, number] | null {
  const a = utci(h.ta, tmrt, h.wind, h.rh);
  const b = utci(h.ta, tmrt, Math.max(VALID.wind[0], SHELTER * h.wind), h.rh);
  return a === null || b === null ? null : [a, b];
}
/** Wind weighs at least as much as sun or shade: a map of one wind would then compare nothing. */
export function windDecides(h: Hour, ground: GroundKind): boolean {
  const [sun, shade] = [1, 0].map((s) => felt(h, radiant(h, s, 1, 0.5, ground)));
  return !sun || !shade || Math.abs(shade[0] - shade[1]) >= sun[0] - shade[0];
}
/** The official word, only when both winds give the same. */
export const stressIn = (a: number, b: number): string | null => (stressOf(a) === stressOf(b) ? stressOf(a) : null);
