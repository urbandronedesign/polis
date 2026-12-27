/** Words, colours and the four answers shared by the risk maps. */

import { signedArea, type Pt } from '../../../volume/frame';
import { HAIRLINE, INK, PAPER, type Klass } from '../../classes';
import type { Box, Poly } from '../../geo';
import type { ThemeRow, ThemeTools } from '../../theme';
import type { Zone } from './brgm';

export const INDICATIVE = 'Information indicative, sans valeur réglementaire. À vérifier dans le document officiel.';
export const NOTHING = 'aucune zone cartographiée par cette source ici, cela ne veut pas dire aucun risque';
export const GEORISQUES = 'Géorisques (État, BRGM), Licence Ouverte 2.0';
/** For the sets whose licence was not read at the source. */
export const GEORISQUES_UNREAD = 'Géorisques (État, BRGM), licence à confirmer';

/**
 * What a source says of a place. The fourth answer, "not retrieved", is `load` throwing: the sheet is then not drawn.
 * `hors` is only for sources that publish the ground they cover.
 */
export type Answer = { is: 'zone' | 'hors' | 'non-couvert'; text: string };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** Keeps French punctuation with its word when a line is cut. */
export const tidy = (s: string): string => s.replace(/« /g, '«\u00a0').replace(/ ([»:;?!%])/g, '\u00a0$1');
export const say = (a: Answer): string => tidy(`${cap(a.text)}${/[.…]$/.test(a.text) ? '' : '.'}`);
/** The key line of the sheet. */
export const onParcel = (a: Answer, parcel: Poly[]): string => tidy(`${parcel.length ? 'Parcelle' : 'Lieu'} : ${say(a)}`);

// Fills are drawn at 80 %, so that buildings show through; the legend shows the same colour as seen on white.
// The colours seen (84b9f3, 519ced, 3370cd, 33407b; f4733d, 337de0, 33b894) pass the dataviz validator.
export const RAMP = ['#65a7f0', '#2583e9', '#004cc1', '#00105a'];
export const ORANGE = '#f1500c';
export const BLUE = '#005dd8';
export const GREEN = '#00a679';
const VEIL = 0.8;
export const veil = (svg: string): string => `<g opacity="${VEIL}">${svg}</g>`;
const seen = (hex: string): string => (/^#\w{6}$/.test(hex)
  ? `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * VEIL + 255 * (1 - VEIL)).toString(16).padStart(2, '0')).join('')}` : hex);
export const row = (c: Klass, value = '', mark?: ThemeRow['mark']): ThemeRow => ({ c: { ...c, label: tidy(c.label), fill: seen(c.fill) }, value, mark });

const turned = (r: Pt[], up: boolean): Pt[] => (signedArea(r) > 0 === up ? r : [...r].reverse());
/**
 * A class of areas whose shapes may overlap. `ThemeTools.areas` puts them in one even-odd path, where two flooded
 * areas one over the other would leave a hole: here the overlap stays filled.
 */
export function paint(t: ThemeTools, c: Klass, polys: Poly[]): string {
  if (!polys.length) return '';
  const d = polys.map((p) => t.path([{ ring: turned(p.ring, true), holes: p.holes.map((h) => turned(h, false)) }])).join('');
  // Without the white edge that `areas` puts around each shape: it would show between two pieces of one zone.
  const hatching = c.hatch ? t.areas({ ...c, id: `${c.id}-hachures`, fill: 'none' }, polys).replace(/ stroke="[^"]*" stroke-width="0.1"/, '') : '';
  return `${c.fill === 'none' ? '' : `<path id="${c.id}" d="${d}" fill="${c.fill}" fill-rule="nonzero"/>`}${hatching}`;
}

const n = (v: number): string => String(+v.toFixed(2));
/** White box: nothing published here. */
export const blank = (label: string): ThemeRow => ({
  c: { id: 'vide', label: tidy(label), fill: PAPER }, value: '',
  swatch: (x, y, w, h) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${PAPER}" stroke="${HAIRLINE}" stroke-width="0.2"/>`,
});

