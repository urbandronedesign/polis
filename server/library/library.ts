/**
 * The library of this computer: projects with their versions, and the files they use.
 *
 *   library.sqlite     what is known: names, sources, versions, which project uses what
 *   assets/ab/abcd…    the files, named by their SHA-256; never changed once there
 *   incoming/          files on their way in
 *   polis-library.json says that there is a library here, even when the list is gone
 *   retirees.txt       the marks of the automatic versions dropped with time: an older list still has them, and they are no loss
 *   ../library-copies/ the list of each day, beside this folder (keep.ts)
 *
 * Projects are stored as .polis text, read again and written again by src/library/container.ts: what that file
 * format leaves out (keys, who confirmed a PLU rule) cannot enter here.
 *
 * What touches both a file and its line is done inside one transaction and without waiting: two Polis on this
 * computer cannot do it at once.
 */

import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, open, rename, rm, statfs } from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { DatabaseSync } from 'node:sqlite';
import { isHash, line, type Asset, type AssetInfo } from '../../src/library/asset';
import { CHAT_TABLE, chatsOf } from './chats';
import { copiesDir, onNetwork, realPlace } from './folder';
import { neededBy, readProject, undated, writeProject, type ReadProject } from '../../src/library/container';

// Not an import: Vite 5 does not know this module and looks for a package named "sqlite".
const sqlite = () => process.getBuiltinModule('node:sqlite');

/** Said to the person as it is. */
export class LibraryError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
const DISK_FULL = 'Le disque est plein : rien n’a été enregistré. Libérez de la place, puis réessayez.';
const READ_ONLY = 'Polis ne peut pas écrire dans le dossier de la bibliothèque : il est en lecture seule, ou un autre programme le tient.';
const UNREADABLE = 'La liste de la bibliothèque est illisible. Rien n’a été changé : restaurez une copie.';
/** What the disk or SQLite refuses, in words a person can use. Anything else is given back as it came. */
export function inFrench(e: unknown): Error {
  const { code = '', errcode = 0 } = e as { code?: string; errcode?: number };
  // The low byte is the kind of error, the rest its detail (sqlite.org/rescode.html).
  const kind = code === 'ERR_SQLITE_ERROR' ? errcode & 255 : 0;
  if (code === 'ENOSPC' || kind === 13) return new LibraryError(DISK_FULL, 507);
  if (['EACCES', 'EPERM', 'EROFS', 'EBUSY'].includes(code) || kind === 8 || kind === 14) return new LibraryError(READ_ONLY, 503);
  if (kind === 5 || kind === 6) return new LibraryError('La bibliothèque est occupée par un autre Polis. Réessayez dans un instant.', 503);
  if (kind === 11 || kind === 26) return new LibraryError(UNREADABLE, 500);
  if (kind === 10) return new LibraryError('Le disque ne répond pas bien : rien n’a été enregistré.', 503);
  return e as Error;
}
/** The list itself is damaged. Anything else may pass, and must never send the person to an older copy. */
export const isDamage = (e: unknown): boolean => {
  const { code, errcode = 0 } = e as { code?: string; errcode?: number };
  return e instanceof LibraryError ? e.message === UNREADABLE : code === 'ERR_SQLITE_ERROR' && [11, 26].includes(errcode & 255);
};

export const LIST = 'library.sqlite';
export const MARK = 'polis-library.json';
export const DROPPED = 'retirees.txt';
export const MOVED = 'La bibliothèque vient d’être déplacée. Réessayez : Polis l’ouvre à sa nouvelle place.';
/** Marks of the versions that a library dropped with time. */
export function droppedIn(dir: string): Set<string> {
  try { return new Set(statSync(path.join(dir, DROPPED)).size > 50_000_000 ? [] : readFileSync(path.join(dir, DROPPED), 'utf8').split('\n').filter(Boolean)); } catch { return new Set(); }
}

