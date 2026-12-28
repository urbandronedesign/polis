/** Panel pieces used by both walks: where to go, which state of the parcel, what stays unknown. */

import './shadewalk.css';
import { el } from '../../ui/dom';
import { fr } from '../form/draw';
import { button } from '../form/parts';
import { BEYOND, leafOn, type HourShare } from './shade';
import { LOOK } from './view';
import { GOALS, type Walk } from './session';

export const chip = (label: string, on: boolean, act: () => void): HTMLButtonElement => el('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: act }, label);
export const group = (title: string, ...all: HTMLElement[]): HTMLElement => el('div', { class: 'an-chips', role: 'group', 'aria-label': title }, el('span', {}, title), ...all);
export const metres = (m: number): string => `${fr(Math.max(10, Math.round(m / 10) * 10))} m`;

export function where(w: Walk): HTMLElement[] {
  const all = w.offered();
  const goal = GOALS.find((g) => g.id === w.goal)!;
  return [
    group('Aller vers', ...GOALS.map((g) => chip(g.label, g.id === w.goal, () => w.setGoal(g.id)))),
    all.length
      ? group('Les plus proches, en suivant les rues', ...all.map((p) => chip(`${p.name ? `${p.name}, ` : ''}${p.kind.toLowerCase()} : ${metres(p.m)}`, p === w.target, () => w.choose(p))))
      : el('p', { class: 'missing' }, `À moins de 1 000 m par les rues : ${goal.none} dans la source. Cela ne prouve pas qu’il n’y en a pas.`),
  ];
}
export const which = (w: Walk): HTMLElement => group('État de la parcelle', chip('Aujourd’hui', !w.project, () => w.setProject(false)), chip('Avec le projet', w.project, () => w.setProject(true)));

/** Nothing on the model, or something on its way: the same words for both. Null when the walk is there. */
export function before(w: Walk, intro: string, go: string): HTMLElement[] | null {
  const s = w.state;
  if (s.is === 'off') return [el('p', { class: 'srcline' }, intro), button(go, () => void w.start())];
  if (s.is === 'busy') return [el('p', { class: 'srcline', role: 'status' }, 'Recherche des rues et des lieux…'), button('Arrêter le calcul', w.stop)];
  if (s.is === 'failed') return [el('div', { class: 'missing', role: 'status' }, `Chemin non calculé (${s.text}).`), button('Réessayer', () => void w.start())];
  return null;
}
export function progress(w: Walk): HTMLElement[] {
  const s = w.state;
  return [
    ...(s.is === 'on' && s.lost.length ? [el('p', { class: 'missing' }, `Non récupéré : ${s.lost.join(' ; ')}.`), button('Chercher de nouveau', () => void w.start())] : []),
    ...(w.target && !w.path ? [el('p', { class: 'missing' }, 'Chemin non retrouvé le long des rues de l’IGN.')] : []),
    ...(w.status ? [el('p', { class: 'srcline', role: 'status' }, w.status)] : []),
    ...(w.failed ? [el('p', { class: 'missing', role: 'status' }, w.failed), button('Calculer de nouveau', w.retry)] : []),
  ];
}

/** Always in sight, not folded away. */
export function limits(w: Walk): string[] {
  const blind = w.blind();
  return [
    `Au-delà de la maquette (200 m autour de la parcelle), les immeubles ne sont pas chargés : ces parties du chemin sont « non calculées », ce qui ne veut pas dire au soleil. De même quand un immeuble de ${BEYOND} m hors de la maquette pourrait faire de l’ombre ; un bâtiment encore plus haut n’est pas prévu.`,
    `${w.trees.words()} ${w.trees.counted ? 'Hauteurs relevées en hiver, sans feuilles : les arbres paraissent plus maigres qu’en été, et l’ombre vraie peut être plus large. ' : ''}L’ombre des arbres situés hors de la maquette est inconnue.`,
    ...(blind ? [`${blind} bâtiment${blind > 1 ? 's' : ''} voisin${blind > 1 ? 's' : ''} sans hauteur connue : leur ombre manque.`] : []),
    'Le chemin suit le milieu des rues : un trottoir peut être à l’ombre et l’autre au soleil.',
  ];
}
export const method = (w: Walk): string[] => [
  'Polis prend le trajet le plus court le long des rues, chemins et escaliers de l’IGN, depuis la rue la plus proche de la parcelle. Il le coupe en morceaux d’environ 5 m et cherche, à 1,10 m du sol, si un immeuble, le relief ou un arbre cache le soleil.',
  'Chaque heure est une photo : le soleil est placé à l’heure juste, heure légale, et ne bouge pas pendant la marche. Sous 5° de hauteur du soleil, rien n’est calculé.',
  `${leafOn(w.day) ? 'À cette date, les arbres sont supposés en feuilles : un houppier laisse passer 3 % du soleil.' : 'À cette date, les arbres à feuilles caduques sont supposés nus : ils laissent passer environ la moitié du soleil et ne sont pas comptés comme de l’ombre.'} Feuilles supposées du 1er avril au 14 novembre.`,
  'Le ciel est supposé sans nuage. Ni auvents, ni stores, ni voitures. L’itinéraire le plus court n’est pas forcément le plus ombragé : Polis n’en compare pas d’autres.',
];
export function sources(w: Walk): string {
  const s = w.state;
  return ['Rues et bâtiments : IGN, BD TOPO ; relief et toits : IGN (Licence Ouverte 2.0).',
    w.goal === 'ecoles' ? `École : Insee, Base permanente des équipements ${s.is === 'on' ? s.bpeYear ?? '' : ''}, Licence Ouverte 2.0.` : `Arrêts et parcs : © contributeurs OpenStreetMap, ODbL${s.is === 'on' && s.osmDay ? `, état du ${s.osmDay.split('-').reverse().join('/')}` : ''}.`,
    w.trees.counted ? 'Arbres : villes, OpenStreetMap (ODbL) et LiDAR HD de l’IGN.' : '', 'Ombre : calcul de Polis, non comparé à des photos.'].filter(Boolean).join(' ');
}

export const goalOf = (w: Walk): string => { const p = w.target!; return `${p.kind.toLowerCase()}${p.name ? ` « ${p.name} »` : ''}`; };

/** Under the views while the walk is on the model, and under an exported picture. */
export function legend(strip: HTMLElement, w: Walk, now: HourShare | null, title: string, when: string): void {
  strip.hidden = !now || !w.target;
  if (!now || !w.target) return;
  strip.replaceChildren(
    el('div', { class: 'an-title' }, el('strong', {}, `${title}, vers : ${goalOf(w)}`), el('span', {}, `${when} à ${now.hour} h, ${w.project ? 'avec le projet' : 'aujourd’hui'}`)),
    el('ul', { class: 'an-rows' }, ...LOOK.flatMap((l, i) => (now.parts[i] > 0 ? [el('li', {}, el('span', { class: `an-swatch sw-swatch-${i}` }), l.name)] : []))),
    el('button', { type: 'button', class: 'btn an-off', onclick: w.stop }, 'Retirer'),
    el('p', { class: 'an-foot' }, `« Non calculé » ne veut pas dire au soleil. ${w.trees.words()} ${sources(w)}`));
}
