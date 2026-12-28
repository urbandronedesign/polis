/** What the student wrote about the buildings that stand on the parcel, as an optional part of the project (src/project/parts.ts). Nothing here needs a page. */

import type { Part } from '../../project/parts';

/** Polis asks, the student answers. The ids are in the project files, for ever. */
export const QUESTIONS = [
  { id: 'structure', title: 'La structure', ask: 'Qu’est-ce qui porte le bâtiment ? Qu’avez-vous vu sur place : fissures, humidité, appuis ? Que faudrait-il faire vérifier ?' },
  { id: 'lumiere', title: 'La lumière', ask: 'Quelle est l’épaisseur du bâtiment ? Quelles pièces ont une fenêtre, et de quel côté ?' },
  { id: 'niveaux', title: 'Les hauteurs d’étage', ask: 'Quelle hauteur sous plafond avez-vous mesurée ? Quels usages permet-elle, ou empêche-t-elle ?' },
  { id: 'memoire', title: 'La mémoire du lieu', ask: 'Que raconte ce bâtiment du quartier ? Qui le connaît, qui s’en sert, que perdrait la rue sans lui ?' },
  { id: 'chantier', title: 'Le sol et les arbres', ask: 'Que coûteraient les travaux au sol et aux arbres : terre remuée, racines, sol aujourd’hui planté, matériaux à évacuer ?' },
] as const;
export type QuestionId = (typeof QUESTIONS)[number]['id'];

export interface Answers {
  keep: string;
  demolish: string;
  answers: Partial<Record<QuestionId, string>>;
}
/** By BD TOPO identifier. */
export interface Existing { buildings: Record<string, Answers> }

export const MAX_TEXT = 900;
const MAX_BUILDINGS = 20;
const NAME = /^[\w-]{1,60}$/;

export const existingKey = (parcelId: string): string => `polis.existant.${parcelId}`;
export const noAnswers = (): Answers => ({ keep: '', demolish: '', answers: {} });
export const isBlank = (a: Answers): boolean => ![a.keep, a.demolish, ...Object.values(a.answers)].some((t) => t?.trim());

const text = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : '');
const plain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function readExisting(v: unknown): Existing | null {
  if (!plain(v) || !plain(v.buildings)) return null;
  const buildings: Existing['buildings'] = {};
  for (const [id, b] of Object.entries(v.buildings).slice(0, MAX_BUILDINGS)) {
    if (!NAME.test(id) || !plain(b)) continue;
    const from = plain(b.answers) ? b.answers : {};
    const answers: Answers['answers'] = {};
    for (const q of QUESTIONS) { const t = text(from[q.id]); if (t) answers[q.id] = t; }
    const a: Answers = { keep: text(b.keep), demolish: text(b.demolish), answers };
    if (!isBlank(a)) buildings[id] = a;
  }
  return { buildings };
}

export const existingPart: Part<Existing> = {
  name: 'existant', label: 'la fiche « Garder ou démolir ? »', version: 1, maxText: 400_000, slot: existingKey,
  read: (v) => readExisting(v),
};

// --- in the browser ---------------------------------------------------------------

/** `bad`: something is written there and cannot be read. It must not be replaced without a word. */
export function loadExisting(parcelId: string, store: Storage = localStorage): { data: Existing; bad: boolean } {
  let raw: string | null = null;
  try {
    raw = store.getItem(existingKey(parcelId));
    const data = raw === null ? { buildings: {} } : readExisting(JSON.parse(raw));
    if (data) return { data, bad: false };
  } catch { /* said by `bad` */ }
  return { data: { buildings: {} }, bad: raw !== null };
}

/** Writes one building over what is there now. False when it could not be written. */
export function saveAnswers(parcelId: string, building: string, a: Answers, store: Storage = localStorage): boolean {
  try {
    const { data, bad } = loadExisting(parcelId, store);
    if (bad) return false;
    if (isBlank(a)) delete data.buildings[building];
    else if (!data.buildings[building] && Object.keys(data.buildings).length >= MAX_BUILDINGS) return false;
    else data.buildings[building] = a;
    if (Object.keys(data.buildings).length) store.setItem(existingKey(parcelId), JSON.stringify(readExisting(data)));
    else store.removeItem(existingKey(parcelId));
    return true;
  } catch { return false; }
}
