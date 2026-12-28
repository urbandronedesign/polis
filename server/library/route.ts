/**
 * The library, for the page of this computer: /api/library/… behind the session (server/session.ts).
 *
 *   GET  /                            { id, projects, names, assets, usage, damaged }
 *   GET  /projects/<id>[?n=]          { text }                GET /projects/<id>/versions
 *   PUT  /projects[/<id>]?name&author&kind&base&mark&own&create        body: the .polis text
 *   POST /projects/<id>/settle?n=     POST /projects/<id>/rename?name=
 *   POST /projects/<id>/remove        one of the trash, for good            POST /forget?name=  a first name, everywhere
 *   GET  /assets/<sha256>             the file
 *   PUT  /assets?info=<json>          body: the file          PUT /assets/<sha256>?info=<json>  corrects what is said of it
 *   POST /trash, /restore ?project= or ?asset=
 *   GET  /copies                      the lists of each day; answers even when the library cannot open
 *   POST /copies?name=                puts one back
 *   GET  /backup                      { can, last }          POST /backup[?again=1]  the whole library, in a folder asked for by the window
 *   POST /takeback                    a backup in place of the library, asked for in the same way
 *   GET  /place                       { dir, usual, can }    POST /place  moves the library to a folder asked for; when it cannot open, shows where it is
 *   POST /place?usual                 back to the usual folder, when the chosen one is gone
 *   POST /old[?ask]                   old libraries and .polis files, in the usual places or a folder asked for (find.ts)
 *   POST /old/take?key=               one of them, into this library
 *
 * Not given to the lab (server/lab.ts): this library is the one of the person who shares.
 */

import { createReadStream } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { readInfo, type AssetInfo } from '../../src/library/asset';
import { MAX_BODY } from '../../src/library/container';
import { BadFile } from '../../src/project/file';
import { backupPlace, backupState, folders, backupToTake, makeBackup, takeBackup } from './backup';
import { createFinder } from './find';
import { copies, daily, restore } from './keep';
import { moveLibrary, newPlace, showPlace, usualPlace } from './place';
import { inFrench, LibraryError, MOVED, type Library } from './library';

const HOUR_MS = 3_600_000;

