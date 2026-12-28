/**
 * The conversations with the assistant, in the list of the library. Each belongs to a project, or to a parcel while
 * there is none. Not in the .polis files, never served to the lab.
 */

import { CHAT_ID, fold, MAX_TALK, MAX_TITLE, readTalk, titleOf, wordsOf, type ListedTalk } from '../../src/chat/history';
import { line } from '../../src/library/asset';

/** Version 3 of the list. No link to `project`: one that is not saved yet may already have conversations. */
export const CHAT_TABLE = `CREATE TABLE chat (id TEXT PRIMARY KEY, project TEXT, parcel TEXT NOT NULL, title TEXT NOT NULL, model TEXT NOT NULL, created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL, turns INTEGER NOT NULL, rev INTEGER NOT NULL, words TEXT NOT NULL, content TEXT NOT NULL) STRICT;`;

type Row = Record<string, string | number | null>;
type Values = (string | number | null)[];
export interface Sql { row(sql: string, ...v: Values): Row | undefined; rows(sql: string, ...v: Values): Row[]; run(sql: string, ...v: Values): number; tx<T>(work: () => T): T; now(): string }
/** Refusals are given back, for library.ts to say. */
export type Refuse = (message: string, status: number) => Error;

export function chatsOf({ row, rows, run, tx, now }: Sql, refuse: Refuse) {
  const known = (id: string) => { if (!CHAT_ID.test(id)) throw refuse('Conversation inconnue.', 404); return id; };
  return {
    /** Newest first. `all`: of every project. */
    list(o: { project?: string; parcel?: string; all?: boolean; q?: string }): ListedTalk[] {
      const found = rows(`SELECT c.id, c.title, c.parcel, c.model, c.updated_at, c.turns, p.name AS name${o.q ? ', c.words' : ''} FROM chat c LEFT JOIN project p ON p.id = c.project
        WHERE ?1 = 1 OR c.project = ?2 OR (c.project IS NULL AND c.parcel = ?3) ORDER BY c.updated_at DESC, c.id`, o.all ? 1 : 0, o.project ?? null, o.parcel ?? '');
      const terms = fold(o.q ?? '').split(/\s+/).filter(Boolean);
      return found.filter((r) => { const text = terms.length ? `${fold(String(r.title))}\n${r.words}` : ''; return terms.every((t) => text.includes(t)); })
        .map((r) => ({ id: String(r.id), title: String(r.title), parcel: String(r.parcel), project: r.name as string | null, by: String(r.model), updatedAt: String(r.updated_at), turns: Number(r.turns) }));
    },
    read(id: string): { text: string; rev: number; title: string } {
      const r = row('SELECT content, rev, title FROM chat WHERE id = ?', known(id));
      if (!r) throw refuse('Cette conversation n’est plus dans la bibliothèque.', 404);
      return { text: String(r.content), rev: Number(r.rev), title: String(r.title) };
    },
    /** `rev`: the one this page has; 0 for a new one. Refused when another window went on meanwhile (409) or erased it (404). */
    save(id: string, text: string, rev: number): { rev: number } {
      known(id);
      if (text.length > MAX_TALK) throw refuse('Cette conversation est trop longue pour être gardée. Commencez-en une nouvelle.', 413);
      const t = readTalk(text);
      if (!t) throw refuse('Conversation illisible.', 400);
      return tx(() => {
        const was = row('SELECT rev FROM chat WHERE id = ?', id);
        if (!was && rev) throw refuse('Cette conversation a été effacée.', 404);
        if (Number(was?.rev ?? 0) !== rev) throw refuse('Cette conversation a changé dans une autre fenêtre.', 409);
        const at = now();
        const by = t.turns.at(-1)!.by;
        // The title is given once: the person may have changed it.
        if (was) run('UPDATE chat SET project = ?, parcel = ?, model = ?, updated_at = ?, turns = ?, rev = ?, words = ?, content = ? WHERE id = ?', t.project, t.parcel, by, at, t.turns.length, rev + 1, wordsOf(t), JSON.stringify(t), id);
        else run('INSERT INTO chat VALUES (?,?,?,?,?,?,?,?,?,?,?)', id, t.project, t.parcel, titleOf(t), by, at, at, t.turns.length, 1, wordsOf(t), JSON.stringify(t));
        return { rev: rev + 1 };
      });
    },
    rename(id: string, name: string): void {
      const title = line(name.replace(/\s+/g, ' '), MAX_TITLE);
      if (!title) throw refuse('Il manque le titre.', 400);
      if (!run('UPDATE chat SET title = ? WHERE id = ?', title, known(id))) throw refuse('Cette conversation n’est plus dans la bibliothèque.', 404);
    },
    remove: (ids: string[]): number => tx(() => ids.reduce((n, id) => n + run('DELETE FROM chat WHERE id = ?', known(id)), 0)),
  };
}