const GREY = '#928b79';
export const NOT_COVERED: Klass = { id: 'non-couvert', label: 'Non couvert par cette source', fill: 'none', hatch: { color: GREY, kind: 'diagonal' } };
/** Everything on the sheet but `covered`. Where two covers overlap the hatching comes back: wrong only on the safe side. */
export const notCovered = (covered: Poly[], b: Box): Poly[] => [{
  ring: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]], holes: covered.flatMap((p) => [p.ring, ...p.holes]),
}];
/** Dashed limit, for perimeters. */
export const limit = (t: ThemeTools, polys: Poly[], color = INK): string =>
  (polys.length ? `<path d="${t.path(polys)}" fill="none" stroke="${color}" stroke-width="${n(0.35 * t.k)}" stroke-dasharray="${n(2 * t.k)} ${n(1 * t.k)}"/>` : '');
export const dots = (t: ThemeTools, c: Klass, at: Pt[], r = 1): string => {
  const s = at.map((p) => t.put(p)).map(([x, y]) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r * t.k)}"/>`).join('');
  return s && `<g id="${c.id}" fill="${seen(c.fill)}" stroke="${PAPER}" stroke-width="${n(0.2 * t.k)}">${s}</g>`;
};
export const cut = (s: string, max: number): string => (s.length <= max ? s : `${s.slice(0, max).replace(/[\s,;:]+\S*$/, '')}…`);
export const frDay = (iso: string): string => iso.split('-').reverse().join('/');
export const inside = (p: Pt, b: Box): boolean => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;

// ---- Zones of the State's risk prevention plans ----

/** From the mildest kind of rule to the hardest, as named by the national base. The sheet draws no conclusion from it. */
export const KINDS: (Klass & { type: string })[] = [
  { id: 'hors-alea', type: 'Prescriptions hors zone d’aléa', label: '« Prescriptions hors zone d’aléa »', fill: RAMP[0] },
  { id: 'prescriptions', type: 'Prescriptions', label: '« Prescriptions »', fill: RAMP[1] },
  { id: 'interdiction', type: 'Interdiction', label: '« Interdiction »', fill: RAMP[2] },
  { id: 'interdiction-stricte', type: 'Interdiction stricte', label: '« Interdiction stricte »', fill: RAMP[3] },
];
export const OTHER_KIND: Klass = { id: 'autre-type', label: 'Zone d’un autre type, ou type non précisé', fill: GREY, hatch: { color: PAPER, kind: 'dots' } };
export const kindOf = (z: Zone): Klass => KINDS.find((k) => k.type === z.type) ?? OTHER_KIND;

/** Name of a zone as the plan writes it: never what it allows. */
function own(z: Zone, max: number): string {
  const name = z.name || z.code;
  if (!name) return 'zone réglementée, nom non récupéré';
  const code = z.code && !name.toLowerCase().includes(z.code.toLowerCase()) ? ` (${z.code})` : '';
  return `${/^zone/i.test(name) ? '' : 'zone '}« ${cut(name, max)} »${code}`;
}
function planOf(z: Zone): string {
  const state = z.state ? z.state.toLowerCase() : '';
  return [z.plan, [state, z.date].filter(Boolean).join(' le ')].filter(Boolean).join(', ');
}
export const nameOf = (z: Zone, max = 400): string => [own(z, max), planOf(z)].filter(Boolean).join(' · ');
/** Zones of one plan together, so that the plan is named once. */
export function namesOf(all: Zone[], max: number): string[] {
  const by = new Map<string, Set<string>>();
  for (const z of all) by.set(planOf(z), (by.get(planOf(z)) ?? new Set()).add(own(z, max)));
  return [...by].map(([p, n]) => [[...n].join(' + '), p].filter(Boolean).join(' · '));
}
