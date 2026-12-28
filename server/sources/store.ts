/**
 * Answers of the public services, kept on this computer: `sources.sqlite` for what is known of each, small ones inside,
 * large ones as files in `bodies/`, named by their fingerprint. Everything here can be asked again: a damaged or full
 * store is emptied or left aside, never repaired, and never stops Polis.
 */

import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { gunzipSync, gzipSync } from 'node:zlib';

// Not an import: Vite 5 does not know this module and looks for a package named "sqlite".
const sqlite = () => process.getBuiltinModule('node:sqlite');

export interface Answer {
  type: string;
  body: Buffer;
  sha256: string;
  /** When the service gave it, and when it last said that it is still so. */
  fetchedAt: number;
  checkedAt: number;
  expiresAt: number;
  etag?: string;
  modified?: string;
  contentRange?: string;
}
export interface Known { service: string; url: string; licence: string }
export interface Count { service: string; calls: number; avoided: number; bytes: number; failures: number }

const SMALL = 200_000;
const VERSION = 1;
const SCHEMA = `
CREATE TABLE answer (key TEXT PRIMARY KEY, service TEXT NOT NULL, url TEXT NOT NULL, licence TEXT NOT NULL, type TEXT NOT NULL, sha256 TEXT NOT NULL,
  size INTEGER NOT NULL, gz INTEGER NOT NULL, body BLOB, fetched_at INTEGER NOT NULL, checked_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER NOT NULL,
  etag TEXT, modified TEXT, content_range TEXT) STRICT;
CREATE INDEX answer_used ON answer (used_at);
CREATE INDEX answer_body ON answer (sha256);
CREATE TABLE call_log (day TEXT NOT NULL, service TEXT NOT NULL, calls INTEGER NOT NULL, avoided INTEGER NOT NULL, bytes INTEGER NOT NULL, failures INTEGER NOT NULL, PRIMARY KEY (day, service)) STRICT;`;

type Line = { type: string; sha256: string; gz: number; body: Uint8Array | null; fetched_at: number; checked_at: number; expires_at: number; etag: string | null; modified: string | null; content_range: string | null };
export const hash = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');
/** Already compressed: once more would cost time and gain nothing. */
const packed = (type: string) => /gzip|png|parquet|octet-stream/.test(type);

