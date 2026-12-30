/**
 * Old libraries and .polis files of this computer, and their projects taken into the library in use. What is found is only
 * read: a list is copied to a temporary folder and opened there. Nothing in the library is replaced; a project that is
 * here in another state comes in beside it. The page never names a path: it gives back the key of something found here.
 */

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, openAsBlob, readdirSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { line, readAsset, type Asset } from '../../src/library/asset';
import { neededBy, openPolis, undated, writeProject, type OpenedProject } from '../../src/library/container';
import { chosen } from './backup';
import { copiesFound, realPlace } from './folder';
import { isCopy } from './keep';
import { droppedIn, hashOf, Library, LibraryError, LIST, readable, type History } from './library';
import { onlineOnly, readList, type FoundProject, type FoundVersion } from './read';

export interface Old {
  key: string; name: string; parcel: string; savedAt: string; versions: number;
  /** The file or folder, to be recognised by the person. */
  from: string;
  kind: 'library' | 'copy' | 'file';
  /** The library in use has this project in another state: it will come beside it. */
  beside: boolean;
  /** Files it brings, that the library lacks. With every version already here, only they are taken. */
  files: number;
  /** Versions, or parts of a file, that cannot be read: they will be left out. */
  unreadable: number;
}
export interface OldFound {
  projects: Old[];
  /** Found, and already whole in the library. */
  known: number;
  /** Found again elsewhere, and whole in the projects above: not in the library yet. */
  twice: number;
  unread: { from: string; why: string }[];
  /** Not everything was looked at: time, number of files, or folders too deep. */
  cut: boolean;
}
export interface Taken {
  id: string; name: string;
  /** Files found nowhere. */
  missing: number;
  /** Versions, or parts of a file, left out. */
  unreadable: number;
  /** The latest version was one of them: the project opens on the one before. */
  older: boolean;
}
type Source = { file: string; kind: Old['kind']; /** The folder of the library. */ dir: string; id: string };

const SKIP = /^(?:[.$].*|node_modules|appdata|application data|windows|program files.*|programdata)$/i;
const DEPTH = 7;
const MAX_FILES = 500;
const TIME = { look: 15_000, list: 20_000, file: 5000, all: 60_000 };
const SLOW = 'Ce fichier met trop de temps à se lire.';

/** The usual places of a person's files. */
export function usualRoots(env: NodeJS.ProcessEnv = process.env, home = homedir()): string[] {
  const all = [...['Desktop', 'Documents', 'Downloads', 'Bureau', 'Téléchargements'].map((d) => path.join(home, d)), ...[env.OneDrive, env.OneDriveCommercial].filter((d): d is string => !!d)];
  return [...new Set(all.filter((d) => existsSync(d)).map(realPlace))];
}

async function look(roots: string[], deadline: number): Promise<{ lists: string[]; copies: string[]; files: string[]; cut: boolean }> {
  const [lists, copies, files]: string[][] = [[], [], []];
  const seen = new Set<string>();
  let cut = false;
  const next = roots.map((dir) => ({ dir, depth: 0 }));
  while (next.length) {
    if (Date.now() > deadline || files.length >= MAX_FILES) { cut = true; break; }
    const { dir, depth } = next.shift()!;
    if (seen.has(dir)) continue;
    seen.add(dir);
    const all = await readdir(dir, { withFileTypes: true }).catch(() => []);
    // Links are not followed.
    for (const e of all) {
      const at = path.join(dir, e.name);
      if (e.isFile() && e.name === LIST) lists.push(at);
      else if (e.isFile() && /\.polis$/i.test(e.name)) files.push(at);
      else if (e.isDirectory() && !SKIP.test(e.name)) {
        // The list of a library may be gone, and its copies still there.
        if (e.name.endsWith('-copies')) copies.push(at.slice(0, -7));
        if (depth < DEPTH) next.push({ dir: at, depth: depth + 1 });
        else cut = true;
      }
    }
  }
  return { lists, copies, files, cut };
}

