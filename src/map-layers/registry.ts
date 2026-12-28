/**
 * Every layer of the main map, in the order of the list. To add one: a `ThemeMap` in src/context appears here by
 * itself, in the group named below; or write a `MapLayer` and put it in `OWN`. Its options (title, reach,
 * stops or surface) go in `HOW`.
 */

import { GROUPS as SHEETS } from '../context/themes';
import type { Cell } from '../context/geo';
import { prepared } from '../context/extracts';
import { NotCovered, type ThemeMap } from '../context/theme';
import { covered } from '../context/themes/population/squares';
import { sunPath, windAndSlope } from './around';
import { GROUPS, type Group, type MapLayer } from './model';
import { filets, heights, parisProtections, prescriptions, servitudes, zones } from './plu';
import { BUILT, fromTheme, idf, nearParis, type ThemeOptions } from './themes';
import { relief } from './relief';
import { roofs } from './roofs';
import { trees } from './tree-source';
import { nearStops, withPassages, withStops } from './transport';

const GROUP_OF: Record<string, Group> = { Environnement: 'Environnement', Transports: 'Transports', Population: 'Bâti et population', Logement: 'Bâti et population', Risques: 'Risques' };
const NESTED = 'Les surfaces s’emboîtent : leurs parts se recouvrent et ne s’additionnent pas.';
const nested: ThemeOptions['more'] = (d) => { d.legend = `${d.legend}. ${NESTED}`; };
const noise = (choice: string) => ({ id: 'bruit', title: 'Bruit routier', choice });
const people = (choice: string) => ({ id: 'population', title: 'Population (carrés INSEE de 200 m)', choice });
const HOW: Record<string, Partial<ThemeOptions>> = {
  'transports-arrets': { form: 'point', slot: 'arrets', skip: ['arrets', 'noms'], more: withStops },
  'transports-frequence': { form: 'point', slot: 'arrets', skip: ['noms'], more: withPassages, where: idf },
  'transports-a-pied': { reach: 1100, skip: ['arrets', 'noms'], more: (d, data) => { d.rows = d.rows.filter((r) => /^t\d$/.test(r.c.id)); d.lost = (data as { lost?: string }).lost; } },
  'transports-velo': { form: 'ligne' },
  'installations-classees': { form: 'point' },
  no2: { title: 'Air : dioxyde d’azote (NO₂)', where: idf },
  'prix-appartements': { reach: 1000, apart: true, skip: ['limites'], where: prepared },
  // Outlines were simplified one by one: where two overlap, the later one is kept, with a pale edge between classes.
  'formes-chaleur': { reach: 1000, more: (d) => { d.edges = true; }, where: prepared },
  'inondation-alea': { more: nested },
  'inondation-nappe': { more: nested },
  'bruit-lden': { family: noise('Jour et nuit (Lden)') },
  'bruit-ln': { family: noise('Nuit seule (Ln)') },
};

/** The sheets say "failed" where INSEE simply publishes nothing. */
const population = (m: ThemeMap): ThemeMap => ({ ...m, load: async (r) => {
  if (!covered(r.lon, r.lat)) throw new NotCovered('L’INSEE ne publie pas ces carrés pour ce territoire.');
  return m.load(r);
} });

/** The live map draws trees by species (`trees`), the sheet by height. */
const sheets = SHEETS.flatMap(({ name, maps }) => maps.filter((m) => m.id !== 'arbres-paris').map((m) => fromTheme(name === 'Population' ? population(m) : m, {
  ...(name === 'Population' && { family: people(m.title) }),
  group: GROUP_OF[name] ?? 'Bâti et population', ...(name === 'Population' ? { reach: 1000, apart: true } : {}), ...HOW[m.id],
})));
const built = { group: 'Bâti et population', apart: true } as const;
const OWN: MapLayer[] = [
  zones, prescriptions, servitudes, heights, filets, parisProtections, nearStops,
  fromTheme(BUILT.plein, built), fromTheme(BUILT.usage, built), fromTheme(BUILT.hauteur, built), fromTheme(BUILT.density, { ...built, more: (d, cells) => { const x = (cells as Cell[]).flatMap(({ box }) => [box.x0, box.x1]); d.side = Math.max(...x) - Math.min(...x); } }), roofs,
  fromTheme(BUILT.streets, { ...built, form: 'ligne' }),
  trees, relief, sunPath, windAndSlope, fromTheme(BUILT.age, { ...built, group: 'Histoire' }),
];

const PRODUCERS = ['IGN', 'OpenStreetMap', 'Géoportail de l’urbanisme', 'Ville de Paris', 'Géorisques', 'INSEE', 'Airparif', 'Île-de-France Mobilités', 'Météo-France', 'Open-Meteo', 'DRIEAT', 'Cerema', 'DGFiP',
  'Nantes Métropole', 'Métropole de Lyon', 'Bordeaux Métropole', 'Toulouse Métropole', 'Eurométropole de Strasbourg', 'Rennes Métropole'];
/** Producers named in a source, for the one credit line of the map (which drops repeats); the legend has the full text. */
export function creditOf(source: string, codeInsee: string): string[] {
  const s = source.toLowerCase();
  const all = PRODUCERS.filter((p) => s.includes(p.toLowerCase()) && (p !== 'Ville de Paris' || nearParis(codeInsee)) && (p !== 'DRIEAT' || idf(codeInsee)));
  return all.length ? all : [source.split(/[,.(]/)[0].trim()];
}

export const LAYERS: MapLayer[] = GROUPS.flatMap((g) => [...OWN, ...sheets].filter((l) => l.group === g));
export const layerById = (id: string): MapLayer | undefined => LAYERS.find((l) => l.id === id);
export const existsIn = (l: MapLayer, codeInsee: string): boolean => l.where?.(codeInsee) ?? true;
export const defaults = (codeInsee: string): string[] => LAYERS.filter((l) => existsIn(l, codeInsee) && (typeof l.on === 'function' ? l.on(codeInsee) : l.on)).map((l) => l.id);