export class Store {
  private db: DatabaseSync;
  private since = 0;
  constructor(readonly dir: string, readonly limit = 4 * 1024 ** 3, private now = Date.now) {
    mkdirSync(path.join(dir, 'bodies'), { recursive: true });
    try {
      this.db = this.open();
    } catch (e) {
      // Damaged, or written by a newer Polis: begun again. Busy or refused: said, and Polis works without it.
      const code = (e as { errcode?: number }).errcode ?? 0;
      if (![11, 26].includes(code & 255) && (e as Error).message !== 'version') throw e;
      this.clear();
      this.db = this.open();
    }
    this.clean();
  }
  private clear(): void {
    for (const f of ['sources.sqlite', 'sources.sqlite-wal', 'sources.sqlite-shm', 'bodies']) rmSync(path.join(this.dir, f), { recursive: true, force: true });
    mkdirSync(path.join(this.dir, 'bodies'), { recursive: true });
  }
  private open(): DatabaseSync {
    const db = new (sqlite().DatabaseSync)(path.join(this.dir, 'sources.sqlite'));
    try {
      db.exec('PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA auto_vacuum = INCREMENTAL;');
      const { user_version: v } = db.prepare('PRAGMA user_version').get() as { user_version: number };
      if (v !== 0 && v !== VERSION) throw new Error('version');
      if (v === 0) {
        db.exec('BEGIN IMMEDIATE');
        // Another Polis may have made it in the meantime.
        if (!(db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version) db.exec(`${SCHEMA} PRAGMA user_version = ${VERSION};`);
        db.exec('COMMIT');
      }
      return db;
    } catch (e) {
      db.close();
      throw e;
    }
  }
  close(): void { this.db.close(); }

  private file(sha: string): string { return path.join(this.dir, 'bodies', sha.slice(0, 2), sha); }

  /** Is there an answer that need not be asked again? `anyAge`: or an old one, for want of better. */
  has(key: string, anyAge = false): boolean {
    return !!this.db.prepare('SELECT 1 FROM answer WHERE key = ? AND expires_at > ?').get(key, anyAge ? 0 : this.now());
  }

  /** Whatever its age. Undefined when never kept, or when what is on the disk is no longer what was kept. */
  get(key: string): Answer | undefined {
    const l = this.db.prepare('SELECT type, sha256, gz, body, fetched_at, checked_at, expires_at, etag, modified, content_range FROM answer WHERE key = ?').get(key) as Line | undefined;
    if (!l) return undefined;
    let body: Buffer;
    try {
      const raw = l.body ? Buffer.from(l.body) : readFileSync(this.file(l.sha256));
      body = l.gz ? gunzipSync(raw) : raw;
      if (hash(body) !== l.sha256) throw new Error('abîmé');
    } catch {
      this.db.prepare('DELETE FROM answer WHERE key = ?').run(key);
      if (!l.body) rmSync(this.file(l.sha256), { force: true });
      return undefined;
    }
    this.db.prepare('UPDATE answer SET used_at = ? WHERE key = ?').run(this.now(), key);
    return { type: l.type, body, sha256: l.sha256, fetchedAt: l.fetched_at, checkedAt: l.checked_at, expiresAt: l.expires_at, etag: l.etag ?? undefined, modified: l.modified ?? undefined, contentRange: l.content_range ?? undefined };
  }

  put(key: string, about: Known, a: Pick<Answer, 'type' | 'body' | 'expiresAt' | 'etag' | 'modified' | 'contentRange'>): Answer {
    const sha = hash(a.body);
    const gz = !packed(a.type);
    const kept = gz ? gzipSync(a.body, { level: 5 }) : a.body;
    const inside = kept.length <= SMALL;
    if (!inside) {
      const file = this.file(sha);
      // Always written again: one left damaged by a power cut would otherwise stay so.
      mkdirSync(path.dirname(file), { recursive: true });
      const part = `${file}.${randomUUID()}.part`;
      try {
        writeFileSync(part, kept);
        renameSync(part, file);
      } finally {
        rmSync(part, { force: true });
      }
    }
    const t = this.now();
    this.db.prepare('INSERT OR REPLACE INTO answer VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(key, about.service, about.url, about.licence, a.type, sha, kept.length, +gz, inside ? kept : null, t, t, a.expiresAt, t, a.etag ?? null, a.modified ?? null, a.contentRange ?? null);
    if ((this.since += kept.length) > this.limit / 20) this.clean();
    return { ...a, sha256: sha, fetchedAt: t, checkedAt: t };
  }
  /** The service says that nothing has changed. */
  confirm(key: string, expiresAt: number): void {
    this.db.prepare('UPDATE answer SET checked_at = ?, expires_at = ? WHERE key = ?').run(this.now(), expiresAt, key);
  }

  usage(): { answers: number; bytes: number } {
    return this.db.prepare('SELECT count(*) AS answers, coalesce(sum(size), 0) AS bytes FROM answer').get() as { answers: number; bytes: number };
  }
  /** Over the limit, those not used for longest go first, down to nine tenths. Then files that no line names. */
  clean(): void {
    this.since = 0;
    let { bytes } = this.usage();
    if (bytes > this.limit) {
      const old = this.db.prepare('SELECT key, size FROM answer ORDER BY used_at').all() as { key: string; size: number }[];
      const out = this.db.prepare('DELETE FROM answer WHERE key = ?');
      for (const { key, size } of old) {
        if (bytes <= this.limit * 0.9) break;
        out.run(key);
        bytes -= size;
      }
      this.db.exec('PRAGMA incremental_vacuum;');
    }
    const named = this.db.prepare('SELECT 1 FROM answer WHERE sha256 = ? AND body IS NULL');
    const root = path.join(this.dir, 'bodies');
    for (const two of readdirSync(root)) {
      for (const f of readdirSync(path.join(root, two))) {
        const file = path.join(root, two, f);
        // A young one may be on its way in, from another Polis of this computer.
        try { if (!named.get(f) && this.now() - statSync(file).mtimeMs > 600_000) rmSync(file, { force: true }); } catch { /* gone meanwhile */ }
      }
    }
  }

  count(service: string, c: Partial<Omit<Count, 'service'>>): void {
    this.db.prepare(`INSERT INTO call_log VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (day, service) DO UPDATE SET
      calls = calls + excluded.calls, avoided = avoided + excluded.avoided, bytes = bytes + excluded.bytes, failures = failures + excluded.failures`)
      .run(new Date(this.now()).toISOString().slice(0, 10), service, c.calls ?? 0, c.avoided ?? 0, c.bytes ?? 0, c.failures ?? 0);
  }
  /** From that day (YYYY-MM-DD) on. */
  counts(from: string): Count[] {
    return this.db.prepare('SELECT service, sum(calls) AS calls, sum(avoided) AS avoided, sum(bytes) AS bytes, sum(failures) AS failures FROM call_log WHERE day >= ? GROUP BY service ORDER BY sum(calls) + sum(avoided) DESC').all(from) as unknown as Count[];
  }
}