/** `open` is called at the first request only: a Polis that never uses the library leaves no file. */
export function libraryRoute(open: () => Library, dir: () => string, base: () => string = dir, finder = createFinder()) {
  let lib: Library | undefined;
  let upkeep: Promise<unknown> = Promise.resolve();
  let timer: NodeJS.Timeout | undefined;
  /** What the copy of the day met, for the page to say. */
  let trouble = '';
  const care = () => {
    const l = lib;
    if (!l) return;
    // The copy of a first day waits for a first project.
    // Left behind by another Polis: the next request opens the new one.
    try { if (l.dir !== dir()) return; } catch { return; }
    try { if (!l.usage().projects && !l.chats.list({ all: true }).length) return; } catch { /* damaged: said below */ }
    upkeep = upkeep.then(() => daily(l)).then(({ copy }) => { trouble = copy === 'damaged' ? 'La liste de la bibliothèque est abîmée. Restaurez la copie d’un jour précédent.' : ''; }, (e) => { trouble = `La copie du jour n’a pas pu être faite. ${inFrench(e).message}`; });
  };
  /** The library is being moved: what is saved now would stay in the old folder. */
  let moving = false;
  const shut = () => { lib?.close(); lib = undefined; };
  const ready = (): Library => {
    // Another Polis of this computer has moved it.
    if (lib && lib.dir !== dir()) shut();
    if (!lib) {
      lib = open();
      care();
      timer ??= setInterval(care, HOUR_MS).unref();
    }
    return lib;
  };
  const alone = <T>(work: () => Promise<T>): Promise<T> => {
    const job = upkeep.then(work);
    upkeep = job.catch(() => {});
    return job;
  };
  const body = async (req: IncomingMessage): Promise<string> => {
    const parts: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      if ((size += (c as Buffer).length) > MAX_BODY) throw new LibraryError('Projet trop gros.', 413);
      parts.push(c as Buffer);
    }
    return Buffer.concat(parts).toString();
  };
  return async (url: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const json = (body: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      const { pathname, searchParams: q } = new URL(url || '/', 'http://localhost');
      const [, what = '', key = '', more = ''] = pathname.split('/');
      const number = (name: string) => (q.has(name) ? Number(q.get(name)) : undefined);
      const ask = `${req.method} ${what}${key && '/…'}${more && `/${more}`}`;
      if (moving) throw new LibraryError('La bibliothèque est en cours de déplacement. Réessayez dans un instant.', 503);
      if (ask === 'GET place') {
        let at: string | null = null;
        try { at = dir(); } catch { /* the choice is unreadable: another can be made */ }
        return json({ dir: at, usual: at === base(), can: !!folders.pick });
      }
      if (ask === 'POST place') {
        let now: Library | null = null;
        try { now = ready(); } catch { /* not there: the person shows where it is */ }
        if (q.has('usual')) {
          if (now) throw new LibraryError('La bibliothèque est ouverte : choisissez plutôt un dossier. Rien n’a été changé.', 409);
          usualPlace(base());
          ready();
          return json({ dir: dir() });
        }
        if (!now) {
          const shown = await showPlace(base());
          if (shown === null) return json({});
          ready();
          return json({ dir: shown });
        }
        const to = await newPlace(now.dir, now.id());
        if (to === null) return json({});
        const moved = await alone(async () => {
          moving = true;
          try {
            const m = await moveLibrary(ready(), base(), to);
            shut();
            return m;
          } finally {
            moving = false;
          }
        });
        ready();
        return json(moved);
      }
      if (ask === 'GET copies') return json({ copies: copies(dir()) });
      if (ask === 'POST copies') {
        await upkeep;
        lib?.close();
        lib = undefined;
        restore(dir(), q.get('name') ?? '');
        ready();
        return json({});
      }
      if (ask === 'GET backup') return json(backupState(dir()));
      if (ask === 'POST backup') {
        const to = await backupPlace(dir(), q.has('again'));
        // One at a time, and never while the trash is emptied.
        return json(to === null ? {} : await alone(() => makeBackup(ready(), to)));
      }
      if (ask === 'POST takeback') {
        const from = await backupToTake(dir());
        if (from === null) return json({});
        const taken = await alone(() => {
          const at = dir();
          return takeBackup(at, from, () => { if (dir() !== at) throw new LibraryError(MOVED, 503); shut(); });
        });
        ready();
        return json({ ...taken, taken: true });
      }
      const shelf = ready();
      if (ask === 'POST old') {
        const at = q.has('ask') ? await finder.where() : false;
        // Not while the library is being moved: it would be closed under the search.
        return json(at === null ? {} : await alone(() => finder.find(ready(), base(), at)));
      }
      if (ask === 'POST old/…' && key === 'take') {
        const taken = await alone(() => finder.take(ready(), q.get('key') ?? ''));
        care();
        return json(taken);
      }
      switch (ask) {
        case 'GET ': return json({ id: shelf.id(), projects: shelf.projects(), names: shelf.names(), assets: shelf.assets(), usage: shelf.usage(), damaged: shelf.health().damaged, trouble });
        case 'GET projects/…': return json({ text: shelf.readProject(key, whole(number('n'))) });
        case 'GET projects/…/versions': return json(shelf.versions(key));
        case 'PUT projects': case 'PUT projects/…': {
          const saved = shelf.saveProject({ text: await body(req), id: key || undefined, name: q.get('name') ?? undefined, author: q.get('author') ?? undefined, kind: q.get('kind') === 'kept' ? 'kept' : 'auto', base: whole(number('base')), mark: q.get('mark') ?? undefined, own: q.get('own') === '1', create: q.get('create') === '1' });
          // The first of all: the copy of the day waited for it.
          if (saved.n === 1) care();
          return json(saved);
        }
        case 'POST projects/…/settle': return json(shelf.settle(key, whole(number('n')) ?? 0) ?? {});
        case 'POST projects/…/rename': return json(shelf.rename(key, q.get('name') ?? '') ?? {});
        case 'POST projects/…/remove': return json(shelf.remove(key) ?? {});
        // The conversations are not read when a list is taken from elsewhere (find.ts): they stay with the computer where they were held.
        case 'GET chats': return json(shelf.chats.list({ project: q.get('project') ?? undefined, parcel: q.get('parcel') ?? undefined, all: q.has('all'), q: q.get('q') ?? undefined }));
        case 'GET chats/…': return json(shelf.chats.read(key));
        case 'PUT chats/…': {
          const saved = shelf.chats.save(key, await body(req), whole(number('rev')) ?? 0);
          if (saved.rev === 1) care();
          return json(saved);
        }
        case 'POST chats/…/rename': return json(shelf.chats.rename(key, q.get('name') ?? '') ?? {});
        case 'POST chats': {
          let ids: unknown;
          try { ids = JSON.parse(await body(req)); } catch { /* refused below */ }
          if (!Array.isArray(ids) || !ids.every((x) => typeof x === 'string')) throw new LibraryError('Demande illisible.');
          return json({ removed: shelf.chats.remove(ids) });
        }
        case 'POST forget': return json({ versions: shelf.forget(q.get('name') ?? '') });
        case 'PUT assets': return json(await shelf.addAsset(req, info(q)));
        case 'PUT assets/…': return json(shelf.describe(key, info(q)) ?? {});
        case 'GET assets/…': {
          const a = shelf.asset(key);
          if (!a) throw new LibraryError('Fichier inconnu.', 404);
          const file = createReadStream(await shelf.verified(key));
          await new Promise((ok, no) => file.once('open', ok).once('error', no));
          // Never shown as a page: a file may come from anyone, and would run with the rights of Polis.
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`, 'Content-Length': a.size,
            'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=31536000, immutable',
          });
          return await pipeline(file, res);
        }
        case 'POST trash': case 'POST restore': {
          const kind = q.has('project') ? 'project' : 'asset';
          return json(shelf.trash(kind, q.get(kind) ?? '', what === 'trash') ?? {});
        }
      }
      throw new LibraryError('Demande inconnue.', 404);
    } catch (e) {
      if (res.headersSent) return void res.destroy();
      // What is left of a refused file is not read.
      if (!req.complete) res.setHeader('Connection', 'close');
      const said = lib && (e as NodeJS.ErrnoException).code === 'ENOENT' ? new LibraryError('Ce fichier manque dans la bibliothèque.', 404) : inFrench(e);
      const mine = said instanceof LibraryError || said instanceof BadFile;
      json({ error: mine ? said.message : `La bibliothèque ne répond pas : ${said.message}`, ...(lib ? {} : { closed: true }) }, said instanceof LibraryError ? said.status : mine ? 400 : 500);
    }
  };
}

function whole(n: number | undefined): number | undefined {
  if (n !== undefined && !Number.isSafeInteger(n)) throw new LibraryError('Numéro de version non valable.');
  return n;
}
function info(q: URLSearchParams): AssetInfo {
  let v: unknown;
  try { v = JSON.parse(q.get('info') ?? ''); } catch { /* refused below */ }
  const i = readInfo(v);
  if (!i) throw new LibraryError('Il manque le nom ou le type du fichier.');
  return i;
}
