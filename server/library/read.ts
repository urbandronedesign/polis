/**
 * Reads a list found on this computer, which may be anyone's: a copy of it, in a thread of its own, for a limited time.
 * The thread is made from text: the built server is one bundle, and the installed app cannot start itself as Node.
 *
 * A thread cannot be stopped inside one call to SQLite. So what could make a call endless is refused before anything is
 * read (views, computed columns), and the thread stops between two rows.
 */

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdtempSync, rmSync, statSync, type Stats } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { LibraryError, LIST, MAX_N } from './library';

const MAX_LIST = 500_000_000;
/** Longest text of a project (container.ts). */
const MAX_TEXT = 2_000_000;

export interface FoundProject { id: string; name: string; createdAt: string; trashed: boolean }
/** `n` 0: not a number Polis gives. `content` null: too long, or not a text. */
export interface FoundVersion { n: number; head: boolean; side: boolean; kind: string; savedAt: string; author: string; mark: string; content: string | null }
/** Each project comes before its versions, by number. */
export interface Reading { project?: (p: FoundProject) => void; version?: (v: FoundVersion) => void; /** Only with `only`. */ asset?: (a: Record<string, unknown>) => void }

const SLOW = () => new LibraryError('Cette liste met trop de temps à se lire.', 503);
const SAID: Record<string, string> = {
  newer: 'Cette bibliothèque vient d’une version plus récente de Polis : mettez Polis à jour.',
  foreign: 'Ce n’est pas une bibliothèque de Polis.',
};

const READER = String.raw`
const { parentPort: port, workerData: { list, only, maxN, maxText } } = process.getBuiltinModule('node:worker_threads');
const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const COLUMNS = {
  asset: 'sha256 name kind size source licence author date frame added_at trashed_at', project: 'id name parcel lon lat head created_at trashed_at',
  version: 'project n saved_at author kind side content mark', used: 'project n sha256', library: 'id read_at damaged',
  chat: 'id project parcel title model created_at updated_at turns rev words content',
};
let next;
port.on('message', () => next());
// One at a time: the page's thread answers when it has done with it.
const say = (m) => new Promise((ok) => { next = ok; port.postMessage(m); });
const refuse = (bad) => { throw Object.assign(new Error(bad), { bad }); };
const text = (v) => (typeof v === 'string' ? v.slice(0, 300) : '');
async function read(db) {
  db.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON');
  const own = (name) => Object.hasOwn(COLUMNS, name) || /^sqlite_(schema|sequence|stat\d)$/.test(name);
  for (const r of db.prepare('SELECT type, name, sql FROM sqlite_schema').iterate()) {
    const sql = String(r.sql ?? '');
    if (r.type === 'table' ? !own(r.name) || !/^CREATE TABLE\s/i.test(sql) || /\b(check|generated)\b/i.test(sql) : r.type !== 'index' || (sql && r.name !== 'used_file')) refuse('foreign');
  }
  // What SQLite itself made of it: the words above may lie.
  for (const t of db.prepare('PRAGMA table_list').iterate()) if (t.schema === 'main' && (t.type !== 'table' || !own(t.name))) refuse('foreign');
  const at = Number(db.prepare('PRAGMA user_version').get().user_version);
  if (at > 3) refuse('newer');
  if (at < 1) refuse('foreign');
  for (const [name, all] of Object.entries(COLUMNS)) {
    const wanted = name === 'chat' && at < 3 ? [] : all.split(' ').filter((c) => at > 1 || c !== 'mark');
    const has = db.prepare('PRAGMA table_xinfo(' + name + ')').all();
    if (has.length !== wanted.length || has.some((c) => c.hidden || !wanted.includes(c.name))) refuse('foreign');
  }
  const versions = db.prepare("SELECT CASE WHEN typeof(n) = 'integer' AND n BETWEEN 1 AND " + maxN + " THEN n ELSE 0 END AS n, n = (SELECT head FROM project WHERE id = ?1) AS head, side = 1 AS side, kind, "
    + "saved_at, author, " + (at > 1 ? 'mark' : "'' AS mark") + ", CASE WHEN typeof(content) = 'text' AND length(content) <= " + maxText + " THEN content END AS content FROM version WHERE project = ?1 ORDER BY version.n");
  for (const p of db.prepare('SELECT id, name, created_at, trashed_at IS NOT NULL AS trashed FROM project').iterate()) {
    if (typeof p.id !== 'string' || (only !== null && p.id !== only)) continue;
    await say({ project: { id: p.id, name: text(p.name), createdAt: text(p.created_at), trashed: !!p.trashed } });
    for (const v of versions.iterate(p.id)) await say({ version: { n: v.n, head: v.head === 1, side: v.side === 1, kind: text(v.kind), savedAt: text(v.saved_at), author: text(v.author), mark: text(v.mark), content: v.content } });
  }
  if (only !== null) for (const a of db.prepare('SELECT sha256, name, kind, CAST(size AS REAL) AS size, source, licence, author, date, CASE WHEN length(frame) < 1000 THEN frame END AS frame FROM asset').iterate()) await say({ asset: { ...a } });
}
(async () => {
  let db;
  try {
    db = new DatabaseSync(list);
    await read(db);
    port.postMessage({ end: true });
  } catch (e) {
    port.postMessage({ bad: e.bad ?? 'damaged' });
  } finally {
    db?.close();
    port.close();
  }
})();`;

