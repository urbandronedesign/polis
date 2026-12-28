/**
 * « Ma synthèse » and « Prévoir, mesurer, comparer »: what the student writes. Polis fills nothing in and judges nothing.
 *
 * A link keeps the words and the source of the fact as they were when it was made: the printed page never changes behind
 * the student's back, and the screen says when Polis now says something else.
 *
 * Seldom more than 20 kB, under its own key beside the drawing's. The file may come from anyone: `readSynthesis`
 * keeps only known fields, each checked.
 */

import { keep } from '../data/keep';

export const COLUMNS = [
  { id: 'forces', title: 'Forces', ask: 'Ce que ce lieu a déjà de bon pour un projet.' },
  { id: 'contraintes', title: 'Contraintes', ask: 'Ce que le projet devra respecter ou supporter.' },
  { id: 'questions', title: 'Questions', ask: 'Ce que vous ne savez pas encore, et comment le savoir.' },
] as const;
export type ColumnId = (typeof COLUMNS)[number]['id'];
export const PER_COLUMN = 3;
export const MAX_TEXT = 280;
export const MAX_LINKS = 3;
export const MAX_WHY = 120;
/** A rule comes with its whole quote. */
export const MAX_FACT = 4000;

export const SUBJECTS = [
  { id: 'soleil', title: 'Soleil', ask: 'Où sera le soleil à midi en hiver ? Quelle partie de la parcelle sera à l’ombre ?', facts: /^(soleil-|ombre$|jour-)/, answers: true, none: '' },
  { id: 'vent', title: 'Vent', ask: 'De quel côté vient le vent le plus souvent ? Où sera-t-on à l’abri ?', facts: /^vent$/, answers: true, none: 'Le vent n’a pas été récupéré.' },
  { id: 'bruit', title: 'Bruit', ask: 'D’où viendra le bruit ? À quel moment de la journée ?', facts: /^vu-.*bruit/, answers: false, none: 'Polis n’a pas de chiffre du bruit pour cette parcelle. Une carte du bruit se trouve dans les couches de l’étape Site.' },
  { id: 'heures', title: 'Heures de passage', ask: 'À quelle heure y aura-t-il le plus de monde ? Qui passera ?', facts: /^$/, answers: false, none: 'Polis n’a pas de comptage des passants : seule votre visite peut répondre.' },
] as const;
export type SubjectId = (typeof SUBJECTS)[number]['id'];

export interface Link {
  kind: 'fait' | 'observation';
  id: string;
  label: string;
  text: string;
  source: string;
  date: string;
}
export interface Entry {
  text: string;
  links: Link[];
  /** Under a strength or a constraint: what the fact shows here. Under a question: how to find out. Absent in older files. */
  why?: string;
}
export interface Compared {
  /** Written before Polis's data were shown here. */
  before: string;
  /** Polis's figures were hidden all the time it was written. Absent: not known (older files). */
  blind?: boolean;
  /** When the box was opened, or the prediction kept; it then stays as it was. Null: not yet. */
  shownAt: string | null;
  /** Seen or measured on site. */
  after: string;
  links: Link[];
}
export interface Synthesis {
  version: 1;
  author: string;
  entries: Record<ColumnId, Entry[]>;
  compared: Record<SubjectId, Compared>;
}

const map = <K extends string, V>(ids: readonly { id: K }[], of: (id: K) => V) => Object.fromEntries(ids.map(({ id }) => [id, of(id)])) as Record<K, V>;
export const blankSynthesis = (): Synthesis => ({
  version: 1, author: '',
  entries: map(COLUMNS, () => Array.from({ length: PER_COLUMN }, () => ({ text: '', links: [] }))),
  compared: map(SUBJECTS, () => ({ before: '', shownAt: null, after: '', links: [] })),
});
export const isBlank = (s: Synthesis): boolean =>
  !s.author && Object.values(s.entries).flat().every((e) => !e.text.trim() && !e.why?.trim() && !e.links.length) && Object.values(s.compared).every((c) => !c.before.trim() && !c.after.trim() && !c.shownAt && !c.links.length);

