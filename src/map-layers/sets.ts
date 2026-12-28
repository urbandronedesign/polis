/** Layers chosen by a question, and what this computer remembers of the reader's choice. Pure but for the two storage calls. */

import { keep } from '../data/keep';
import { idf } from './themes';

export interface Question {
  id: string;
  /** As a student would ask it. */
  ask: string;
  /** What the map does not say, in one line: a set must not promise the whole answer. */
  limit: string;
  /** One surface at most, checked in the tests. */
  layers(codeInsee: string): string[];
}

const stops = (code: string) => (idf(code) ? 'transports-frequence' : 'transports-arrets');
export const QUESTIONS: Question[] = [
  { id: 'plu', ask: 'Que dit le PLU ?', limit: 'Ce que montre le plan, à vérifier. Les règles écrites se lisent et se confirment dans Règles.',
    layers: (code) => ['plu-hauteurs', 'plu-zones', 'plu-servitudes', 'plu-prescriptions', ...(code.startsWith('75') ? ['plu-filets', 'plu-paris'] : [])] },
  { id: 'ombre', ask: 'Qu’est-ce qui fait de l’ombre ?', limit: 'Hauteurs, arbres et course du soleil. L’ombre heure par heure est dans Volume.',
    layers: () => ['bati-hauteurs', 'arbres', 'soleil'] },
  { id: 'passage', ask: 'Comment vient-on ici ?', limit: 'Arrêts, lignes et pistes cyclables. Personne n’a compté les piétons : à observer sur place.',
    layers: (code) => [stops(code), 'transports-velo', 'bati-rues'] },
  { id: 'eau', ask: 'D’où peut venir l’eau ?', limit: 'Crue publiée et pentes. La nappe a sa propre carte, au 1:25 000 : « Remontée de nappe et caves », dans Risques. Ni les réseaux ni la nature du sol ne sont connus.',
    layers: () => ['inondation-plan', 'relief-courbes'] },
  { id: 'vegetal', ask: 'Où sont les arbres et les jardins ?', limit: 'Les arbres privés manquent aux inventaires des villes.',
    layers: () => ['espaces-verts', 'arbres'] },
  { id: 'bruit', ask: 'Qu’est-ce qui fait du bruit ?', limit: 'Routes seulement, bruit calculé et non mesuré. Les stations sont là pour repère. Ni trains, ni cours, ni terrasses, ni chantiers.',
    layers: (code) => ['bruit-lden', stops(code)] },
  { id: 'tissu', ask: 'De quand date le quartier ?', limit: 'Dates du fichier de l’IGN, souvent approchées. La légende dit combien de bâtiments n’en ont pas.',
    layers: () => ['bati-epoques'] },
  { id: 'bati', ask: 'Comment le quartier est-il bâti ?', limit: 'Emprises au sol et largeurs de chaussée. Ni façades, ni matériaux, ni largeur de mur à mur.',
    layers: () => ['bati-pleins', 'bati-rues'] },
  { id: 'habitants', ask: 'Qui habite autour ?', limit: 'Carrés de 200 m, données de 2021 à Paris et Nantes Métropole, de 2015 ailleurs : un quartier, jamais un immeuble.',
    layers: () => ['pop-densite'] },
];

export const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
/** What a layer helps to answer, for its card. */
export const questionsOf = (id: string): string[] => QUESTIONS.filter((q) => ['75111', '93066', '44109'].some((code) => q.layers(code).includes(id))).map((q) => q.ask);
/** The question whose layers are exactly those shown. */
export const askedBy = (active: string[], codeInsee: string): Question | undefined => QUESTIONS.find((q) => sameSet(q.layers(codeInsee), active));

/** Surfaces only. No paler choice: at 0.65 some 30 class and background pairs take the colour of another class (truth.test.ts). */
export const VEILS = [{ value: 0.8, name: 'Avec le plan' }, { value: 1, name: 'Pleines' }] as const;

export interface Saved { layers: string[]; veils: Record<string, number> }
const KEY = 'polis.layers';

/** Only what is still true: an unknown layer, two surfaces at once or a strange opacity is left out. */
export function cleaned(v: unknown, all: { id: string; slot?: string }[]): Saved | null {
  const o = v as { layers?: unknown; veils?: unknown } | null;
  if (!o || typeof o !== 'object' || !Array.isArray(o.layers)) return null;
  const slots = new Set<string>();
  // One layer until 27 December 2026, two since.
  const layers = [...new Set(o.layers.flatMap((id: unknown) => (id === 'soleil-vent-pente' ? ['soleil', 'vent-pente'] : [id])))].filter((id): id is string => {
    const l = all.find((x) => x.id === id);
    if (!l || (l.slot && slots.has(l.slot))) return false;
    if (l.slot) slots.add(l.slot);
    return true;
  });
  const veils = Object.fromEntries(Object.entries(o.veils && typeof o.veils === 'object' ? o.veils : {}).filter(([id, x]) => all.some((l) => l.id === id) && VEILS.some((k) => k.value === x)));
  return { layers, veils };
}
export function readSaved(all: { id: string; slot?: string }[], store: Pick<Storage, 'getItem'> = localStorage): Saved | null {
  try { return cleaned(JSON.parse(store.getItem(KEY) ?? 'null'), all); } catch { return null; }
}
export const writeSaved = (s: Saved): boolean => keep(KEY, JSON.stringify(s));
export function forget(): void { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } }
