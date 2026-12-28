/**
 * The copy of each day, and how it is put back. These copies hold the list only, on the same disk: they protect from
 * a mistake or a damaged list, not from a broken disk. Works without an open library: it may be the one that cannot open.
 */

import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { copiesDir } from './folder';
import { isDamage, LibraryError, LIST, type Library } from './library';

const DAYS = 14;
/** Lists set aside by a restore: the last ones only. */
const ASIDE = 5;
/** A semester: a project put away by mistake is often missed at the final review only. */
const TRASH_DAYS = 90;
const READ_AGAIN_DAYS = 30;
const DAY_MS = 86_400_000;
const NAME = /^(\d{4}-\d{2}-\d{2})\.sqlite$/;
const ASIDE_NAME = /^avant-(\d{4}-\d{2}-\d{2})-[\w-]+\.sqlite$/;

/** What `daily` and `restore` write: a list of another program is never taken for a copy. */
export const isCopy = (name: string): boolean => NAME.test(name) || ASIDE_NAME.test(name);

export interface Copy { name: string; day: string; /** Null: the copy cannot be read. */ projects: number | null; /** What was in place before a restore. */ aside: boolean }

/** Projects in a list, or null when it is damaged. */
export function count(file: string): number | null {
  try {
    const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(file, { readOnly: true });
    try {
      // Polis makes neither. A view may never end, and nothing here could stop it.
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type IN ('view', 'trigger') OR sql LIKE 'CREATE VIEW%' OR sql LIKE 'CREATE VIRTUAL%'").get()) return null;
      if ((db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check !== 'ok') return null;
      return Number((db.prepare('SELECT count(*) AS n FROM project WHERE trashed_at IS NULL').get() as { n: number }).n);
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

/** Latest first. */
export function copies(dir: string): Copy[] {
  const at = copiesDir(dir);
  if (!existsSync(at)) return [];
  return readdirSync(at).flatMap((name): Copy[] => {
    const day = NAME.exec(name)?.[1] ?? ASIDE_NAME.exec(name)?.[1];
    return day ? [{ name, day, projects: count(path.join(at, name)), aside: !NAME.test(name) }] : [];
  }).sort((a, b) => b.day.localeCompare(a.day) || b.name.localeCompare(a.name));
}

/** Once a day: a checked copy, the old trash emptied. Once a month: every file read again. */
export async function daily(lib: Library, now = new Date().toISOString()): Promise<{ copy: 'ok' | 'today' | 'damaged'; damaged: string[] }> {
  const at = copiesDir(lib.dir);
  mkdirSync(at, { recursive: true });
  const file = path.join(at, `${now.slice(0, 10)}.sqlite`);
  let copy: 'ok' | 'today' | 'damaged' = 'today';
  if (!existsSync(file)) {
    try {
      // Its own name: two Polis on this computer may do it at once.
      const fresh = `${file}.${randomUUID().slice(0, 8)}.new`;
      await lib.copyList(fresh);
      renameSync(fresh, file);
      copy = 'ok';
    } catch (e) {
      if (!isDamage(e)) throw e; // it may pass: tried again within the hour
      // Nothing is thrown away while the list is damaged.
      return { copy: 'damaged', damaged: lib.health().damaged };
    }
    for (const old of readdirSync(at).filter((f) => NAME.test(f)).sort().slice(0, -DAYS)) rmSync(path.join(at, old), { force: true });
    lib.purge(new Date(Date.parse(now) - TRASH_DAYS * DAY_MS).toISOString());
  }
  const { readAt } = lib.health();
  if (!readAt || Date.parse(now) - Date.parse(readAt) >= READ_AGAIN_DAYS * DAY_MS) {
    const { missing, damaged } = await lib.check(true);
    lib.noteHealth(now, [...missing, ...damaged]);
  }
  return { copy, damaged: lib.health().damaged };
}

/** Puts a copy in place of the list. The library must be closed. What was there is set aside, and can come back the same way. */
export function restore(dir: string, name: string, mark = String(Date.now())): void {
  const at = copiesDir(dir);
  if ((!NAME.test(name) && !ASIDE_NAME.test(name)) || !existsSync(path.join(at, name))) throw new LibraryError('Copie inconnue.', 404);
  if (count(path.join(at, name)) === null) throw new LibraryError('Cette copie ne peut pas être lue : choisissez-en une autre. Rien n’a été changé.');
  mkdirSync(dir, { recursive: true }); // the whole folder may be gone
  const list = path.join(dir, LIST);
  const fresh = `${list}.new`;
  // A list set aside after a crash still has its last saves beside it.
  const parts = ['', '-wal'].filter((end) => existsSync(path.join(at, name + end)));
  for (const end of parts) copyFileSync(path.join(at, name + end), fresh + end);
  const aside = path.join(at, `avant-${new Date().toISOString().slice(0, 10)}-${mark}.sqlite`);
  const moved: [string, string][] = [];
  try {
    // Windows refuses while another Polis has it open: then nothing has moved yet.
    for (const end of ['', '-wal', '-shm']) if (statSync(list + end, { throwIfNoEntry: false })?.size !== undefined) { renameSync(list + end, aside + end); moved.push([aside + end, list + end]); }
    for (const end of parts) renameSync(fresh + end, list + end);
  } catch (e) {
    for (const [from, to] of moved.reverse()) renameSync(from, to);
    for (const end of parts) rmSync(fresh + end, { force: true });
    if (['EBUSY', 'EPERM', 'EACCES'].includes((e as NodeJS.ErrnoException).code ?? '')) throw new LibraryError('Un autre Polis utilise la bibliothèque : fermez-le, puis réessayez. Rien n’a été changé.', 409);
    throw e;
  }
  // Never the one just set aside, whose own date may be old.
  const old = readdirSync(at).filter((f) => ASIDE_NAME.test(f) && f !== path.basename(aside)).map((f) => ({ f, t: statSync(path.join(at, f)).mtimeMs })).sort((a, b) => b.t - a.t).slice(ASIDE - 1);
  for (const { f } of old) for (const end of ['', '-wal', '-shm']) rmSync(path.join(at, f + end), { force: true });
}