/** A file that the cloud keeps for itself takes no room here: reading it would download it. Tiny files take none either. */
export const onlineOnly = (s: Stats): boolean => process.platform === 'win32' && s.size > 4096 && s.blocks === 0;

async function digest(file: string, signal: AbortSignal, to?: string): Promise<string> {
  const h = createHash('sha256');
  const from = createReadStream(file, { signal });
  if (to === undefined) for await (const part of from) h.update(part as Buffer);
  else await pipeline(from, async function* (parts: AsyncIterable<Buffer>) { for await (const part of parts) { h.update(part); yield part; } }, createWriteStream(to), { signal });
  return h.digest('hex');
}

/**
 * The list and its last saves (-wal), of one same moment: another Polis may write the second into the first between the two
 * copies. Then the first is no longer what was copied, and all is taken again. `between` is for tests.
 */
export async function copyWhole(file: string, to: string, signal: AbortSignal, between?: () => void): Promise<void> {
  for (let i = 0; i < 5; i++) {
    const first = await digest(file, signal, to);
    between?.();
    rmSync(`${to}-wal`, { force: true });
    if (existsSync(`${file}-wal`)) await digest(`${file}-wal`, signal, `${to}-wal`).catch((e: NodeJS.ErrnoException) => { if (e.code !== 'ENOENT') throw e; rmSync(`${to}-wal`, { force: true }); });
    if ((await digest(file, signal)) === first) return;
  }
  throw new LibraryError('Un autre Polis écrit dans cette liste. Fermez-le, puis cherchez de nouveau.', 503);
}

/** Ends by `until`, or throws. Writes nothing beside `file`. */
export async function readList(file: string, until: number, each: Reading, only: string | null = null): Promise<void> {
  const left = until - Date.now();
  if (left <= 0) throw SLOW();
  const parts = [file, `${file}-wal`].flatMap((f) => statSync(f, { throwIfNoEntry: false }) ?? []);
  if (parts.some(onlineOnly)) throw new LibraryError('Cette liste est seulement en ligne. Dans l’Explorateur, choisissez « Toujours conserver sur cet appareil », puis cherchez de nouveau.');
  if (parts.reduce((s, p) => s + p.size, 0) > MAX_LIST) throw new LibraryError('Cette liste est trop grosse (500 Mo au plus).');
  const dir = mkdtempSync(path.join(tmpdir(), 'polis-lire-'));
  let worker: Worker | undefined;
  let timer: NodeJS.Timeout | undefined;
  try {
    const list = path.join(dir, LIST);
    const signal = AbortSignal.timeout(left);
    await copyWhole(file, list, signal).catch((e: Error) => { throw signal.aborted ? SLOW() : e; });
    const w = (worker = new Worker(READER, { eval: true, execArgv: [], env: {}, workerData: { list, only, maxN: MAX_N, maxText: MAX_TEXT }, resourceLimits: { maxOldGenerationSizeMb: 512 } }));
    await new Promise<void>((ok, no) => {
      timer = setTimeout(() => no(SLOW()), Math.max(1, until - Date.now()));
      const lost = () => no(new LibraryError('Liste illisible.'));
      w.once('error', lost).once('exit', lost);
      w.on('message', (m: { project?: FoundProject; version?: FoundVersion; asset?: Record<string, unknown>; end?: true; bad?: string }) => {
        if (m.end) return ok();
        if (m.bad) return no(new LibraryError(SAID[m.bad] ?? 'Liste illisible.'));
        try {
          if (m.project) each.project?.(m.project);
          if (m.version) each.version?.(m.version);
          if (m.asset) each.asset?.(m.asset);
          w.postMessage(0);
        } catch (e) {
          no(e as Error);
        }
      });
    });
  } finally {
    clearTimeout(timer);
    // Not waited for longer: see above.
    if (worker) await Promise.race([worker.terminate(), new Promise((ok) => setTimeout(ok, 2000).unref())]);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); } catch { /* a temporary folder */ }
  }
}