const VERSION = 3;
const SCHEMA = `
CREATE TABLE asset (sha256 TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL, size INTEGER NOT NULL, source TEXT NOT NULL, licence TEXT NOT NULL,
  author TEXT NOT NULL, date TEXT NOT NULL, frame TEXT, added_at TEXT NOT NULL, trashed_at TEXT) STRICT;
CREATE TABLE project (id TEXT PRIMARY KEY, name TEXT NOT NULL, parcel TEXT NOT NULL, lon REAL NOT NULL, lat REAL NOT NULL, head INTEGER NOT NULL,
  created_at TEXT NOT NULL, trashed_at TEXT) STRICT;
CREATE TABLE version (project TEXT NOT NULL REFERENCES project ON DELETE CASCADE, n INTEGER NOT NULL, saved_at TEXT NOT NULL, author TEXT NOT NULL,
  kind TEXT NOT NULL, side INTEGER NOT NULL, content TEXT NOT NULL, PRIMARY KEY (project, n)) STRICT;
CREATE TABLE used (project TEXT NOT NULL, n INTEGER NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY (project, n, sha256),
  FOREIGN KEY (project, n) REFERENCES version ON DELETE CASCADE) STRICT;
CREATE INDEX used_file ON used (sha256);
CREATE TABLE library (id TEXT NOT NULL, read_at TEXT, damaged TEXT NOT NULL DEFAULT '[]') STRICT;`;
/** After an older list is put back, numbers are given again to other versions: only the mark tells one from the other. */
const TO_2 = "ALTER TABLE version ADD COLUMN mark TEXT NOT NULL DEFAULT ''; UPDATE version SET mark = lower(hex(randomblob(8)));";

/** Automatic versions kept: the last 20, then the last of each hour for a day, then the last of each day for 30 days. Those a
 *  person saved, and those beside the latest, are all kept. */
const AUTO = 20;
const DAY_MS = 86_400_000;
const DAYS = 30;
const MAX_ASSET = 1_000_000_000;
/** Room left on the disk for Windows and for the drawings themselves. */
const RESERVE = 2_000_000_000;

export interface ListedAsset extends Asset { addedAt: string; trashedAt: string | null; projects: { id: string; name: string }[] }
export interface ListedProject { id: string; name: string; parcel: string; at: [number, number]; head: number; savedAt: string; author: string; createdAt: string; trashedAt: string | null; versions: number; conflicts: number }
export interface ListedVersion {
  n: number; mark: string; savedAt: string; author: string; kind: 'auto' | 'kept';
  /** Saved from an older version than the latest one: kept beside it, for a person to choose. */
  side: boolean;
}
export interface Save {
  text: string; id?: string; name?: string; author?: string; kind?: 'auto' | 'kept';
  /** The version this work started from, and its mark. */
  base?: number; mark?: string;
  /** `base` was saved beside the latest by this very sitting: the new one takes its place. */
  own?: boolean;
  /** Makes the project under this very number when the list does not know it: it was restored from an older copy. */
  create?: boolean;
}
export interface Saved {
  id: string; n: number; mark: string; conflict: boolean; trashed: boolean;
  /** Files the project names that the library does not have. A scan is not counted: it is not kept yet. */
  missing: string[];
}
export interface History {
  id: string; name: string; parcel: string; at: [number, number]; head: number; createdAt: string;
  versions: { n: number; savedAt: string; author: string; kind: string; side: number; content: string; mark: string }[];
}
/** Above, a number comes from a made-up list: near 2^53 the next save would break this one. */
export const MAX_N = 1_000_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Row = Record<string, string | number | null>;

export class Library {
  private db: DatabaseSync;
  private dropped: string[] = [];