const digest = (text: string) => createHash('sha256').update(text).digest('base64');
/** Two texts of the same work are equal, whenever they were written. */
const same = (text: string): string => { try { return digest(undated(text)); } catch { return digest(text); } };
const has = (l: Library, sha256: string) => !!l.asset(sha256) && existsSync(l.pathOf(sha256));
const place = (dir: string, sha256: string) => path.join(dir, 'assets', sha256.slice(0, 2), sha256);
const breathe = () => new Promise((next) => setImmediate(next));

/** Every version of the library in use, and the project that has it. */
async function stock(lib: Library): Promise<Map<string, string>> {
  const all = new Map<string, string>();
  for (const { id } of lib.projects()) {
    for (const v of lib.history(id).versions) all.set(same(v.content), id);
    await breathe();
  }
  return all;
}

async function openFile(file: string, ms: number): Promise<OpenedProject> {
  if (onlineOnly(statSync(file))) throw new LibraryError('Ce fichier est seulement en ligne. Dans l’Explorateur, choisissez « Toujours conserver sur cet appareil », puis cherchez de nouveau.');
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([openAsBlob(file).then(openPolis), new Promise<never>((_, no) => { timer = setTimeout(() => no(new LibraryError(SLOW, 503)), Math.max(1, ms)); })]);
  } finally {
    clearTimeout(timer);
  }
}
const lostIn = (p: OpenedProject) => p.lost + (p.project.scanLost ? 1 : 0) + (p.project.shapesLost ?? 0);
const nameOf = (file: string) => path.basename(file).replace(/\.polis$/i, '');

