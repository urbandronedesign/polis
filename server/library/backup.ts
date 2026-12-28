/**
 * The whole library, with its files, in a folder the person chooses: a USB stick, another disk. Unlike the copies of
 * each day (keep.ts), it survives a broken disk. Only the desktop window can ask for a folder: the page never names one.
 */

import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { isHash } from '../../src/library/asset';
import { copiesDir, realPlace } from './folder';
import { count, restore } from './keep';
import { hashOf, inFrench, LibraryError, LIST, type Library } from './library';

/** Set by the desktop window (desktop/main.ts). Null: this Polis cannot ask for a folder. */
export const folders: { pick: ((title: string, button: string) => Promise<string | null>) | null } = { pick: null };

const SUB = 'Sauvegarde Polis';
export interface LastBackup { at: string; to: string; /** Files that could not be copied. */ missing: number; sameDisk: boolean }

export const note = (dir: string) => path.join(copiesDir(dir), 'sauvegarde.json');
export function lastBackup(dir: string): LastBackup | null {
  try {
    const b = JSON.parse(readFileSync(note(dir), 'utf8')) as Partial<LastBackup>;
    return typeof b.at === 'string' && typeof b.to === 'string' ? { at: b.at, to: b.to, missing: Number(b.missing) || 0, sameDisk: b.sameDisk === true } : null;
  } catch {
    return null;
  }
}

const within = (inner: string, outer: string) => inner === outer || inner.startsWith(outer.endsWith(path.sep) ? outer : outer + path.sep);
export function outside(place: string, dir: string): void {
  if ([dir, copiesDir(dir)].some((d) => within(realPlace(place), realPlace(d)))) throw new LibraryError('Choisissez un autre dossier que celui de la bibliothèque.');
}
export async function chosen(title: string, button: string): Promise<string | null> {
  if (!folders.pick) throw new LibraryError('Choisir un dossier n’est possible que dans l’application Polis installée, ou sous Windows.', 409);
  return folders.pick(title, button);
}
const why = (e: unknown): string => {
  const said = inFrench(e);
  return said instanceof LibraryError ? said.message : 'le dossier choisi ne répond pas.';
};

/** Where to: the folder of last time, or one asked for now. Null: the person gave up. */
export async function backupPlace(dir: string, again: boolean): Promise<string | null> {
  if (again) {
    const to = lastBackup(dir)?.to;
    if (!to || !existsSync(path.join(to, LIST))) throw new LibraryError('Le dossier de la dernière sauvegarde n’est pas là. Branchez son disque, ou choisissez un autre dossier.', 409);
    return to;
  }
  const at = await chosen('Où sauvegarder la bibliothèque ?', 'Sauvegarder ici');
  if (at === null) return null;
  outside(at, dir);
  // A folder of its own, not files spread over a stick.
  return existsSync(path.join(at, LIST)) ? at : path.join(at, SUB);
}

export async function makeBackup(lib: Library, to: string): Promise<LastBackup> {
  outside(to, lib.dir);
  let r: Awaited<ReturnType<Library['backup']>>;
  try {
    r = await lib.backup(to);
  } catch (e) {
    throw new LibraryError(`Sauvegarde non terminée : ${why(e)} Une sauvegarde faite avant dans ce dossier reste comme elle était.`, 409);
  }
  const done: LastBackup = { at: new Date().toISOString(), to, missing: r.missing.length + r.damaged.length, sameDisk: statSync(to).dev === statSync(lib.dir).dev };
  mkdirSync(copiesDir(lib.dir), { recursive: true });
  writeFileSync(note(lib.dir), JSON.stringify(done));
  return done;
}

/** The folder of a backup to take back. Null: the person gave up. */
export async function backupToTake(dir: string): Promise<string | null> {
  const at = await chosen('Quelle sauvegarde reprendre ?', 'Reprendre cette sauvegarde');
  if (at === null) return null;
  const from = existsSync(path.join(at, LIST)) ? at : path.join(at, SUB);
  if (!existsSync(path.join(from, LIST))) throw new LibraryError('Ce dossier ne contient pas de sauvegarde de Polis. Rien n’a été changé.', 404);
  outside(from, dir);
  return from;
}

/**
 * Puts a backup in place of the library: its files first, its list last, by the same way as a copy of a day. What was
 * there is set aside and can come back. `close` is called just before the list is replaced.
 */
export async function takeBackup(dir: string, from: string, close: () => void): Promise<{ missing: number }> {
  const list = path.join(from, LIST);
  if (count(list) === null) throw new LibraryError('Cette sauvegarde ne peut pas être lue. Rien n’a été changé.');
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const at = copiesDir(dir);
  mkdirSync(at, { recursive: true });
  const name = `avant-${new Date().toISOString().slice(0, 10)}-sauvegarde-${randomUUID().slice(0, 8)}.sqlite`;
  const mine = path.join(at, name);
  try {
    copyFileSync(list, mine);
    const db = new DatabaseSync(mine);
    let files: { sha256: string; size: number }[];
    try {
      files = db.prepare('SELECT sha256, size FROM asset').all() as typeof files;
      // Another library from now on: two computers that took the same backup must not write over each other's next one.
      db.prepare('UPDATE library SET id = ?').run(randomUUID());
    } finally {
      db.close();
    }
    let missing = 0;
    for (const { sha256, size } of files) {
      if (!isHash(sha256)) throw new LibraryError('Cette sauvegarde ne peut pas être lue. Rien n’a été changé.');
      const [source, dest] = [from, dir].map((d) => path.join(d, 'assets', sha256.slice(0, 2), sha256));
      if (statSync(dest, { throwIfNoEntry: false })?.size === size && (await hashOf(dest)) === sha256) continue;
      if (!existsSync(source)) { missing++; continue; }
      await mkdir(path.dirname(dest), { recursive: true });
      const fresh = `${dest}.${randomUUID().slice(0, 8)}.new`;
      try {
        await copyFile(source, fresh);
        if ((await hashOf(fresh)) === sha256) await rename(fresh, dest);
        else missing++;
      } finally {
        await rm(fresh, { force: true });
      }
    }
    close();
    restore(dir, name);
    return { missing };
  } catch (e) {
    throw e instanceof LibraryError ? e : new LibraryError(`Sauvegarde non reprise : ${why(e)} Vos projets n’ont pas été changés.`, 409);
  } finally {
    rmSync(mine, { force: true });
  }
}

/** For the page: whether a folder can be asked for, and the last backup. Answers even when the library cannot open. */
export const backupState = (dir: string) => ({ can: !!folders.pick, last: lastBackup(dir) });