  /** `current`: whether the library of this computer is still this one. Asked at each write, once nobody else can write. */
  constructor(readonly dir: string, private opts: { current?: () => boolean; now?: () => string; maxAsset?: number; reserve?: number } = {}) {
    if (onNetwork(realPlace(dir))) throw new LibraryError('Le dossier de la bibliothèque est sur le réseau : elle s’y abîmerait. Vos projets restent dans ce navigateur ; enregistrez-les en fichiers .polis.', 503);
    const list = path.join(dir, LIST);
    const has = (name: string) => existsSync(path.join(dir, name));
    // An empty list must never be taken for an empty library: the person would believe that all is lost, and backups would follow.
    if (!(statSync(list, { throwIfNoEntry: false })?.size) && (has(MARK) || filled(copiesDir(dir)) || (has('assets') && readdirSync(path.join(dir, 'assets')).length))) throw new LibraryError('La liste de la bibliothèque a disparu. Rien n’a été changé : restaurez une copie.', 500);
    mkdirSync(path.join(dir, 'incoming'), { recursive: true });
    this.db = new (sqlite().DatabaseSync)(list, { timeout: 5000 });
    try {
      this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL');
      const copy = this.before();
      try { this.upgrade(); } catch (e) {
        // Nothing changed: the next try makes its own.
        if (copy) rmSync(copy, { force: true });
        throw e;
      }
      if (!has(MARK)) writeFileSync(path.join(dir, MARK), JSON.stringify({ id: this.id() }));
    } catch (e) {
      this.db.close();
      throw e;
    }
    // Left by a copy that was cut off; another Polis may be busy with a recent one.
    for (const f of readdirSync(path.join(dir, 'incoming'))) {
      const p = path.join(dir, 'incoming', f);
      if (Date.now() - (statSync(p, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) > 86_400_000) rmSync(p, { force: true });
    }
  }
  close(): void { this.db.close(); }
  private upgrade(): void {
    this.tx(() => {
      const at = Number(this.row('PRAGMA user_version')!.user_version);
      if (at > VERSION) throw new LibraryError('Cette bibliothèque vient d’une version plus récente de Polis : mettez Polis à jour.');
      if (at === 0) {
        this.db.exec(SCHEMA);
        this.run('INSERT INTO library (id) VALUES (?)', randomUUID());
      }
      if (at < 2) this.db.exec(TO_2);
      if (at < 3) this.db.exec(`${CHAT_TABLE} PRAGMA user_version = ${VERSION};`);
    });
  }
  /** A list of an older Polis is copied as it is before anything changes in it. It can be put back like the copy of a day (keep.ts). */
  private before(): string | null {
    const at = Number(this.row('PRAGMA user_version')!.user_version);
    if (at < 1 || at >= VERSION) return null;
    const to = copiesDir(this.dir);
    mkdirSync(to, { recursive: true });
    const file = path.join(to, `avant-${this.now().slice(0, 10)}-liste${at}-${randomUUID().slice(0, 8)}.sqlite`);
    // Under its real name once it is whole: a half copy would take the place of a good one (keep.ts).
    const fresh = `${file}.new`;
    try {
      this.db.prepare('VACUUM INTO ?').run(fresh);
      if (!reads(fresh)) throw new LibraryError(UNREADABLE, 500);
      renameSync(fresh, file);
    } catch (e) {
      rmSync(fresh, { force: true });
      throw e;
    }
    return file;
  }

  /** Another library from now on: it has the number of the one it was copied to, and would write over its backups. */
  renew(): void {
    this.run('UPDATE library SET id = ?', randomUUID());
    writeFileSync(path.join(this.dir, MARK), JSON.stringify({ id: this.id() }));
  }
  id = (): string => String(this.row('SELECT id FROM library')!.id);
  private now = () => this.opts.now?.() ?? new Date().toISOString();
  private row = (sql: string, ...v: (string | number | null)[]) => this.db.prepare(sql).get(...v) as Row | undefined;
  private rows = (sql: string, ...v: (string | number | null)[]) => this.db.prepare(sql).all(...v) as Row[];
  private run = (sql: string, ...v: (string | number | null)[]): number => (this.db.isTransaction ? Number(this.db.prepare(sql).run(...v).changes) : this.tx(() => this.run(sql, ...v)));
  private here(): void { if (this.opts.current && !this.opts.current()) throw new LibraryError(MOVED, 503); }
  private tx<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    this.dropped = [];
    try {
      // Another Polis moves the library under this same lock: whoever waited for it would write in the folder left behind.
      this.here();
      const out = work();
      this.db.exec('COMMIT');
      // After: a mark written for a version still there would hide it (find.ts). Not written, the version is only offered again.
      if (this.dropped.length) try { appendFileSync(path.join(this.dir, DROPPED), `${this.dropped.join('\n')}\n`); } catch { /* see above */ }
      return out;
    } catch (e) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Conversations with the assistant. */
  readonly chats = chatsOf({ row: (s, ...v) => this.row(s, ...v), rows: (s, ...v) => this.rows(s, ...v), run: (s, ...v) => this.run(s, ...v), tx: (work) => this.tx(work), now: () => this.now() }, (m, status) => new LibraryError(m, status));

  // --- files ----------------------------------------------------------------------

  /** Where a file is. Only a hash gets here, so the path cannot leave the folder. */
  pathOf(sha256: string): string {
    if (!isHash(sha256)) throw new LibraryError('Fichier inconnu.', 404);
    return path.join(this.dir, 'assets', sha256.slice(0, 2), sha256);
  }

  /** The same file given twice is kept once: what was already written about it stays, blanks are filled. */
  async addAsset(from: AsyncIterable<Uint8Array>, info: AssetInfo): Promise<Asset> {
    const max = this.opts.maxAsset ?? MAX_ASSET;
    const disk = await statfs(this.dir);
    const room = disk.bavail * disk.bsize - (this.opts.reserve ?? RESERVE);
    const temp = path.join(this.dir, 'incoming', randomUUID());
    const hash = createHash('sha256');
    let size = 0;
    try {
      await pipeline(from, new Transform({
        transform(part: Buffer, _enc, done) {
          size += part.length;
          if (size > max) return done(new LibraryError(`Fichier trop lourd (${Math.round(max / 1e6)} Mo au plus).`, 413));
          if (size > room) return done(new LibraryError('Le disque est presque plein : libérez de la place, puis réessayez.', 507));
          hash.update(part);
          done(null, part);
        },
      }), createWriteStream(temp, { flags: 'wx', flush: true }));
      if (!size) throw new LibraryError('Ce fichier est vide.');
      const sha256 = hash.digest('hex');
      const file = this.pathOf(sha256);
      mkdirSync(path.dirname(file), { recursive: true });
      return this.tx(() => {
        // Over the copy already there: that repairs a damaged one. Windows refuses while it is being read.
        try { renameSync(temp, file); } catch (e) { if (statSync(file, { throwIfNoEntry: false })?.size !== size) throw e; }
        const old = this.asset(sha256);
        const a: Asset = { ...(old ? this.filled(old, info) : info), sha256, size };
        this.run(`INSERT INTO asset VALUES (?,?,?,?,?,?,?,?,?,?,NULL) ON CONFLICT (sha256) DO UPDATE SET
          source = excluded.source, licence = excluded.licence, author = excluded.author, date = excluded.date, frame = excluded.frame, trashed_at = NULL`,
        sha256, a.name, a.kind, size, a.source, a.licence, a.author, a.date, a.frame && JSON.stringify(a.frame), this.now());
        return a;
      });
    } finally {
      await rm(temp, { force: true });
    }
  }
  private filled = (old: AssetInfo, more: AssetInfo): AssetInfo => ({
    name: old.name, kind: old.kind, source: old.source || more.source, licence: old.licence || more.licence, author: old.author || more.author, date: old.date || more.date, frame: old.frame ?? more.frame,
  });

  private toAsset = (r: Row): Asset => ({
    sha256: String(r.sha256), name: String(r.name), kind: r.kind as Asset['kind'], size: Number(r.size), source: String(r.source), licence: String(r.licence),
    author: String(r.author), date: String(r.date), frame: r.frame ? (JSON.parse(String(r.frame)) as Asset['frame']) : null,
  });
  asset(sha256: string): Asset | null {
    const r = this.row('SELECT * FROM asset WHERE sha256 = ?', sha256);
    return r ? this.toAsset(r) : null;
  }
  /** The trash included, marked so. */
  assets(): ListedAsset[] {
    const uses = this.rows('SELECT DISTINCT u.sha256, p.id, p.name FROM used u JOIN project p ON p.id = u.project WHERE p.trashed_at IS NULL ORDER BY p.name');
    return this.rows('SELECT * FROM asset ORDER BY added_at DESC, name').map((r) => ({
      ...this.toAsset(r), addedAt: String(r.added_at), trashedAt: r.trashed_at as string | null, projects: uses.filter((u) => u.sha256 === r.sha256).map((u) => ({ id: String(u.id), name: String(u.name) })),
    }));
  }
  /** Where the file is, once read again: a damaged one is never given out for the real one. */
  async verified(sha256: string): Promise<string> {
    const file = this.pathOf(sha256);
    if ((await hashOf(file)) !== sha256) throw new LibraryError(`« ${this.asset(sha256)?.name ?? 'Ce fichier'} » est abîmé dans la bibliothèque. Importez-le de nouveau : il sera réparé.`, 409);
    return file;
  }
  /** Corrects what is written about a file. */
  describe(sha256: string, i: AssetInfo): void {
    if (!this.run('UPDATE asset SET name = ?, kind = ?, source = ?, licence = ?, author = ?, date = ?, frame = ? WHERE sha256 = ?', i.name, i.kind, i.source, i.licence, i.author, i.date, i.frame && JSON.stringify(i.frame), sha256)) throw new LibraryError('Fichier inconnu.', 404);
  }

  // --- projects -------------------------------------------------------------------

  /** Nothing is ever refused because someone else saved meanwhile: that work becomes a version beside the latest. */
  saveProject({ text, id, name, author = '', kind = 'auto', base, mark, own = false, create = false }: Save): Saved {
    const read = readProject(text);
    if (read.lost || read.project.scanLost || read.project.shapesLost) throw new LibraryError('Une partie du projet est illisible : il n’a pas été rangé dans la bibliothèque.');
    const content = writeProject(read);
    const { parcel } = read.project;
    return this.tx(() => {
      const was = id === undefined ? undefined : this.row('SELECT head, trashed_at FROM project WHERE id = ?', id);
      if (id !== undefined && !was && !(create && UUID.test(id))) throw new LibraryError('Projet inconnu.', 404);
      const called = line(name, 120);
      const key = id ?? randomUUID();
      const done = (n: number, conflict: boolean): Saved => ({ id: key, n, mark: String(this.row('SELECT mark FROM version WHERE project = ? AND n = ?', key, n)!.mark), conflict, trashed: !!was?.trashed_at, missing: [...read.models, ...read.assets].map((f) => f.sha256).filter((f, i, all) => all.indexOf(f) === i && !this.asset(f)) });
      if (!was) this.run('INSERT INTO project VALUES (?,?,?,?,?,0,?,NULL)', key, called || parcel.id, parcel.id, ...parcel.at, this.now());
      const head = Number(was?.head ?? 0);
      const last = Number(this.row('SELECT max(n) AS n FROM version WHERE project = ?', key)?.n ?? 0);
      // A page that knows more versions than the list worked on what was here before an older copy was put back: its work comes after.
      const here = base === undefined || !mark || this.row('SELECT mark FROM version WHERE project = ? AND n = ?', key, base)?.mark === mark;
      const conflict = !!was && !(base === head && here) && !(base !== undefined && base > last);
      if (was) {
        if (called) this.run('UPDATE project SET name = ? WHERE id = ?', called, key);
        // Nothing new since the latest version, or since the one this work started from.
        const same = [head, ...(conflict && here && base !== undefined ? [base] : [])].find((n) => { const c = this.content(key, n); return c !== null && undated(c) === undated(content); });
        if (same !== undefined) {
          if (kind === 'kept') this.run("UPDATE version SET kind = 'kept' WHERE project = ? AND n = ?", key, same);
          return done(same, same !== head && !!this.row('SELECT 1 FROM version WHERE project = ? AND n = ? AND side = 1', key, same));
        }
      }
      const n = last + 1;
      this.run('INSERT INTO version VALUES (?,?,?,?,?,?,?,?)', key, n, this.now(), line(author, 60), kind, conflict ? 1 : 0, content, randomUUID().slice(0, 13));
      for (const f of neededBy(read)) this.run('INSERT INTO used VALUES (?,?,?)', key, n, f);
      // Someone who goes on working beside the latest version leaves one version there, not one for each automatic save. Only
      // their own, and never one saved by hand.
      if (conflict && own && here && base !== undefined) this.drop("project = ? AND n = ? AND side = 1 AND kind = 'auto'", key, base);
      if (!conflict) {
        this.run('UPDATE project SET head = ?, parcel = ?, lon = ?, lat = ? WHERE id = ?', n, parcel.id, ...parcel.at, key);
        this.thin(key, n);
      }
      return done(n, conflict);
    });
  }

  private thin(project: string, head: number): void {
    const now = Date.parse(this.now());
    const seen = new Set<string>();
    for (const r of this.rows("SELECT n, saved_at FROM version WHERE project = ? AND kind = 'auto' AND side = 0 AND n <> ? ORDER BY n DESC LIMIT -1 OFFSET ?", project, head, AUTO - 1)) {
      const at = String(r.saved_at);
      const age = now - Date.parse(at);
      const slot = age < DAY_MS ? at.slice(0, 13) : at.slice(0, 10);
      if (age >= DAYS * DAY_MS || seen.has(slot)) this.drop('project = ? AND n = ?', project, r.n);
      seen.add(slot);
    }
  }
  private drop(which: string, ...v: (string | number | null)[]): void {
    this.dropped.push(...this.rows(`DELETE FROM version WHERE ${which} RETURNING mark`, ...v).map((r) => String(r.mark)));
  }
  private content(project: string, n: number): string | null {
    const r = this.row('SELECT content FROM version WHERE project = ? AND n = ?', project, n);
    return r ? String(r.content) : null;
  }

  /** A person has looked at a version saved beside the latest: it stays, and no longer asks for a choice. */
  settle(id: string, n: number): void {
    this.run("UPDATE version SET kind = 'kept', side = 0 WHERE project = ? AND n = ? AND side = 1", id, n);
  }

  projects(): ListedProject[] {
    return this.rows(`SELECT p.*, h.saved_at, h.author, (SELECT count(*) FROM version v WHERE v.project = p.id) AS versions,
      (SELECT count(*) FROM version v WHERE v.project = p.id AND v.side = 1) AS conflicts
      FROM project p JOIN version h ON h.project = p.id AND h.n = p.head ORDER BY h.saved_at DESC`).map((r) => ({
      id: String(r.id), name: String(r.name), parcel: String(r.parcel), at: [Number(r.lon), Number(r.lat)], head: Number(r.head), savedAt: String(r.saved_at), author: String(r.author),
      createdAt: String(r.created_at), trashedAt: r.trashed_at as string | null, versions: Number(r.versions), conflicts: Number(r.conflicts),
    }));
  }
  versions = (id: string): ListedVersion[] => this.rows('SELECT n, mark, saved_at, author, kind, side FROM version WHERE project = ? ORDER BY n DESC', id).map((r) => ({ n: Number(r.n), mark: String(r.mark), savedAt: String(r.saved_at), author: String(r.author), kind: r.kind as 'auto' | 'kept', side: r.side === 1 }));
  /** The .polis text of a version, the latest by default. */
  readProject(id: string, n?: number): string {
    const r = this.row('SELECT content FROM version WHERE project = ?1 AND n = coalesce(?2, (SELECT head FROM project WHERE id = ?1))', id, n ?? null);
    if (!r) throw new LibraryError('Projet inconnu.', 404);
    return String(r.content);
  }

  /** A project with all its versions, to be taken into another library (find.ts). */
  history(id: string): History {
    const p = this.row('SELECT * FROM project WHERE id = ?', id);
    if (!p) throw new LibraryError('Projet inconnu.', 404);
    const versions = this.rows('SELECT * FROM version WHERE project = ? ORDER BY n', id).map((r) => ({ n: Number(r.n), savedAt: String(r.saved_at), author: String(r.author), kind: String(r.kind), side: Number(r.side), content: String(r.content), mark: String(r.mark) }));
    return { id, name: String(p.name), parcel: String(p.parcel), at: [Number(p.lon), Number(p.lat)], head: Number(p.head), createdAt: String(p.created_at), versions };
  }
  /**
   * Nothing here is replaced: a project already known comes in under another number. The list it comes from may be anyone's:
   * only the text of each version is believed. `unreadable`: versions left out. `older`: the latest was one of them.
   */
  takeHistory(h: History): { id: string; name: string; unreadable: number; older: boolean } {
    const when = (s: string) => (/^\d{4}-\d\d-\d\dT/.test(s) && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : this.now());
    let versions = h.versions.flatMap((v) => {
      const read = readable(v.content);
      return read ? [{ ...v, read, content: writeProject(read), mark: /^[\da-f-]{8,36}$/.test(v.mark) ? v.mark : randomUUID().slice(0, 13) }] : [];
    });
    const was = versions.find((v) => v.n === h.head);
    let top = was ?? versions.filter((v) => !v.side).at(-1) ?? versions.at(-1);
    if (!top) throw new LibraryError(`Aucune version de « ${h.name} » n’est lisible : ce projet n’a pas été repris.`);
    if (versions.some((v) => !Number.isInteger(v.n) || v.n < 1 || v.n > MAX_N) || new Set(versions.map((v) => v.n)).size < versions.length) {
      const at = versions.indexOf(top);
      versions = versions.map((v, i) => ({ ...v, n: i + 1 }));
      top = versions[at];
    }
    const { parcel } = top.read.project;
    return this.tx(() => {
      const known = !!this.row('SELECT 1 FROM project WHERE id = ?', h.id);
      const id = known || !UUID.test(h.id) ? randomUUID() : h.id;
      const name = line(known ? `${h.name} (retrouvé)` : h.name, 120) || parcel.id;
      this.run('INSERT INTO project VALUES (?,?,?,?,?,?,?,NULL)', id, name, parcel.id, ...parcel.at, top.n, when(h.createdAt));
      for (const v of versions) {
        this.run('INSERT INTO version VALUES (?,?,?,?,?,?,?,?)', id, v.n, when(v.savedAt), line(v.author, 60), v.kind === 'kept' ? 'kept' : 'auto', v.side && v !== top ? 1 : 0, v.content, v.mark);
        for (const f of neededBy(v.read)) this.run('INSERT INTO used VALUES (?,?,?)', id, v.n, f);
      }
      return { id, name, unreadable: h.versions.length - versions.length, older: !was };
    });
  }

  rename(id: string, name: string): void {
    const called = line(name, 120);
    if (!called) throw new LibraryError('Il manque un nom.');
    if (!this.run('UPDATE project SET name = ? WHERE id = ?', called, id)) throw new LibraryError('Projet inconnu.', 404);
  }

  // --- upkeep ---------------------------------------------------------------------

  /** Into the trash, or out of it. A file that a project uses stays out of the trash. */
  trash(what: 'asset' | 'project', key: string, into = true): void {
    if (into && what === 'asset') {
      const by = this.assets().find((a) => a.sha256 === key)?.projects ?? [];
      if (by.length) throw new LibraryError(`Ce fichier sert dans : ${by.map((p) => p.name).join(', ')}.`, 409);
    }
    const sql = what === 'asset' ? 'UPDATE asset SET trashed_at = ? WHERE sha256 = ?' : 'UPDATE project SET trashed_at = ? WHERE id = ?';
    if (!this.run(sql, into ? this.now() : null, key)) throw new LibraryError(what === 'asset' ? 'Fichier inconnu.' : 'Projet inconnu.', 404);
  }

  /** A project of the trash, deleted now. The files that only it used go into the trash. */
  remove(id: string): void {
    this.tx(() => {
      const r = this.row('SELECT trashed_at FROM project WHERE id = ?', id);
      if (!r) throw new LibraryError('Projet inconnu.', 404);
      if (!r.trashed_at) throw new LibraryError('Mettez d’abord ce projet à la corbeille.', 409);
      const files = this.rows('SELECT DISTINCT sha256 FROM used WHERE project = ?', id);
      this.run('DELETE FROM project WHERE id = ?', id);
      this.run('DELETE FROM chat WHERE project = ?', id);
      for (const { sha256 } of files) this.run('UPDATE asset SET trashed_at = ? WHERE sha256 = ? AND trashed_at IS NULL AND sha256 NOT IN (SELECT sha256 FROM used)', this.now(), sha256);
    });
  }
  names = (): string[] => this.rows("SELECT DISTINCT author FROM version WHERE author <> '' ORDER BY author").map((r) => String(r.author));
  /** A person's first name, taken off every version. Their work stays. */
  forget(name: string): number { return this.run("UPDATE version SET author = '' WHERE author = ? AND author <> ''", name); }

  /** Really deletes what went into the trash before this date and has not been saved since either; never a file that a version still names. */
  purge(before: string): { projects: number; assets: number; bytes: number } {
    const { projects, gone } = this.tx(() => {
      const old = this.rows('DELETE FROM project WHERE trashed_at < ?1 AND NOT EXISTS (SELECT 1 FROM version v WHERE v.project = project.id AND v.saved_at >= ?1) RETURNING id', before);
      for (const { id } of old) this.run('DELETE FROM chat WHERE project = ?', id);
      const projects = old.length;
      const gone = this.rows('DELETE FROM asset WHERE trashed_at < ? AND sha256 NOT IN (SELECT sha256 FROM used) RETURNING sha256, size', before);
      return { projects, gone };
    });
    // After the list: a file held by another program is then only left over, never named and missing.
    for (const { sha256 } of gone) this.tx(() => { if (!this.asset(String(sha256))) try { rmSync(this.pathOf(String(sha256)), { force: true }); } catch { /* left over */ } });
    return { projects, assets: gone.length, bytes: gone.reduce((s, a) => s + Number(a.size), 0) };
  }

  private sound(): boolean {
    try { return this.row('PRAGMA integrity_check')?.integrity_check === 'ok'; } catch (e) { if (isDamage(e)) return false; throw e; }
  }
  usage(): { assets: number; trashed: number; projects: number } {
    const r = this.row('SELECT coalesce(sum(size), 0) AS a, coalesce(sum(size) FILTER (WHERE trashed_at IS NOT NULL), 0) AS t, (SELECT coalesce(sum(length(content)), 0) FROM version) AS p FROM asset')!;
    return { assets: Number(r.a), trashed: Number(r.t), projects: Number(r.p) };
  }

  /** What the last full reading found (keep.ts). */
  health(): { readAt: string | null; damaged: string[] } {
    const r = this.row('SELECT read_at, damaged FROM library')!;
    return { readAt: r.read_at as string | null, damaged: JSON.parse(String(r.damaged)) as string[] };
  }
  noteHealth(readAt: string, damaged: string[]): void { this.run('UPDATE library SET read_at = ?, damaged = ?', readAt, JSON.stringify(damaged)); }

  /** `deep` reads every file again. Repairs nothing: it says what is wrong. */
  async check(deep = false): Promise<{ database: boolean; missing: string[]; damaged: string[]; unknown: string[] }> {
    const database = this.sound();
    const known = this.rows('SELECT sha256, size FROM asset');
    const [missing, damaged]: string[][] = [[], []];
    for (const { sha256, size } of known as { sha256: string; size: number }[]) {
      const file = this.pathOf(sha256);
      const real = statSync(file, { throwIfNoEntry: false })?.size;
      if (real === undefined) missing.push(sha256);
      else if (real !== size || (deep && (await hashOf(file)) !== sha256)) damaged.push(sha256);
    }
    const names = new Set(known.map((r) => r.sha256));
    const root = path.join(this.dir, 'assets');
    const unknown = existsSync(root) ? readdirSync(root, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? readdirSync(path.join(root, d.name)) : [d.name])).filter((f) => !names.has(f)) : [];
    return { database, missing, damaged, unknown };
  }

