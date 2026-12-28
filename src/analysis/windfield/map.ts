/** The wind at 1.5 m as a sheet, a legend and shapes laid on the model: few classes, words before figures. Pure. */

import { INK, PALE, type Klass } from '../../context/classes';
import type { Poly } from '../../context/geo';
import { theme } from '../../context/theme';
import type { Pt } from '../../volume/frame';
import { heading, ratioAt, SHOWN, TERRAINS, type Terrain, type Wind } from './site';
import { LIMIT } from './stream';

export type View = 'actuel' | 'projet' | 'ecart';
export interface WindMap {
  view: View;
  actuel: Wind;
  projet: Wind | null;
  /** Sector the wind comes from: « SO ». */
  name: string;
  from: number;
  terrain: Terrain;
  unknown: number;
  /** « Météo-France, station Paris-Montsouris…, 2020-2024 »; null when the rose is not known: the direction was then only chosen. */
  rose: string | null;
}

export const LIMITS = [1 / 3, 2 / 3, 1];
const BLUES = ['#84b9f3', '#257de0', '#0f4a96', '#0a2a57'];
export const CLASSES: Klass[] = [
  'Très freiné : moins d’un tiers du vent d’un terrain dégagé',
  'Freiné : d’un tiers à deux tiers',
  'Un peu freiné : de deux tiers à autant',
  'Accéléré : plus fort que sur un terrain dégagé',
].map((label, i) => ({ id: `c${i}`, label, fill: BLUES[i] }));
export const classOf = (v: number): number => LIMITS.filter((l) => v >= l).length;

/**
 * Smaller changes than this share of the open wind are not told. Checked on AIJ case E (Niigata, 64 points within 100 m,
 * 16 directions, before and after three buildings): at 0.2 a rise said was a rise 98 % of the time (215 cases) and 52 % of
 * the real rises were seen; a fall said was a fall 67 % of the time (111 cases), hence its hatching and its words.
 */
export const CHANGE = 0.2;
export const CHANGES: Klass[] = [
  { id: 'plus', label: 'Plus venté avec le projet', fill: '#f47230' },
  { id: 'pareil', label: 'Pas de changement net', fill: '#ede9de' },
  { id: 'moins', label: 'Moins venté selon le calcul, mais peu sûr', fill: '#ffffff', hatch: { color: '#257de0', kind: 'diagonal' } },
];
export const changeOf = (d: number): number => (d >= CHANGE ? 0 : d <= -CHANGE ? 2 : 1);

/** Too narrow for the grid: said, never left to pass for a calm place. */
export const BLIND: Klass = { id: 'inconnu', label: 'Non calculé : passage ou cour trop étroits', fill: PALE, unknown: true };
const NO_VALUE = 9;

/** Class of each point, −1 in a building or beyond the circle. */
function classed(d: WindMap): Int8Array {
  const { ratio, blind } = d.view === 'actuel' || !d.projet ? d.actuel : d.projet;
  return Int8Array.from(ratio, (v, i) => {
    // A change needs both states: not calculated today is not calculated, unless the project stands there.
    if (blind[i] || (d.view === 'ecart' && !Number.isNaN(v) && d.actuel.blind[i])) return NO_VALUE;
    if (d.view !== 'ecart' || !d.projet) return Number.isNaN(v) ? -1 : classOf(v);
    const c = v - d.actuel.ratio[i];
    return Number.isNaN(c) ? -1 : changeOf(c);
  });
}
/** Points of one class side by side make one rectangle. */
function rects(c: Int8Array, w: Wind, k: number): Poly[] {
  const out: Poly[] = [];
  const h = w.step / 2 + 0.02;
  for (let j = 0; j < w.n; j++) for (let i = 0; i < w.n; i++) {
    if (c[j * w.n + i] !== k) continue;
    const from = i;
    while (i + 1 < w.n && c[j * w.n + i + 1] === k) i++;
    const [x0, x1, y] = [from * w.step - SHOWN - h, i * w.step - SHOWN + h, j * w.step - SHOWN];
    out.push({ ring: [[x0, y - h], [x1, y - h], [x1, y + h], [x0, y + h]], holes: [] });
  }
  return out;
}
/** Outside the circle, on the side the wind comes from. */
function arrow(from: number): Poly {
  const a = heading(from);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const at = (along: number, side: number): Pt => [along * c - side * s, along * s + side * c];
  const [tail, neck, tip] = [-SHOWN - 40, -SHOWN - 18, -SHOWN - 4];
  return { ring: [at(tail, -2.5), at(neck, -2.5), at(neck, -8), at(tip, 0), at(neck, 8), at(neck, 2.5), at(tail, 2.5)], holes: [] };
}

