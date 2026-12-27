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
  { id: 'plu', ask: 'Que dit le PLU ?', limit: 'Ce que montre le plan. Les règles écrites se lisent et se confirment dans Règles.',
    layers: (code) => ['plu-zones', 'plu-servitudes', 'plu-prescriptions', ...(code.startsWith('75') ? ['plu-filets', 'plu-paris'] : [])] },
  { id: 'ombre', ask: 'Où est l’ombre ?', limit: 'Ce qui fait de l’ombre : hauteurs, arbres, course du soleil. L’ombre heure par heure est dans Volume.',
    layers: () => ['bati-hauteurs', 'arbres', 'soleil-vent-pente'] },
  { id: 'passage', ask: 'Comment vient-on ici ?', limit: 'Arrêts, lignes et pistes cyclables. Personne n’a compté les piétons : à observer sur place.',
    layers: (code) => [stops(code), 'transports-velo', 'bati-rues'] },
  { id: 'eau', ask: 'Où va l’eau ?', limit: 'Pentes et zones inondables publiées. Les réseaux et la nature du sol ne sont pas connus.',
    layers: () => ['inondation-plan', 'relief-courbes'] },
  { id: 'vegetal', ask: 'Où sont les arbres et les jardins ?', limit: 'Les arbres privés manquent aux inventaires des villes.',
    layers: () => ['espaces-verts', 'arbres'] },
  { id: 'bruit', ask: 'Qu’est-ce qui fait du bruit ?', limit: 'Bruit des routes, calculé et non mesuré. Ni les cours, ni les terrasses, ni le chantier.',
    layers: (code) => ['bruit-lden', stops(code), 'installations-classees'] },
  { id: 'tissu', ask: 'De quand date le quartier ?', limit: 'Dates du fichier de l’IGN, souvent approchées. Les périmètres de monuments sont ceux de la parcelle.',
    layers: () => ['bati-epoques', 'plu-servitudes'] },
  { id: 'habitants', ask: 'Qui habite autour ?', limit: 'Carrés de 200 m, données de 2015 : un quartier, jamais un immeuble.',
    layers: () => ['pop-densite', 'arrets-proches'] },
];

export const sameSet = (a: string[], b: string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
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
  const layers = [...new Set(o.layers)].filter((id): id is string => {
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