  /**
   * A copy of the library in another folder: it is itself a library, and opens as one. Files already there are not
   * copied again. The list is replaced last, in one step: a copy that is cut off leaves the previous one whole.
   */
  async backup(to: string): Promise<{ copied: number; missing: string[]; damaged: string[] }> {
    await mkdir(to, { recursive: true });
    const [there, here] = [realpathSync.native(to), realpathSync.native(this.dir)];
    if (there === here || there.startsWith(here + path.sep)) throw new LibraryError('Choisissez un autre dossier que celui de la bibliothèque.');
    const list = path.join(to, LIST);
    const { DatabaseSync } = sqlite();
    if (existsSync(list)) {
      let theirs: string | undefined;
      const old = new DatabaseSync(list, { readOnly: true });
      try { theirs = String((old.prepare('SELECT id FROM library').get() as Row).id); } catch { /* damaged: this copy replaces it */ } finally { old.close(); }
      if (theirs !== undefined && theirs !== this.id()) throw new LibraryError('Ce dossier contient la sauvegarde d’une autre bibliothèque. Choisissez-en un autre.', 409);
    }
    const fresh = `${list}.new`;
    await this.copyList(fresh);
    const copy = new DatabaseSync(fresh, { readOnly: true });
    let files: { sha256: string; size: number }[];
    try { files = copy.prepare('SELECT sha256, size FROM asset').all() as typeof files; } finally { copy.close(); }
    let copied = 0;
    const missing: string[] = [];
    const damaged: string[] = [];
    for (const { sha256, size } of files) {
      const from = this.pathOf(sha256);
      const dest = path.join(to, 'assets', sha256.slice(0, 2), sha256);
      if (statSync(dest, { throwIfNoEntry: false })?.size === size && (await hashOf(dest)) === sha256) continue;
      if (!existsSync(from)) { missing.push(sha256); continue; }
      await mkdir(path.dirname(dest), { recursive: true });
      await copyFile(from, `${dest}.new`);
      if ((await hashOf(`${dest}.new`)) !== sha256) { damaged.push(sha256); await rm(`${dest}.new`); continue; }
      await rename(`${dest}.new`, dest);
      copied++;
    }
    // Moved meanwhile by another Polis, which may have made a newer backup here.
    this.here();
    for (const rest of ['-wal', '-shm']) await rm(list + rest, { force: true });
    await rename(fresh, list);
    writeFileSync(path.join(to, MARK), JSON.stringify({ id: this.id() }));
    return { copied, missing, damaged };
  }

