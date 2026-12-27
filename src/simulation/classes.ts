/** Classes and colours of the maps: one hue each, steps told apart by lightness; felt temperature has a neutral middle. Pure. */

import type { Layer, MapKind } from './engine';
import type { PeriodId } from './days';

export interface Scale {
  /** With its unit. */
  title: string;
  unit: string;
  digits: number;
  /** Lower limits, the first one is -Infinity or 0. */
  from: number[];
  colours: string[];
  labels: string[];
}
const fr = (v: number) => v.toLocaleString('fr-FR').replace('-', '−');
const ranges = (from: number[], unit: string) => from.map((a, i) => (i + 1 < from.length ? `${fr(a)} à ${fr(from[i + 1])} ${unit}` : `${fr(a)} ${unit} et plus`));

/** Hours of direct sun. A sunny June day has 14: the classes go on to 12. Lightness (L*) 19 to 94 by steps of 9. */
export const SUN_FROM = [0, 1, 2, 3, 4, 6, 8, 10, 12];
const SUN = ['#4a2600', '#653900', '#804d00', '#99640a', '#b07d2c', '#c5984f', '#d8b374', '#ebcf9b', '#ffebc0'];
const LIGHT = ['#4f2f0c', '#744713', '#99621f', '#bb8033', '#d8a24f', '#f0c778'];
const SKY_BLUE = ['#16304a', '#2b4f70', '#4a7499', '#7399ba', '#a3bfd6', '#d6e4ef'];
/** Gained, nothing changes, then little to much is lost. */
const MORE = '#e8935a';
const SAME = '#dbdad6';
const LOSS = [SAME, '#d9c8fd', '#ab79f5', '#8451c9', '#5f279e', '#340060'];

/** No direct sun at all is a class of its own: less than a 10-minute step. */
const NONE = 0.05;
const NO_SUN = '#241505';

/** °C. The limits of the official classes, cut in two or three for a finer reading. */
const FELT = [-Infinity, -13, -6, 0, 4.5, 9, 17.5, 26, 29, 32, 35, 38, 42, 46];
const FELT_COLOURS = ['#1b3a58', '#386388', '#5f8bb0', '#8fb0cc', '#bdd0e0', '#e4e3df', '#d3d2cd', '#f3b98f', '#e8935a', '#d06f2e', '#ad4f12', '#843705', '#5c2402', '#361300'];

/** With the project, the present state, the empty parcel, and what the project changes to one or the other. */
export type View = 'avec' | 'actuel' | 'sans' | 'ecart' | 'ecart-actuel';
export const isGap = (v: View): boolean => v.startsWith('ecart');

/** Value of a cell in a view; a gap is what the project takes away, negative when it adds. NaN: nothing there. */
export function valueIn(l: Pick<Layer, 'values' | 'before' | 'current'>, view: View, i: number): number {
  if (view === 'avec') return l.values[i];
  const old = (view === 'actuel' || view === 'ecart-actuel' ? l.current : l.before)?.[i] ?? NaN;
  return isGap(view) ? old - l.values[i] : old;
}

export function scaleOf(map: MapKind, view: View, period: PeriodId, day: string): Scale {
  const from = view === 'ecart-actuel' ? 'par rapport à l’état actuel' : 'par rapport à la parcelle vide';
  /** `f`: 0, then the smallest change told, then the others. */
  const gap = (title: string, unit: string, digits: number, f: number[], names: string[]): Scale => ({
    title: `${title}, ${from}`, unit, digits, from: [-Infinity, -f[1], ...f.slice(1)], colours: [MORE, ...LOSS], labels: [`gain : ${names[0]} et plus`, `sans changement (moins de ${names[0]})`, ...names.slice(1).map((x) => `perte : ${x}`)],
  });
  const gaps = (title: string, unit: string, f: number[]) => gap(title, unit, 0, f, [`${fr(f[1])} ${unit}`, ...ranges(f, unit).slice(1)]);
  if (map === 'ressenti') {
    const name = `Confort${/-0[5-9]-/.test(day) ? ' d’été' : ''} : `;
    // Both ways: shade cools, taking a tree or a wall away warms.
    if (isGap(view)) return { title: `${name}ce que le projet change (indice UTCI, estimation), ${from}`, unit: '°C', digits: 0, from: [-Infinity, -3, -1, 1, 3, 6, 9], colours: ['#ad4f12', MORE, ...LOSS.slice(0, 5)], labels: ['3 °C et plus : plus chaud', '1 à 3 °C : plus chaud', 'sans changement (moins de 1 °C)', ...['1 à 3 °C', '3 à 6 °C', '6 à 9 °C', '9 °C et plus'].map((x) => `${x} : plus frais`)] };
    return {
      title: `${name}soleil ou ombre (indice UTCI, estimation)`, unit: '°C', digits: 0, from: FELT, colours: FELT_COLOURS,
      labels: FELT.map((a, i) => (i === 0 ? 'moins de −13 °C' : FELT[i + 1] === undefined ? `${fr(a)} °C et plus` : `${fr(a)} à ${fr(FELT[i + 1])} °C`)),
    };
  }
  if (map === 'ciel') {
    if (isGap(view)) return gaps('Part de ciel : ce que le projet change', 'points', [0, 2, 5, 10, 20, 30]);
    const f = [0, 10, 20, 35, 50, 75];
    return { title: 'Part de ciel visible (une façade dégagée en voit 50 %)', unit: '%', digits: 0, from: f, colours: SKY_BLUE, labels: ranges(f, '%') };
  }
  if (map === 'rayonnement') {
    const year = period === 'annee';
    if (isGap(view)) return gaps('Rayonnement : ce que le projet change', 'kWh/m²', year ? [0, 25, 50, 100, 200, 400] : period === 'hiver' ? [0, 5, 10, 20, 40, 60] : [0, 10, 25, 50, 100, 200]);
    // A winter gives a tenth of the year: its own classes.
    const f = year ? [0, 200, 400, 600, 800, 1000] : period === 'hiver' ? [0, 20, 40, 60, 90, 120] : [0, 50, 100, 200, 300, 400];
    return { title: `Rayonnement solaire reçu, ${year ? 'par an' : 'sur la saison'}`, unit: 'kWh/m²', digits: 0, from: f, colours: LIGHT, labels: ranges(f, 'kWh/m²') };
  }
  const per = map === 'saison' ? ', par jour, moyenne de la période' : '';
  if (isGap(view)) return gap(`Soleil direct possible : ce que le projet change${per}`, 'h', 1, [0, 0.25, 0.5, 1, 2, 3], ['15 min', '15 à 30 min', '30 min à 1 h', '1 à 2 h', '2 à 3 h', '3 h et plus']);
  return { title: `Soleil direct possible (ciel sans nuage)${per}`, unit: 'h', digits: 1, from: [0, NONE, ...SUN_FROM.slice(1)], colours: [NO_SUN, ...SUN], labels: ['0 h', 'moins de 1 h', ...ranges(SUN_FROM, 'h').slice(1)] };
}
/** Class of a value. */
export function classIn(s: Scale, v: number): number {
  let i = 0;
  while (i + 1 < s.from.length && v >= s.from[i + 1] - 1e-6) i++;
  return i;
}
/** What must be read with a map, on the screen and under an exported picture. */
export function warningOf(map: MapKind): string {
  if (map === 'rayonnement') return 'Lumière réfléchie non comptée : façades sous-estimées, surtout au nord et dans les cours.';
  if (map === 'ressenti') return 'Pour comparer deux endroits à la même heure. Vent de la station, températures du sol et des murs estimées : la valeur peut changer de plusieurs degrés. Ce n’est pas la température qu’il fera.';
  return '';
}
