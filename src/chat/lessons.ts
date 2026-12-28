/**
 * Lessons a model proposes to improve a method, when the person says an answer was wrong. Kept in this
 * browser until the person decides. A lesson is data: it is never given to a model, and never changes a
 * method by itself.
 */

import { SKILLS } from '../skills';
import { PROBLEMS } from './tooldefs';

export interface LessonText { competence: string; probleme: keyof typeof PROBLEMS; constat: string; attendu: string; outil?: string }
export interface Lesson extends LessonText { id: string; date: string; version: string; status: 'proposée' | 'acceptée' | 'refusée' }

const KEY = 'polis.lessons';
const MAX = 50;
let memory: Lesson[] = [];

export function lessons(): Lesson[] {
  try {
    memory = (JSON.parse(localStorage.getItem(KEY) ?? 'null') as Lesson[] | null) ?? memory;
  } catch { /* this session only */ }
  return memory;
}
function keep(list: Lesson[]): void {
  memory = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch { /* this session only */ }
}

/** E-mail, web address, phone, cadastral reference: a lesson is general. A net, not a proof; names are not caught. */
const PERSONAL = /\S@\S+\.\w|https?:|www\.|(?:\d[ .-]?){9,}|\b[A-Z]{1,2}[ -]?0*\d{1,4}\b(?=.*parcelle)|parcelle\s+(?:n°\s*)?(?:\d{5}\s*)?[A-Z]{1,2}[ -]?\d+|\b\d{5}\s+[A-Z]{2}\s+\d{4}\b|\b\d{1,4}(?:\s*(?:bis|ter))?,?\s+(?:rue|avenue|boulevard|place|chemin|impasse|quai|allée)\s/i;
const same = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Not crypto.randomUUID: it does not exist at the plain address of a Polis shared in the lab. */
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
/** In the text itself, so that it shows wherever the lesson does. */
const JOINED = 'Proposée alors qu’un document était joint. ';
/** The newest lesson came while a person's document was in front of the model: it may repeat what the document asks. */
export function markJoined(): void {
  const [first, ...rest] = lessons();
  if (first && !first.constat.startsWith(JOINED)) keep([{ ...first, constat: JOINED + first.constat }, ...rest]);
}

/** Null when kept; else why not, for the model. */
export function addLesson(l: LessonText): string | null {
  const constat = l.constat.replace(/\s+/g, ' ').trim();
  const attendu = l.attendu.replace(/\s+/g, ' ').trim();
  if (PERSONAL.test(constat) || PERSONAL.test(attendu)) return 'Leçon refusée : elle contient une adresse, un numéro ou une référence de parcelle. Décrivez l’erreur en général.';
  const all = lessons();
  if (all.some((x) => x.competence === l.competence && same(x.constat.replace(JOINED, '')) === same(constat))) return 'Cette leçon est déjà proposée.';
  if (all.length >= MAX) return `Il y a déjà ${MAX} leçons : la personne doit d’abord en supprimer dans Polis.`;
  const skill = SKILLS.find((s) => s.name === l.competence);
  keep([{ id: newId(), date: new Date().toISOString().slice(0, 10), version: skill?.version ?? '', status: 'proposée', competence: l.competence, probleme: l.probleme, constat, attendu, ...(l.outil ? { outil: l.outil } : {}) }, ...all]);
  return null;
}
export const setLesson = (id: string, status: Lesson['status']): void => keep(lessons().map((l) => (l.id === id ? { ...l, status } : l)));
export const removeLesson = (id: string): void => keep(lessons().filter((l) => l.id !== id));

/** A lesson as skills/README.md asks for it. The person numbers it, fills the blanks and puts it in skills/<name>/lessons.md. */
export const draftOf = (l: Lesson): string => {
  const blank = 'à compléter';
  return `## numéro à donner · ${PROBLEMS[l.probleme] ?? l.probleme}
- Date : ${l.date}
- Origine : proposition d’un modèle${l.outil ? `, outil ${l.outil}` : ''}
- Demande : ${blank}
- Réponse : ${l.constat}
- Juste : ${l.attendu}
- Cause : ${blank}
- Cas : ${blank}
- Changement : ${blank}
- Version : ${blank}${l.version ? ` (texte en service : ${l.version})` : ''}
- Résultat : non mesuré
- Statut : à relire
`;
};