const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
export const CHECKS = [
  'Vérifié sur trois maquettes mesurées en soufflerie au Japon (jeu de données ouvert de l’AIJ, licence CC BY 4.0) : un immeuble seul, neuf blocs, et un vrai quartier de Niigata.',
  'Dans le vrai quartier (64 points, 16 directions de vent), sur 100 lectures, 52 tombent dans la bonne classe et 97 à une classe près. Répondre « Freiné » partout aurait donné 54 bonnes classes : la valeur d’un point ne prouve rien, lisez les grandes zones et comparez.',
  'Le calcul se trompe surtout derrière les immeubles, dans les rues étroites et au ras des angles. Une cour ou un passage de moins de 8 m est mal vu.',
];
/** Said beside the map of what the project changes. */
export const CHANGE_WORDS = 'En soufflerie, une hausse annoncée par le calcul était réelle 98 fois sur 100, mais le calcul n’a vu qu’une hausse nette sur deux. Une baisse annoncée n’était réelle que 2 fois sur 3 : n’en tirez rien.';
export const NOTES = [
  'Un immeuble haut dévie le vent vers le bas et sur ses côtés ; une rue dans l’axe du vent le laisse passer ; une cour fermée en reçoit souvent moins.',
  'Le rapport compare deux vents à la même hauteur, 1,50 m : celui de ce point et celui d’un terrain dégagé comme une station météo, au même moment. Il ne dépend pas de la force du vent.',
  'Non comptés : les arbres, la pente du terrain, la forme des toits, les balcons, les voitures, l’air chaud qui monte.',
  'Une moyenne dans le temps : les rafales passagères ne sont pas montrées.',
];

export const streetMap = theme<WindMap>({
  id: 'vent-rues',
  title: 'Vent entre les immeubles, à 1,50 m du sol',
  legend: 'Part du vent d’un terrain dégagé · part du sol montré',
  source: 'Calcul de Polis',
  scale: 1000,
  streetNames: true,
  advice: LIMIT,
  missing: 'Vent entre les immeubles : non calculé',
  load: () => Promise.reject(new Error('le calcul se lance dans l’étape Volume')),
  draw(d, t) {
    const list = d.view === 'ecart' ? CHANGES : CLASSES;
    const c = classed(d);
    const all = c.reduce((s, v) => s + +(v >= 0), 0);
    const lost = c.includes(NO_VALUE);
    const share = (k: number) => { const v = (100 * c.reduce((s, x) => s + +(x === k), 0)) / (all || 1); return v > 0 && v < 1 ? 'moins de 1 %' : `${fr(v)} %`; };
    const state = { actuel: 'aujourd’hui', projet: 'avec le projet', ecart: 'ce que le projet change' }[d.view];
    return {
      body: list.map((k, i) => t.areas(k, rects(c, d.actuel, i))).join('') + t.areas(BLIND, rects(c, d.actuel, NO_VALUE)) + t.areas({ id: 'fleche', label: '', fill: INK }, [arrow(d.from)]),
      rows: [...list.map((k, i) => ({ c: k, value: share(i) })), ...(lost ? [{ c: BLIND, value: share(NO_VALUE) }] : [])],
      legend: `Vent de ${d.name}, ${state} · part du sol montré, à moins de ${SHOWN} m`,
      notes: [LIMIT, ...(d.view === 'ecart' ? [CHANGE_WORDS] : []), ...CHECKS, ...NOTES,
        `Vent d’arrivée : ${TERRAINS[d.terrain].name} (catégorie ${d.terrain} de l’Eurocode 1), d’après les bâtiments à moins de 200 m.`,
        ...(d.unknown ? [`${fr(d.unknown)} bâtiment${d.unknown > 1 ? 's' : ''} sans hauteur connue : non compté${d.unknown > 1 ? 's' : ''}.`] : [])],
      source: `Calcul approché de Polis (mailles de 4 m), bâtiments IGN BD TOPO.${d.rose ? ` Directions du vent : ${d.rose}.` : ''}`,
    };
  },
});

/** What a point says. No figure: the class is all that the checks allow. */
export function read(d: WindMap, p: Pt): string | null {
  if (Math.hypot(...p) > SHOWN) return `Le vent n’est montré qu’à moins de ${SHOWN} m de la parcelle.`;
  const [a, b] = [ratioAt(d.actuel, p), d.projet ? ratioAt(d.projet, p) : NaN];
  const say = (v: number) => CLASSES[classOf(v)].label.split(' :')[0].toLowerCase();
  if (d.view === 'ecart') return Number.isNaN(a - b) ? `${BLIND.label}, ou bâtiment.` : `Avec le projet : ${CHANGES[changeOf(b - a)].label.toLowerCase().replace(' avec le projet', '')}. Aujourd’hui : ${say(a)}. Projet : ${say(b)}.`;
  const v = d.view === 'projet' ? b : a;
  return Number.isNaN(v) ? `${BLIND.label}, ou bâtiment.` : `${CLASSES[classOf(v)].label}, par vent de ${d.name}. En un point, près d’une lecture sur deux se trompe de classe : regardez la zone autour.`;
}
