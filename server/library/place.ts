/**
 * Where the person wants the library. The choice is one small file beside the usual folder (`library-place.json`), so every
 * Polis of this computer finds it. Moving copies, reads again, then switches; the folder before is never touched.
 */

import { randomUUID } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chosen, note, outside } from './backup';
import { copiesDir, onNetwork, realPlace } from './folder';
import { count } from './keep';
import { DROPPED, hashOf, Library, LibraryError, LIST, MARK, MOVED } from './library';

const SUB = 'Bibliothèque Polis';
const RESERVE = 2_000_000_000;
/** In a folder being moved to: written first, taken away last, with the number of the library in its name. What stands beside
 *  it was written by that move, and a new try may write over it. */
const GOING = 'polis-deplacement-';
const file = (base: string) => `${base}-place.json`;
const inside = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((f) => !/^(?:desktop\.ini|thumbs\.db|\.ds_store)$/i.test(f)) : []);
const going = (dir: string) => inside(dir).filter((f) => f.startsWith(GOING));
/** Empty, or left there by a move of this same library that was cut off. */
function free(to: string, id: string): void {
  if (!inside(to).length && !inside(`${to}-copies`).length) return;
  if (!going(to).includes(GOING + id)) throw new LibraryError('Ce dossier contient déjà une bibliothèque de Polis, ou ce qu’il en reste. Choisissez un autre dossier ; ses projets se reprennent avec « Retrouver d’anciens projets ». Rien n’a été changé.', 409);
}

/** `base`: the usual folder (folder.ts). An unreadable choice is said, never replaced by an empty library. */
export function placeOf(base: string): string {
  let text: string;
  try { text = readFileSync(file(base), 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return base; throw e; }
  let dir: unknown;
  try { dir = (JSON.parse(text) as { dir?: unknown }).dir; } catch { /* said below */ }
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw new LibraryError('Le choix du dossier des projets est illisible. Choisissez de nouveau ce dossier dans « Projets ».', 503);
  return dir;
}
function setPlace(base: string, dir: string | null): void {
  if (dir === null) return rmSync(file(base), { force: true });
  mkdirSync(path.dirname(base), { recursive: true });
  const fresh = `${file(base)}.${randomUUID().slice(0, 8)}.new`;
  writeFileSync(fresh, JSON.stringify({ dir }), { flush: true });
  renameSync(fresh, file(base));
}

/** A chosen folder that is not there is a disk to plug in: an empty library in its place would look like a loss. */
export function openLibrary(base: string): Library {
  const dir = placeOf(base);
  if (dir !== base && !existsSync(path.join(dir, MARK))) throw new LibraryError(`Le dossier des projets n’est pas là : ${dir}. Branchez son disque, ou indiquez où il est dans « Projets ».`, 503);
  // The move was over but for this. It must be gone before anything new is written there: the next move would write over it.
  if (dir !== base) for (const f of going(dir)) rmSync(path.join(dir, f), { force: true });
  return new Library(dir, { current: () => placeOf(base) === dir });
}

const CLOUD = /^(?:onedrive(?: - .*)?|dropbox(?: .*)?|google drive|mon drive|my drive|icloud ?drive|nextcloud|kdrive.*|pcloud ?drive)$/i;
/** Why the library must not live there, or null. */
export function unsafe(dir: string, env: NodeJS.ProcessEnv = process.env, temp = tmpdir()): string | null {
  const real = realPlace(dir);
  const under = (parent: string | undefined) => !!parent && (real.toLowerCase() + path.sep).startsWith(realPlace(parent).toLowerCase() + path.sep);
  if (onNetwork(real)) return 'Ce dossier est sur le réseau : la bibliothèque s’y abîmerait. Choisissez un disque de cet ordinateur.';
  if ([env.OneDrive, env.OneDriveCommercial, env.OneDriveConsumer].some(under) || real.split(path.sep).some((s) => CLOUD.test(s))) return 'Ce dossier est synchronisé en ligne (OneDrive, Dropbox…) : la bibliothèque ouverte s’y abîmerait. Choisissez un autre dossier, et gardez celui-ci pour les sauvegardes.';
  if (under(temp)) return 'Ce dossier est temporaire : Windows peut le vider. Choisissez-en un autre.';
  return null;
}

export interface Moved { dir: string; /** Left as it was. */ before: string; /** Files the library had already lost. */ missing: number; /** Files that were damaged: only the folder before still has them, as they are. */ damaged: number }

/** The folder to move to, asked for by the window. Null: the person gave up. */
export async function newPlace(now: string, id: string): Promise<string | null> {
  const at = await chosen('Où ranger les projets de Polis ?', 'Ranger ici');
  if (at === null) return null;
  const why = unsafe(at);
  if (why) throw new LibraryError(`${why} Rien n’a été changé.`);
  outside(at, now);
  // The folder of a move that was cut off may be shown itself.
  const to = going(at).length ? at : path.join(at, SUB);
  if (existsSync(path.join(at, LIST))) free(at, id);
  free(to, id);
  return to;
}

/** `lib` stays open: the caller closes it once this is done, and opens the new one. */
export async function moveLibrary(lib: Library, base: string, to: string): Promise<Moved> {
  mkdirSync(to, { recursive: true });
  const disk = await statfs(to);
  const list = path.join(lib.dir, LIST);
  if (disk.bavail * disk.bsize - RESERVE < lib.usage().assets + statSync(list).size) throw new LibraryError('Il n’y a pas assez de place sur ce disque. Rien n’a été changé.', 507);
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  // Nobody writes in the old one while it is copied, not even another Polis: that work would stay behind.
  const lock = new DatabaseSync(list, { timeout: 5000 });
  try {
    lock.exec('BEGIN IMMEDIATE');
    if (path.resolve(placeOf(base)) !== path.resolve(lib.dir)) throw new LibraryError(MOVED, 503);
    free(to, lib.id());
    writeFileSync(path.join(to, GOING + lib.id()), '');
    const r = await lib.backup(to);
    // Damaged before the move, it would refuse every try. Damaged by the copy, the new disk is not to be trusted.
    for (const f of r.damaged) if ((await hashOf(lib.pathOf(f))) === f) throw new LibraryError('Ce disque abîme ce qu’on y copie. Polis garde le dossier d’avant : rien n’a été changé.', 500);
    const copy = new Library(to);
    try {
      const same = (l: Library) => JSON.stringify([l.id(), l.projects(), l.assets()]);
      if (same(copy) !== same(lib)) throw new LibraryError('La copie ne correspond pas à la bibliothèque. Polis garde le dossier d’avant : rien n’a été changé.', 500);
    } finally {
      copy.close();
    }
    if (existsSync(note(lib.dir))) cpSync(note(lib.dir), note(to));
    if (existsSync(copiesDir(lib.dir))) cpSync(copiesDir(lib.dir), copiesDir(to), { recursive: true });
    if (existsSync(path.join(lib.dir, DROPPED))) copyFileSync(path.join(lib.dir, DROPPED), path.join(to, DROPPED));
    setPlace(base, to);
    try { rmSync(path.join(to, GOING + lib.id()), { force: true }); } catch { /* openLibrary does it */ }
    return { dir: to, before: lib.dir, missing: r.missing.length, damaged: r.damaged.length };
  } finally {
    try { lock.exec('ROLLBACK'); } catch { /* never begun */ }
    lock.close();
  }
}

/** The library cannot open: the person shows where it is now. Null: they gave up. */
export async function showPlace(base: string): Promise<string | null> {
  const at = await chosen('Où est la bibliothèque de Polis ?', 'Utiliser ce dossier');
  if (at === null) return null;
  const dir = [at, path.join(at, SUB)].find((d) => count(path.join(d, LIST)) !== null);
  if (!dir) throw new LibraryError('Ce dossier ne contient pas de bibliothèque de Polis lisible. Rien n’a été changé.', 404);
  const why = unsafe(dir);
  if (why) throw new LibraryError(`${why} Rien n’a été changé.`);
  if (path.resolve(dir) === path.resolve(base)) return usualPlace(base);
  const was = chosenBefore(base);
  const tail = (d: string) => path.relative(path.parse(d).root, path.resolve(d));
  // The same disk under another letter is the same library. Anything else may be an older copy of it, or a backup.
  if (was === null || tail(was) !== tail(dir)) renewed(dir);
  setPlace(base, dir);
  return dir;
}
/** Back to the usual folder, as it was when it was left. */
export function usualPlace(base: string): string {
  if (chosenBefore(base) === base) return base;
  if (!statSync(path.join(base, LIST), { throwIfNoEntry: false })?.size) throw new LibraryError('Le dossier habituel n’a plus de liste de projets : Polis s’ouvrirait vide. Rien n’a été changé. Branchez le disque des projets, ou montrez leur dossier.', 409);
  renewed(base);
  setPlace(base, null);
  return base;
}
function chosenBefore(base: string): string | null { try { return placeOf(base); } catch { return null; } }
/** Opened once before it is chosen: when it cannot be, the choice stays as it was. */
function renewed(dir: string): void {
  const l = new Library(dir);
  try { l.projects(); l.renew(); } finally { l.close(); }
}