// --- reading what may come from anyone ------------------------------------------

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Words only: no control character, none of those that hide or turn a text round, no half character left by the cut. */
export const clean = (v: unknown, max: number): string => (typeof v !== 'string' ? '' : v.slice(0, max * 4).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ').slice(0, max).replace(/\p{Cs}/gu, ''));
const oneLine = (v: unknown, max: number): string => clean(v, max).replace(/\s+/g, ' ').trim();

function readLinks(v: unknown): Link[] {
  if (!Array.isArray(v)) return [];
  const out = new Map<string, Link>();
  for (const x of v.slice(0, 50)) {
    if (!obj(x) || (x.kind !== 'fait' && x.kind !== 'observation')) continue;
    const link: Link = { kind: x.kind, id: oneLine(x.id, 120), label: oneLine(x.label, 120), text: oneLine(x.text, MAX_FACT), source: oneLine(x.source, 240), date: oneLine(x.date, 60) };
    // Without its words or its source, it would look like a fact and be none.
    if (link.id && link.text && link.source && out.size < MAX_LINKS) out.set(`${link.kind} ${link.id}`, link);
  }
  return [...out.values()];
}
/** Null when it is not a synthesis at all. */
export function readSynthesis(v: unknown): Synthesis | null {
  if (!obj(v) || v.version !== 1) return null;
  const entries = obj(v.entries) ? v.entries : {};
  const compared = obj(v.compared) ? v.compared : {};
  const own = (o: Record<string, unknown>, k: string) => (Object.hasOwn(o, k) ? o[k] : undefined);
  return {
    version: 1, author: oneLine(v.author, 40),
    entries: map(COLUMNS, (id) => {
      const list = own(entries, id);
      return Array.from({ length: PER_COLUMN }, (_, i): Entry => {
        const e = Array.isArray(list) ? (list[i] as unknown) : null;
        if (!obj(e)) return { text: '', links: [] };
        const why = clean(e.why, MAX_WHY);
        return { text: clean(e.text, MAX_TEXT), links: readLinks(e.links), ...(why ? { why } : {}) };
      });
    }),
    compared: map(SUBJECTS, (id): Compared => {
      const c = own(compared, id);
      if (!obj(c)) return { before: '', shownAt: null, after: '', links: [] };
      const at = typeof c.shownAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(c.shownAt) && !Number.isNaN(Date.parse(c.shownAt)) ? c.shownAt : null;
      return { before: clean(c.before, MAX_TEXT), shownAt: at, after: clean(c.after, MAX_TEXT), links: readLinks(c.links), ...(typeof c.blind === 'boolean' ? { blind: c.blind } : {}) };
    }),
  };
}

// --- keeping it -----------------------------------------------------------------

/** One working copy per parcel: src/project/parts.ts takes it into the project and brings it back (part.ts). */
export const synthesisKey = (parcelId: string): string => `polis.synthese.${parcelId}`;
export function loadSynthesis(parcelId: string, store: Storage = localStorage): Synthesis | null {
  try { return readSynthesis(JSON.parse(store.getItem(synthesisKey(parcelId)) ?? 'null')); } catch { return null; }
}
/** Something is there that cannot be read: it must not be written over without a word. */
export const unreadable = (parcelId: string, store: Storage = localStorage): boolean => store.getItem(synthesisKey(parcelId)) !== null && !loadSynthesis(parcelId, store);
/** False when the browser is full: the drawing is never pushed out to make room. */
export function saveSynthesis(parcelId: string, s: Synthesis, store: Storage = localStorage): boolean {
  if (isBlank(s)) { store.removeItem(synthesisKey(parcelId)); return true; }
  // What is written is what will be read again, no more.
  return keep(synthesisKey(parcelId), JSON.stringify(readSynthesis(s)), store);
}

/** Strengths and constraints written without anything behind them. A question needs none. */
export const unproven = (s: Synthesis): number => [...s.entries.forces, ...s.entries.contraintes].filter((e) => e.text.trim() && !e.links.length).length;

/** The student's own sentences, as they wrote them, to start a brief from. Empty when nothing is written. */
export function sentencesFor(s: Synthesis): string {
  return COLUMNS.flatMap(({ id, title }) => {
    const said = s.entries[id].map((e) => e.text.trim()).filter(Boolean);
    return said.length ? [`${title} :\n${said.map((t) => `- ${t.replace(/\n+/g, ' ')}`).join('\n')}`] : [];
  }).join('\n\n');
}
