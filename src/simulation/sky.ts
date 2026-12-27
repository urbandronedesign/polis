/**
 * Light from the sky and the sun on a tilted surface. Published methods only:
 * - Erbs, Klein & Duffie 1982: share of diffuse light in a measured hourly total;
 * - Hay & Davies 1980: part of the diffuse light comes from around the sun, the rest evenly from the whole sky;
 * - ESRA (Rigollier, Bauer & Wald 2000): cloudless sky, from the Linke turbidity.
 * No light reflected by the ground or by façades: said on screen. Pure.
 */

const D = Math.PI / 180;
export const SOLAR_CONSTANT = 1361;

/** W/m² facing the sun above the atmosphere. */
export const outside = (dayOfYear: number): number => SOLAR_CONSTANT * (1 + 0.03344 * Math.cos(((2 * Math.PI) / 365.25) * dayOfYear - 0.048869));

export const dayOfYear = (t: Date): number => Math.floor((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000) + 1;

/** Diffuse share of an hour's total. `kt`: total ÷ what falls outside the atmosphere. */
export function erbs(kt: number): number {
  if (kt <= 0.22) return 1 - 0.09 * kt;
  if (kt <= 0.8) return 0.9511 - 0.1604 * kt + 4.388 * kt ** 2 - 16.638 * kt ** 3 + 12.336 * kt ** 4;
  return 0.165;
}

export interface Beam {
  /** W/m² facing the sun, and on level ground from the sky alone. */
  dni: number;
  dhi: number;
}
/** Below this height (sine) an hour's total is taken as diffuse: dividing by almost nothing would invent a beam. */
const LOW = Math.sin(2 * D);

export function split(ghi: number, sine: number, day: number): Beam {
  if (!(ghi > 0)) return { dni: 0, dhi: 0 };
  if (sine < LOW) return { dni: 0, dhi: ghi };
  const top = outside(day);
  const dhi = ghi * erbs(Math.min(1, ghi / (top * sine)));
  // More beam than a very clear sky lets through is a sign of a wrong hour, not of a brighter sun.
  const dni = Math.min((ghi - dhi) / sine, 0.8 * top);
  return { dni, dhi: ghi - dni * sine };
}

/** Hay & Davies: the light around the sun is added to the beam; what is left comes evenly from the sky. */
export function aroundSun({ dni, dhi }: Beam, sine: number, day: number): { beam: number; even: number } {
  const a = Math.min(1, dni / outside(day));
  const moved = dhi * a;
  if (sine < LOW) return { beam: dni, even: dhi };
  return { beam: dni + moved / sine, even: dhi - moved };
}

/** Typical turbidity of a large European town; the usual maps give 2.5 (clean winter air) to 5 (summer haze). */
export const LINKE = 3.5;

export function clearSky(altitudeDeg: number, day: number, metres = 0, linke = LINKE): Beam {
  if (altitudeDeg <= 0) return { dni: 0, dhi: 0 };
  const top = outside(day);
  const s = Math.sin(altitudeDeg * D);
  // Air mass after Kasten & Young 1989, less with height.
  const m = Math.exp(-metres / 8434.5) / (s + 0.50572 * (altitudeDeg + 6.07995) ** -1.6364);
  const rayleigh = m <= 20 ? 1 / (6.6296 + 1.7513 * m - 0.1202 * m ** 2 + 0.0065 * m ** 3 - 0.00013 * m ** 4) : 1 / (10.4 + 0.718 * m);
  const dni = top * Math.exp(-0.8662 * linke * m * rayleigh);
  const trd = -1.5843e-2 + 3.0543e-2 * linke + 3.797e-4 * linke ** 2;
  let a0 = 2.6463e-1 - 6.1581e-2 * linke + 3.1408e-3 * linke ** 2;
  if (a0 * trd < 2e-3) a0 = 2e-3 / trd;
  const a1 = 2.0402 + 1.8945e-2 * linke - 1.1161e-2 * linke ** 2;
  const a2 = -1.3025 + 3.9231e-2 * linke + 8.5079e-3 * linke ** 2;
  return { dni, dhi: Math.max(0, top * trd * (a0 + a1 * s + a2 * s * s)) };
}

/** Directions spread evenly over the sky, each for the same share of it: [east, north, up], one after another. */
export const SKY = 256;
export function skyDirections(n = SKY): Float32Array {
  const out = new Float32Array(3 * n);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) / n;
    const r = Math.sqrt(1 - z * z);
    out.set([r * Math.cos(i * golden), r * Math.sin(i * golden), z], 3 * i);
  }
  return out;
}