  /**
   * The list alone, copied to this new file and checked there. In one step, which no save can interrupt: SQLite's gradual
   * copy starts again at each save, and with a save from this same Polis gives a damaged copy of a sound list.
   */
  async copyList(to: string): Promise<void> {
    await rm(to, { force: true });
    try {
      if (!this.sound()) throw new LibraryError(UNREADABLE, 500);
      this.db.prepare('VACUUM INTO ?').run(to);
      const f = await open(to, 'r+');
      await f.sync().finally(() => f.close()); // SQLite does not do it here
      // The list was read whole just above: what is wrong now is wrong in the copy.
      if (!reads(to)) throw new LibraryError('La copie n’a pas pu être relue. Elle sera refaite.', 503);
    } catch (e) {
      await rm(to, { force: true });
      throw inFrench(e);
    }
  }
}
/** Read whole, or null. */
export function readable(text: string): ReadProject | null {
  try { const r = readProject(text); return r.lost || r.project.scanLost || r.project.shapesLost ? null : r; } catch { return null; }
}
function reads(file: string): boolean {
  try {
    const db = new (sqlite().DatabaseSync)(file, { readOnly: true });
    try { return (db.prepare('PRAGMA integrity_check').get() as Row).integrity_check === 'ok'; } finally { db.close(); }
  } catch {
    return false;
  }
}
const filled = (dir: string): boolean => existsSync(dir) && readdirSync(dir).length > 0;

export async function hashOf(file: string): Promise<string> {
  const h = createHash('sha256');
  for await (const part of createReadStream(file)) h.update(part as Buffer);
  return h.digest('hex');
}
