/**
 * Classes of the context maps. "Non renseigné" is always its own class: a missing
 * value never joins a real one. Limits are fixed, so that two sites compare.
 *
 * Colours are the dataviz skill's palette, checked with its validator on white:
 * the three hues (orange, blue, aqua) pass for all pairs, the blue ramps pass as
 * ordinal. More uses than hues exist, so each use also has its own hatching, which
 * is what tells them apart in greyscale. Hex, not tokens: a downloaded SVG has no
 * stylesheet, and paper is white in both themes.
 */

export const INK = '#1c1b16'; // --ink
export const MUTED = '#615c4d'; // --muted
export const HAIRLINE = '#c8c1ae'; // --hairline-2
export const PALE = '#ede9de'; // --surface-2
export const ACCENT = '#2f5170'; // --accent
export const PAPER = '#ffffff';
const ORANGE = '#f47230';
const BLUE = '#257de0';
const AQUA = '#00b894';
const RAMP5 = ['#84b9f3', '#519ced', '#2370cd', '#1757ac', '#0e3d7e'];
const RAMP6 = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96', '#0a2a57'];

export interface Klass {
  id: string;
  label: string;
  fill: string;
  hatch?: { color: string; kind: 'diagonal' | 'cross' | 'horizontal' | 'dots' };
  /** Missing value: always drawn with a dashed outline. */
  unknown?: boolean;
}

export interface Building {
  usage1: string | null;
  usage2: string | null;
  height: number | null;
  floors: number | null;
  /** ISO day the building appeared. */
  since: string | null;
  light: boolean;
}

const UNKNOWN: Klass = { id: 'inconnu', label: 'Non renseigné', fill: PALE, unknown: true };

export const SOLID: Klass[] = [
  { id: 'bati', label: 'Bâtiment', fill: INK },
  { id: 'leger', label: 'Construction légère ou ouverte (hangar, abri, auvent)', fill: '#928b79' },
];
export const solidClass = (b: Building): string => (b.light ? 'leger' : 'bati');

export const USES: Klass[] = [
  { id: 'logement', label: 'Logement', fill: ORANGE },
  { id: 'mixte', label: 'Plusieurs usages (souvent logement et commerce)', fill: ORANGE, hatch: { color: RAMP5[4], kind: 'diagonal' } },
  { id: 'commerce', label: 'Commerce, bureau, service, administration', fill: BLUE, hatch: { color: PAPER, kind: 'dots' } },
  { id: 'production', label: 'Industrie ou agriculture', fill: AQUA, hatch: { color: INK, kind: 'cross' } },
  { id: 'sport', label: 'Sport', fill: AQUA, hatch: { color: PAPER, kind: 'horizontal' } },
  { id: 'culte', label: 'Culte', fill: INK },
  { id: 'annexe', label: 'Annexe seule (garage, abri, local)', fill: HAIRLINE },
  UNKNOWN,
];

const USE_OF: Record<string, string> = {
  Résidentiel: 'logement', 'Commercial et services': 'commerce', Industriel: 'production', Agricole: 'production',
  Sportif: 'sport', Religieux: 'culte', Annexe: 'annexe',
};

/** IGN gives up to two uses, without saying which matters more. "Indifférencié" means not known. */
export function useClass(b: Building): string {
  const known = [...new Set([b.usage1, b.usage2].map((u) => USE_OF[u ?? '']).filter(Boolean))];
  const main = known.filter((u) => u !== 'annexe');
  return main.length > 1 ? 'mixte' : main[0] ?? known[0] ?? 'inconnu';
}

const steps = (ramp: string[], labels: string[]): Klass[] => labels.map((label, i) => ({ id: `c${i}`, label, fill: ramp[i] }));

const H = [6, 12, 18, 25, 50];
export const HEIGHTS: Klass[] = [
  ...steps(RAMP6, ['Moins de 6 m', '6 à 12 m', '12 à 18 m', '18 à 25 m', '25 à 50 m', '50 m et plus']), UNKNOWN,
];
const rank = (v: number, limits: number[]): string => `c${limits.filter((l) => v >= l).length}`;
/** Zero is how some records say "not measured". */
export const heightClass = (b: Building): string => (b.height !== null && b.height > 0 ? rank(b.height, H) : 'inconnu');

/** Less than 2.2 m or more than 6 m a floor: one of the two values is probably wrong. */
export const doubtfulHeight = (b: Building): boolean =>
  !!b.height && !!b.floors && b.height > 0 && b.floors > 0 && (b.height / b.floors < 2.2 || b.height / b.floors > 6);

const Y = [1850, 1915, 1949, 1975, 2000];
export const AGES: Klass[] = [
  ...steps([...RAMP6].reverse(), ['Avant 1850', '1850 à 1914', '1915 à 1948', '1949 à 1974', '1975 à 1999', 'Depuis 2000']), UNKNOWN,
];
export const yearOf = (b: Building): number | null => {
  const y = Number(/^(\d{4})/.exec(b.since ?? '')?.[1]);
  return y > 0 ? y : null;
};
export function ageClass(b: Building): string {
  const y = yearOf(b);
  return y === null ? 'inconnu' : rank(y, Y);
}

const D = [0.2, 0.4, 0.6, 0.8];
export const DENSITIES: Klass[] = [
  { id: 'vide', label: 'Aucun bâtiment', fill: PAPER },
  ...steps(RAMP5, ['Moins de 20 %', '20 à 40 %', '40 à 60 %', '60 à 80 %', '80 % et plus']),
];
export const densityClass = (share: number): string => (share > 0 ? rank(share, D) : 'vide');

const W = [4, 6, 9];
export const WIDTHS: Klass[] = [
  ...steps([RAMP5[0], RAMP5[1], RAMP5[2], RAMP5[4]], ['Moins de 4 m', '4 à 6 m', '6 à 9 m', '9 m et plus']),
  { id: 'chemin', label: 'Sentier, chemin ou escalier, largeur non renseignée', fill: INK, unknown: true },
  { id: 'inconnu', label: 'Rue, largeur non renseignée', fill: '#928b79', unknown: true },
];
export function widthClass(width: number | null, nature: string | null): string {
  if (width !== null && width > 0) return rank(width, W);
  return /sentier|chemin|escalier|empierrée/i.test(nature ?? '') ? 'chemin' : 'inconnu';
}