export function createFinder(roots: () => string[] = usualRoots, limits: Partial<typeof TIME> = {}) {
  const time = { ...TIME, ...limits };
  let sources = new Map<string, Source>();

  /** The folder the person shows. Null: they gave up. */
  const where = () => chosen('Où chercher d’anciens projets ?', 'Chercher ici');

  /** `base`: the usual folder; `lib`: the library in use; `at`: a folder the person showed, or false for the usual places. Writes nothing there. */
  async function find(lib: Library, base: string, at: string | false): Promise<OldFound> {
    const start = Date.now();
    const until = start + time.all;
    const { lists, copies, files, cut } = await look(at === false ? roots() : [realPlace(at)], start + time.look);
    const home = path.dirname(base);
    if (at === false && existsSync(home)) for (const d of readdirSync(home)) {
      lists.push(path.join(home, d, LIST));
      if (d.endsWith('-copies')) copies.push(path.join(home, d.slice(0, -7)));
    }
    const mine = realPlace(lib.dir);
    const dirs = [...new Set(lists.filter((f) => existsSync(f)).map((f) => realPlace(path.dirname(f))))].filter((d) => d !== mine);
    // Whole libraries first, then their copies of each day, the latest first: a project is shown once.
    const places: Omit<Source, 'id'>[] = dirs.map((dir) => ({ file: path.join(dir, LIST), kind: 'library', dir }));
    for (const dir of new Set([...dirs, ...copies.map(realPlace)])) {
      const c = copiesFound(dir);
      if (dir === mine || !existsSync(c)) continue;
      for (const f of readdirSync(c).filter(isCopy).sort().reverse()) places.push({ file: path.join(c, f), kind: 'copy', dir });
    }

    const found: OldFound = { projects: [], known: 0, twice: 0, unread: [], cut };
    const fresh = new Map<string, Source>();
    const ids = new Set(lib.projects().map((p) => p.id));
    const texts = await stock(lib);
    const dropped = droppedIn(lib.dir);
    // What is in the projects shown so far.
    const [shown, brought] = [new Set<string>(), new Set<string>()];
    const [known, twice] = [new Set<string>(), new Set<string>()];
    /** Projects each library threw away on purpose: its copies still have them. */
    const thrown = new Set<string>();
    /** Libraries read whole: what they dropped with time was replaced by what they have. */
    const whole = new Map<string, Set<string>>();

    type Version = Omit<FoundVersion, 'content'> & { text: string; parcel: string | null; needs: string[] };
    const judge = (s: Omit<Source, 'id'>, p: FoundProject, all: Version[]) => {
      const key = `${s.dir}|${p.id}`;
      if (p.trashed) { if (s.kind === 'library') thrown.add(key); return; }
      if (s.kind === 'copy' && thrown.has(key)) return;
      const name = line(p.name, 120);
      const good = all.filter((v) => v.parcel !== null);
      const bad = all.filter((v) => v.parcel === null && !texts.has(v.text)).length;
      if (!good.length) { found.unread.push({ from: s.file, why: `« ${name} » est illisible.` }); return; }
      const here = (v: Version) => texts.has(v.text) || dropped.has(v.mark);
      const files = [...new Set(good.flatMap((v) => v.needs))].filter((f) => !has(lib, f) && !brought.has(f) && existsSync(place(s.dir, f)));
      const news = good.filter((v) => !here(v));
      if (!files.length && news.every((v) => shown.has(v.text) || whole.get(s.dir)?.has(v.mark))) {
        if (!news.length) known.add(p.id);
        else if (s.kind === 'library') twice.add(key);
        if (bad && s.kind === 'library') found.unread.push({ from: s.file, why: `« ${name} » : ${bad} version${bad > 1 ? 's' : ''} illisible${bad > 1 ? 's' : ''}.` });
        return;
      }
      for (const v of good) shown.add(v.text);
      for (const f of files) brought.add(f);
      const top = good.find((v) => v.head) ?? good.filter((v) => !v.side).at(-1) ?? good.at(-1)!;
      const id = randomUUID();
      fresh.set(id, { ...s, id: p.id });
      found.projects.push({ key: id, name: name || top.parcel!, parcel: top.parcel!, savedAt: top.savedAt, versions: good.length, from: s.file, kind: s.kind, beside: news.length > 0 && ids.has(p.id), files: files.length, unreadable: bad });
    };
    for (const s of places) {
      if (Date.now() >= until) { found.cut = true; break; }
      let p: FoundProject | undefined;
      let all: Version[] = [];
      const close = () => { if (p) judge(s, p, all); p = undefined; all = []; };
      try {
        await readList(s.file, Math.min(until, Date.now() + time.list), {
          project: (next) => { close(); p = next; },
          version: ({ content, ...v }) => {
            const read = content === null ? null : readable(content);
            all.push({ ...v, text: content === null ? '' : read ? digest(undated(content)) : digest(content), parcel: read && read.project.parcel.id, needs: read ? neededBy(read) : [] });
          },
        });
        close();
        if (s.kind === 'library') whole.set(s.dir, droppedIn(s.dir));
      } catch (e) {
        // What was read before the damage counts.
        close();
        found.unread.push({ from: s.file, why: e instanceof LibraryError ? e.message : 'Liste illisible.' });
      }
    }
    for (const f of files) {
      if (Date.now() >= until) { found.cut = true; break; }
      try {
        const p = await openFile(f, Math.min(time.file, until - Date.now()));
        const text = same(writeProject(p));
        const unreadable = lostIn(p);
        const brings = [...p.carried].filter((a) => !has(lib, a) && !brought.has(a));
        if (!brings.length && (texts.has(text) || shown.has(text))) {
          (texts.has(text) ? known : twice).add(f);
          if (unreadable) found.unread.push({ from: f, why: 'Une partie de ce fichier est illisible.' });
          continue;
        }
        shown.add(text);
        for (const a of brings) brought.add(a);
        const key = randomUUID();
        fresh.set(key, { file: f, kind: 'file', dir: '', id: '' });
        found.projects.push({ key, name: nameOf(f), parcel: p.project.parcel.id, savedAt: p.project.savedAt || statSync(f).mtime.toISOString(), versions: 1, from: f, kind: 'file', beside: false, files: brings.length, unreadable });
      } catch (e) {
        found.unread.push({ from: f, why: (e as Error).message });
      }
    }
    found.known = known.size;
    found.twice = twice.size;
    found.projects.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    sources = fresh;
    return found;
  }

  /** One project, with every version and every file that can be read. */
  async function take(lib: Library, key: string): Promise<Taken> {
    const s = sources.get(key);
    if (!s) throw new LibraryError('Cherchez de nouveau : cette liste n’est plus à jour.', 409);
    if (!existsSync(s.file)) throw new LibraryError('Ce fichier n’est plus là. Rien n’a été changé.', 404);
    const texts = await stock(lib);
    /** Everything is here already, but for files: no second project. */
    const already = (text: string): { id: string; name: string } => {
      const id = texts.get(text)!;
      const p = lib.projects().find((x) => x.id === id)!;
      if (p.trashedAt) lib.trash('project', id, false);
      return { id, name: p.name };
    };
    let missing = 0;
    let done: Omit<Taken, 'missing'>;
    if (s.kind === 'file') {
      const p = await openFile(s.file, time.all);
      for (const a of p.assets) if (!has(lib, a.sha256)) {
        // One damaged file does not hold back the project.
        const b = p.carried.has(a.sha256) ? await p.file(a.sha256).catch(() => null) : null;
        if (b) await lib.addAsset(b.stream() as unknown as AsyncIterable<Uint8Array>, a);
        else missing++;
      }
      const text = writeProject(p);
      const name = nameOf(s.file);
      done = { ...(texts.has(same(text)) ? already(same(text)) : { id: lib.saveProject({ text, name, kind: 'kept' }).id, name }), unreadable: lostIn(p), older: false };
    } else {
      let h: History | undefined;
      const dropped = droppedIn(lib.dir);
      const known = new Map<string, Asset>();
      const needs = new Set<string>();
      let top = '';
      let all = true;
      let count = 0;
      await readList(s.file, Date.now() + time.all, {
        project: (p) => { h = { id: p.id, name: p.name, parcel: '', at: [0, 0], head: -1, createdAt: p.createdAt, versions: [] }; },
        version: (v) => {
          const read = v.content === null ? null : readable(v.content);
          if (read) {
            const text = same(v.content!);
            if (texts.has(text)) { if (v.head || !top) top = text; } else if (!dropped.has(v.mark)) all = false;
            for (const f of neededBy(read)) needs.add(f);
            for (const a of read.assets) known.set(a.sha256, a);
          }
          // Out of range, a number says nothing any more: its place does.
          const n = v.n || -2 - count++;
          if (v.head) h!.head = n;
          h!.versions.push({ n, savedAt: v.savedAt, author: v.author, kind: v.kind, side: v.side ? 1 : 0, content: v.content ?? '', mark: v.mark });
        },
        asset: (r) => {
          let frame: unknown = null;
          try { frame = JSON.parse(String(r.frame)); } catch { /* not determined */ }
          const a = readAsset({ ...r, frame });
          if (a) known.set(a.sha256, a);
        },
      }, s.id);
      if (!h) throw new LibraryError('Ce projet n’est plus dans cette liste. Rien n’a été changé.', 404);
      for (const sha256 of needs) {
        if (has(lib, sha256)) continue;
        const from = place(s.dir, sha256);
        const info = known.get(sha256);
        if (info && existsSync(from) && (await hashOf(from)) === sha256) await lib.addAsset(createReadStream(from), info);
        else missing++;
      }
      done = all && top ? { ...already(top), unreadable: h.versions.filter((v) => !readable(v.content)).length, older: false } : lib.takeHistory(h);
    }
    sources.delete(key);
    return { ...done, missing };
  }
  return { where, find, take };
}
