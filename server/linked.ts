/**
 * /api/linked: a file or a folder of this computer, given by its path to the assistant. Read only: nothing here writes,
 * renames or deletes in it. For the page of this computer alone, behind its session (api.ts); never in a shared Polis.
 *
 *   GET  /        ?project &parcel   the folder linked there, and what can be read in it. `offer`: this project has none, its parcel had one
 *   POST /keep    ?project &parcel   that one goes to this project
 *   POST /choose  ?project &parcel   the system's own window asks for a folder
 *   POST /path    ?project &parcel   body: a path the person typed or pasted. A file comes back; a folder is linked
 *   POST /unlink  ?project &parcel
 *   GET  /file    ?list &n           file `n` of that very list
 *
 * A file of a folder is asked for by its number in a list made here, so no path from the page, from a model or from a
 * document can lead elsewhere. When it is opened it must still be that very file, reached without any link.
 * The paths themselves stay on this computer: they often hold the person's name.
 *
 * What it does not see: a file the person hid with Windows' own attribute, and a second name (hard link) given to a file.
 */

import { randomBytes } from 'node:crypto';
import { constants, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { lstat, open, opendir, readlink, realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import path from 'node:path';
import { checkHead, decodeText, plainName, readable, Refused, sniff } from '../src/chat/files/kinds';
import { folders } from './library/backup';
import { libraryDir } from './library/folder';
import { onlineOnly } from './library/read';
import { dataDir } from './secrets';

export const MOST_FILES = 500;
const MOST_SEEN = 20_000;
const MOST_DEEP = 8;
const LIST_MS = 6000;
const WINDOWS = process.platform === 'win32';

export interface Listed { n: number; /** Below the folder, with « / », cleaned for reading. */ path: string; size: number; at: string; /** Only online (OneDrive): opening it would download it. */ away?: true }
export interface Folder { id: string; /** The list its numbers belong to. */ list: string; name: string; files: Listed[]; /** Not everything is in the list. */ more: boolean }
interface Link { id: string; path: string }

const same = (a: string, b: string) => (WINDOWS ? a.toLowerCase() === b.toLowerCase() : a === b);
export function within(inner: string, outer: string): boolean {
  const [i, o] = WINDOWS ? [inner.toLowerCase(), outer.toLowerCase()] : [inner, outer];
  return i === o || i.startsWith(o.endsWith(path.sep) ? o : o + path.sep);
}

/** Never opened, wherever they are: names that mean a key or a password, what programs keep for themselves. */
const SECRET = /(?:^|[^a-z])(?:mots?[ _-]?de[ _-]?passe|passwords?|passwd|mdps?|pwd|pass[ _-]?phrases?|seed[ _-]?phrases?|identifiants?|cles?[ _-]?privees?|codes?[ _-]?(?:d.?acces|de[ _-]?secours)|credentials?|client[ _-]?secret|tokens?|api[ _-]?keys?|private[ _-]?keys?|id_(?:rsa|dsa|ecdsa|ed25519)|service[ _-]?account|recovery[ _-]?(?:codes?|keys?)|bitlocker)(?:[^a-z]|$)/i;
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]{0,40}PRIVATE KEY|"private_key"\s*:/;
const PROGRAMS = new Set(['node_modules', '$recycle.bin', 'system volume information', '__macosx']);
export const skipped = (name: string): boolean => /^(?:\.|~\$)/.test(name) || PROGRAMS.has(name.toLowerCase()) || /^secrets?\.[a-z]+$/i.test(name)
  || SECRET.test(name.normalize('NFD').replace(/\p{M}/gu, '').replace(/([a-z])([A-Z])/g, '$1 $2'));

/** Where nothing may be read: the system, what programs keep, Polis's own data. */
export interface Limits { home: string; closed: string[] }
export function limitsOf(env: NodeJS.ProcessEnv = process.env, home = homedir()): Limits {
  const own = [dataDir(), path.dirname(libraryDir())];
  return {
    home,
    closed: [...own, ...(WINDOWS
      ? [env.SystemRoot, env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, path.join(home, 'AppData')]
      : ['/etc', '/proc', '/sys', '/dev', '/boot', '/private/etc', '/System', '/Library', path.join(home, 'Library')])].filter((x): x is string => !!x),
  };
}

/** A path the person gave, as text: quotes of « Copier en tant que chemin » taken off. Throws when it is not a plain local one. */
export function plainPath(text: string): string {
  const t = text.trim().replace(/^"(.*)"$/s, '$1').trim();
  if (!t || t.length > 1000 || /[\u0000-\u001f"<>|?*]/.test(t)) throw new Refused('Ce n’est pas un chemin de fichier ou de dossier.');
  // Asking a network address, even once, gives this account's proof of identity to whoever answers there.
  if (WINDOWS && /^[\\/]{2}/.test(t)) throw new Refused('Chemin réseau : ouvrez plutôt ce dossier par « Lier un dossier… », ou copiez le fichier sur ce PC.');
  if (WINDOWS ? !/^[a-z]:[\\/]/i.test(t) : !t.startsWith('/')) throw new Refused(`Donnez le chemin complet, par exemple ${WINDOWS ? 'D:\\Projet\\plan.pdf' : '/Users/moi/Projet/plan.pdf'}.`);
  if (WINDOWS && t.slice(2).includes(':')) throw new Refused('Ce n’est pas un chemin de fichier ou de dossier.');
  return path.normalize(t);
}

/** `real`: with its links followed. */
export function mayOpen(real: string, folder: boolean, limits: Limits): void {
  if (limits.closed.some((d) => within(real, d))) throw new Refused('Ce dossier appartient au système ou à un programme : Polis n’y lit rien.');
  if (path.relative(path.parse(real).root, real).split(path.sep).some((s) => s && skipped(s))) throw new Refused('Dossier ou fichier caché, ou dont le nom annonce une clé ou un mot de passe : Polis ne l’ouvre pas.');
  if (folder && [limits.home, ...limits.closed].some((d) => within(d, real))) throw new Refused('Ce dossier est trop large : il contient toute votre session ou le système. Choisissez le dossier du projet.');
}

const NETWORK = /^(?:[\\/]{2}(?![?.][\\/])|[\\/]{2}[?.][\\/]UNC[\\/]|\\\?\?\\UNC\\)/i;
/** Follows the links of a local path by reading where they point, without going there: a link to a network folder is
 *  refused before Windows shows this account's proof of identity to it. */
export async function staysLocal(at: string): Promise<void> {
  if (!WINDOWS || NETWORK.test(at)) return; // a network folder chosen in the window
  let whole = path.resolve(at);
  for (let hops = 0; hops < 20; hops++) {
    const { root } = path.parse(whole);
    const parts = path.relative(root, whole).split(path.sep).filter(Boolean);
    let here = root;
    let next: string | null = null;
    for (const [i, part] of parts.entries()) {
      here = path.join(here, part);
      const s = await lstat(here).catch(() => null);
      if (!s) return; // not there: said by what comes next
      if (!s.isSymbolicLink()) continue;
      const to = await readlink(here);
      if (NETWORK.test(to)) throw new Refused('Ce chemin mène au réseau : liez son dossier par « Lier un dossier… », ou copiez le fichier sur ce PC.');
      next = path.join(path.resolve(path.dirname(here), to), ...parts.slice(i + 1));
      break;
    }
    if (next === null) return;
    whole = next;
  }
  throw new Refused('Ce chemin passe par trop de raccourcis.');
}

const gone = (e: unknown) => ['ENOENT', 'ENOTDIR', 'ENODEV', 'ENXIO', 'UNKNOWN'].includes((e as NodeJS.ErrnoException).code ?? '');

/** Files Polis can read below `root`, without following any link. */
export async function listFolder(root: string, now = Date.now): Promise<{ files: (Listed & { rel: string })[]; more: boolean }> {
  const found: { rel: string; size: number; at: string; away: boolean }[] = [];
  const until = now() + LIST_MS;
  let seen = 0;
  let more = false;
  // Level by level: when the list is cut short, what is near the top is in it.
  let level = [''];
  for (let deep = 0; level.length && !more; deep++) {
    if (deep > MOST_DEEP) { more = true; break; }
    const next: string[] = [];
    for (const rel of level) {
      const dir = await opendir(path.join(root, rel)).catch((e: unknown) => { if (!rel) throw e; return null; });
      if (!dir) continue; // not allowed to this account
      const names: { name: string; folder: boolean }[] = [];
      for await (const d of dir) {
        if (++seen > MOST_SEEN || now() > until) { more = true; break; }
        if (d.isSymbolicLink() || skipped(d.name)) continue;
        if (d.isDirectory()) names.push({ name: d.name, folder: true });
        else if (d.isFile() && readable(d.name)) names.push({ name: d.name, folder: false });
      }
      names.sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
      for (const { name, folder } of names) {
        const at = rel ? path.join(rel, name) : name;
        if (folder) next.push(at);
        else if (found.length >= MOST_FILES) more = true;
        else {
          const s = await lstat(path.join(root, at)).catch(() => null);
          if (s?.isFile() && s.size) found.push({ rel: at, size: s.size, at: s.mtime.toISOString(), away: onlineOnly(s) });
        }
      }
      if (more) break;
    }
    level = next;
  }
  found.sort((a, b) => a.rel.localeCompare(b.rel, 'fr', { numeric: true }));
  return { more, files: found.map(({ rel, size, at, away }, i) => ({ n: i + 1, rel, path: rel.split(path.sep).map(plainName).join('/'), size, at, ...(away ? { away: true as const } : {}) })) };
}

/** `real` is where the file must be, links followed: anything else found there is refused, even swapped while it opens. */
export async function readOne(real: string): Promise<Buffer> {
  const name = path.basename(real);
  if (!readable(name)) checkHead(name, 1); // says which formats are read
  await staysLocal(real);
  const file = await open(real, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  try {
    const s = await file.stat({ bigint: true });
    if (!s.isFile()) throw new Refused('Ce n’est pas un fichier ordinaire.');
    const straight = same(await realpath(real), real);
    const there = await lstat(real, { bigint: true });
    if (!straight || there.ino !== s.ino || there.dev !== s.dev) throw new Refused('Ce fichier est un raccourci vers un autre endroit, ou vient de changer de place.');
    const size = Number(s.size);
    checkHead(name, size);
    if (onlineOnly(await file.stat())) throw new Refused('Ce fichier est seulement en ligne. Dans l’Explorateur, choisissez « Toujours conserver sur cet appareil », puis réessayez.');
    // The size that was checked, and no more: it may be growing.
    const b = Buffer.alloc(size);
    let at = 0;
    while (at < size) {
      const { bytesRead } = await file.read(b, at, size - at, at);
      if (!bytesRead) break;
      at += bytesRead;
    }
    const bytes = b.subarray(0, at);
    const { type } = sniff(name, bytes);
    if (type === 'text' && PRIVATE_KEY.test(decodeText(bytes))) throw new Refused('Ce fichier contient une clé privée : Polis ne l’ouvre pas.');
    return bytes;
  } finally {
    await file.close();
  }
}

// --- which folder goes with which project ------------------------------------------------

const MOST_LINKS = 300;
const MOST_LISTS = 20;
/** Paths, on this computer only: not in the .polis file, nor in the library that can be moved to a stick. */
export const linksFile = () => `${libraryDir()}-dossiers.json`;

export function linkedRoute({ file = linksFile, limits = limitsOf, pick = () => folders.pick }: { file?: () => string; limits?: () => Limits; pick?: () => typeof folders.pick } = {}) {
  /** What the last lists gave: the only files that can be asked for. A number belongs to its list: made again, a list may give it to another file. */
  const lists = new Map<string, { link: string; root: string; files: Map<number, string> }>();
  const forget = (link: string) => { for (const [k, l] of lists) if (l.link === link) lists.delete(k); };

  const read = (): Record<string, Link> => {
    try {
      const v = JSON.parse(readFileSync(file(), 'utf8')) as Record<string, Link>;
      return Object.fromEntries(Object.entries(v).filter(([, l]) => typeof l?.id === 'string' && typeof l.path === 'string' && path.isAbsolute(l.path)));
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, Link>): void => {
    mkdirSync(path.dirname(file()), { recursive: true });
    writeFileSync(`${file()}.new`, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-MOST_LINKS))), { mode: 0o600 });
    renameSync(`${file()}.new`, file());
  };
  const placeOf = (q: URLSearchParams) => {
    const [project, parcel] = [q.get('project') ?? '', q.get('parcel') ?? ''];
    if (project.length + parcel.length > 200) throw new Refused('Demande illisible.');
    return { key: project ? `projet ${project}` : `parcelle ${parcel}`, before: project && parcel ? `parcelle ${parcel}` : '' };
  };
  const linkOf = (q: URLSearchParams): Link | null => {
    const { key } = placeOf(q);
    const all = read();
    return Object.hasOwn(all, key) ? all[key] : null;
  };
  async function show(link: Link): Promise<Folder> {
    // Again at each list: a link put there since would lead elsewhere.
    await staysLocal(link.path);
    const root = await realpath(link.path);
    if (!same(root, link.path)) throw new Refused('Ce dossier mène maintenant à un autre endroit. Liez-le de nouveau.');
    mayOpen(root, true, limits());
    const { files, more } = await listFolder(root);
    const list = randomBytes(9).toString('base64url');
    lists.set(list, { link: link.id, root, files: new Map(files.map((f) => [f.n, f.rel])) });
    for (const k of lists.keys()) if (lists.size > MOST_LISTS) lists.delete(k); // the oldest first
    return { id: link.id, list, name: plainName(path.basename(root) || root), more, files: files.map(({ rel: _, ...f }) => f) };
  }
  async function join(at: string, q: URLSearchParams): Promise<Folder> {
    const link = { id: randomBytes(9).toString('base64url'), path: await realpath(at) };
    const folder = await show(link);
    const { key } = placeOf(q);
    const { [key]: old, ...rest } = read();
    if (old) forget(old.id);
    write({ ...rest, [key]: link });
    return folder;
  }
  async function body(req: IncomingMessage): Promise<string> {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      if ((size += (c as Buffer).length) > 8000) throw new Refused('Ce n’est pas un chemin de fichier ou de dossier.');
      parts.push(c as Buffer);
    }
    return Buffer.concat(parts).toString('utf8');
  }

  return async (url: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const json = (v: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(v));
    };
    const bytes = (b: Buffer, name: string) => {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Polis-Name': encodeURIComponent(name) });
      res.end(b);
    };
    try {
      const { pathname, searchParams: q } = new URL(url || '/', 'http://localhost');
      const ask = `${req.method} ${pathname}`;
      if (ask === 'GET /') {
        const link = linkOf(q);
        const can = !!pick();
        if (!link) {
          const { before } = placeOf(q);
          const other = before ? read()[before] : undefined;
          return json({ can, folder: null, ...(other ? { offer: { id: other.id, name: plainName(path.basename(other.path)) } } : {}) });
        }
        try {
          return json({ can, folder: await show(link) });
        } catch (e) {
          forget(link.id);
          const no = ['EACCES', 'EPERM'].includes((e as NodeJS.ErrnoException).code ?? '');
          if (!(e instanceof Refused) && !gone(e) && !no) throw e;
          return json({ can, folder: null, lost: { name: plainName(path.basename(link.path)), why: e instanceof Refused ? e.message : no ? 'Ce compte n’a pas le droit de le lire.' : 'Il n’est plus à sa place. Branchez son disque, ou liez-le de nouveau.' } });
        }
      }
      if (ask === 'POST /choose') {
        const window = pick();
        if (!window) throw new Refused('Cette fenêtre n’existe que dans l’application Polis. Collez plutôt le chemin du dossier.');
        const at = await window('Quel dossier lier au projet ?', 'Lier ce dossier').catch((e: Error) => { throw new Refused(e.message); });
        return json(at === null ? {} : { folder: await join(at, q) });
      }
      if (ask === 'POST /path') {
        const at = plainPath(await body(req));
        await staysLocal(at);
        const real = await realpath(at);
        if (WINDOWS && /^\\\\/.test(real)) throw new Refused('Ce chemin mène au réseau : liez son dossier par « Lier un dossier… », ou copiez le fichier sur ce PC.');
        const folder = (await lstat(real)).isDirectory();
        mayOpen(real, folder, limits());
        if (folder) return json({ folder: await join(real, q) });
        return bytes(await readOne(real), path.basename(real));
      }
      if (ask === 'POST /keep') {
        const { key, before } = placeOf(q);
        const all = read();
        if (before && all[before] && !Object.hasOwn(all, key)) {
          const { [before]: moved, ...rest } = all;
          write({ ...rest, [key]: moved });
        }
        return json({});
      }
      if (ask === 'POST /unlink') {
        const link = linkOf(q);
        if (link) forget(link.id);
        const { [placeOf(q).key]: _, ...rest } = read();
        if (link) write(rest);
        return json({});
      }
      if (ask === 'GET /file') {
        const list = lists.get(q.get('list') ?? '');
        const rel = list?.files.get(Number(q.get('n')));
        if (!list || rel === undefined) throw new Refused('Ce fichier n’est pas dans la liste du dossier. Actualisez la liste.');
        const real = path.join(list.root, rel);
        if (!within(real, list.root)) throw new Refused('Ce fichier n’est pas dans le dossier.');
        return bytes(await readOne(real), path.basename(real));
      }
      return json({ error: 'Demande inconnue.' }, 404);
    } catch (e) {
      if (res.headersSent) return void res.end();
      const code = (e as NodeJS.ErrnoException).code ?? '';
      // Never the system's own words: they hold the whole path.
      const error = e instanceof Refused ? e.message : gone(e) ? 'Introuvable : il n’y a rien à ce chemin.' : ['EACCES', 'EPERM', 'ELOOP'].includes(code) ? 'Windows ou un autre programme en refuse la lecture.' : code === 'EBUSY' ? 'Un autre programme utilise ce fichier : fermez-le, puis réessayez.' : 'Il n’a pas pu être lu.';
      json({ error }, e instanceof Refused || gone(e) ? 400 : 500);
    }
  };
}
