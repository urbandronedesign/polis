import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AssetInfo } from '../../src/library/asset';
import { packProject, readProject, writeProject } from '../../src/library/container';
import { folders, makeBackup } from './backup';
import { createFinder } from './find';
import { copiesDir } from './folder';
import { daily } from './keep';
import { DROPPED, Library, LIST } from './library';
import { moveLibrary, openLibrary, placeOf, unsafe, usualPlace } from './place';
import { copyWhole, onlineOnly, readList } from './read';
import { libraryRoute } from './route';

let root = '';
let base = '';
const opened: Library[] = [];
let route: ReturnType<typeof libraryRoute> | undefined;
let pick: string | null = null;
const more: Library[] = [];
const at = (...p: string[]) => path.join(root, ...p);
const lib = (dir: string) => { const l = new Library(dir, { reserve: 0 }); more.push(l); return l; };
const done = (...ls: Library[]) => { for (const l of ls) { l.close(); more.splice(more.indexOf(l), 1); } };
const halle = createHash('sha256').update('une halle').digest('hex');
const info: AssetInfo = { name: 'halle.3dm', kind: 'model', source: '', licence: '', author: '', date: '', frame: null };
async function* stream() { yield Buffer.from('une halle'); }
const text = (streetWidthM: number, asset = false) => writeProject({
  project: { format: 'polis', version: 1, savedAt: '2027-01-02T10:00:00.000Z', parcel: { id: '44109 HN 0012', at: [-1.55, 47.21] }, drawing: null, brief: null, streetWidthM },
  models: [], assets: asset ? [{ ...info, sha256: halle, size: 9 }] : [],
});
const routed = () => (route = libraryRoute(() => { const l = openLibrary(base); opened.push(l); return l; }, () => placeOf(base), () => base, createFinder(() => [at('docs')])));

beforeEach(() => {
  // Not under the system's temporary folder: the library refuses it.
  mkdirSync('node_modules/.tmp', { recursive: true });
  root = mkdtempSync(path.resolve('node_modules/.tmp/place-'));
  base = at('app', 'library');
  mkdirSync(at('docs'));
  pick = at('disk');
  mkdirSync(pick);
  folders.pick = async () => pick;
});
afterEach(() => {
  for (const l of opened.splice(0)) try { l.close(); } catch { /* closed by the move */ }
  route = undefined;
  for (const l of more.splice(0)) l.close();
  delete (folders as { pick?: unknown }).pick;
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
});

/** Asks the route as the page does. */
async function ask(method: string, url: string, body?: string): Promise<{ status: number; json: Record<string, any> }> {
  const r = (route ??= routed());
  const server = http.createServer((q, s) => void r(q.url!, q, s));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  try {
    const a = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}${url}`, { method, body });
    return { status: a.status, json: (await a.json()) as Record<string, any> };
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

/** A library in use, with one project and its file. */
async function used(): Promise<string> {
  const l = lib(base);
  await l.addAsset(stream(), info);
  const { id } = l.saveProject({ text: text(3, true), name: 'Halle' });
  l.saveProject({ text: text(4, true), id, base: 1, kind: 'kept' });
  await daily(l);
  done(l);
  return id;
}

describe('the folder of the library', () => {
  it('moves everything, keeps the old folder, and every Polis follows', async () => {
    const id = await used();
    const other = libraryRoute(() => { const l = openLibrary(base); opened.push(l); return l; }, () => placeOf(base), () => base);
    const mine = route = routed();
    expect((await ask('GET', '/')).json.projects).toHaveLength(1);
    route = other;
    await ask('GET', '/');
    route = mine;
    const to = path.join(pick!, 'Bibliothèque Polis');
    expect(await ask('POST', '/place')).toMatchObject({ status: 200, json: { dir: to, before: base, missing: 0 } });
    expect(readFileSync(path.join(to, 'assets', halle.slice(0, 2), halle), 'utf8')).toBe('une halle');
    expect([existsSync(path.join(base, LIST)), readdirSync(copiesDir(to)).length > 0]).toEqual([true, true]);
    expect((await ask('PUT', `/projects/${id}?base=2`, text(5))).json).toMatchObject({ n: 3 });
    route = other;
    expect((await ask('GET', '/')).json.projects[0].head).toBe(3);
    expect((await ask('GET', '/place')).json).toEqual({ dir: to, usual: false, can: true });
    const before = lib(base);
    expect(before.projects()[0].head).toBe(2);
  });
  it('says that a disk is missing instead of opening an empty library, and finds it where it is now', async () => {
    await used();
    await ask('POST', '/place');
    for (const l of opened.splice(0)) try { l.close(); } catch { /* already */ }
    route = undefined;
    renameSync(pick!, at('elsewhere'));
    const r = await ask('GET', '/');
    expect(r.status).toBe(503);
    expect(r.json.error).toContain('Branchez');
    expect(existsSync(pick!)).toBe(false);
    pick = at('docs');
    expect((await ask('POST', '/place')).status).toBe(404);
    pick = at('elsewhere');
    expect((await ask('POST', '/place')).json.dir).toBe(path.join(at('elsewhere'), 'Bibliothèque Polis'));
    expect((await ask('GET', '/')).json.projects).toHaveLength(1);
    expect((await ask('POST', '/place?usual')).status).toBe(409);
  });
  it('goes back to the usual folder when the other is gone, and says an unreadable choice', async () => {
    await used();
    writeFileSync(`${base}-place.json`, '{');
    expect(await ask('GET', '/')).toMatchObject({ status: 503 });
    expect((await ask('GET', '/place')).json.dir).toBe(null);
    expect((await ask('POST', '/place?usual')).json.dir).toBe(base);
    expect((await ask('GET', '/')).json.projects).toHaveLength(1);
  });
  it('refuses a folder that would harm the library, or that has one, and changes nothing', async () => {
    await used();
    expect(unsafe(path.join(tmpdir(), 'x'))).toContain('temporaire');
    expect(unsafe(at('OneDrive - Ecole', 'x'))).toContain('synchronisé');
    expect(unsafe(at('nuage', 'x'), { OneDrive: at('nuage') })).toContain('synchronisé');
    if (process.platform === 'win32') expect(unsafe('\\\\serveur\\partage')).toContain('réseau');
    expect(unsafe(at('disk'))).toBe(null);
    pick = path.join(base, 'assets');
    expect((await ask('POST', '/place')).status).toBeGreaterThanOrEqual(400);
    done(lib(at('disk', 'Bibliothèque Polis')));
    pick = at('disk');
    expect((await ask('POST', '/place')).status).toBe(409);
    pick = null;
    expect(await ask('POST', '/place')).toEqual({ status: 200, json: {} });
    expect(placeOf(base)).toBe(base);
  });
});

describe('old projects', () => {
  it('takes a project of another library with its versions and files, once, and touches nothing there', async () => {
    const old = lib(at('app', 'library-dev'));
    await old.addAsset(stream(), info);
    const { id } = old.saveProject({ text: text(3, true), name: 'Halle', author: 'Ana' });
    old.saveProject({ text: text(4, true), id, base: 1, kind: 'kept' });
    const gone = old.saveProject({ text: text(9), name: 'Jeté' });
    old.trash('project', gone.id, true);
    done(old);
    const bytes = readFileSync(at('app', 'library-dev', LIST));
    const found = (await ask('POST', '/old')).json;
    expect(found).toMatchObject({ projects: [{ name: 'Halle', versions: 2, kind: 'library', beside: false }], known: 0, unread: [], cut: false });
    expect((await ask('POST', `/old/take?key=${found.projects[0].key}`)).json).toEqual({ id, name: 'Halle', missing: 0, unreadable: 0, older: false });
    const now = (await ask('GET', '/')).json;
    expect(now.projects).toMatchObject([{ id, head: 2, versions: 2 }]);
    expect((await ask('GET', `/projects/${id}/versions`)).json[1].author).toBe('Ana');
    expect(now.assets).toHaveLength(1);
    expect((await ask('POST', '/old')).json).toMatchObject({ projects: [], known: 1 });
    expect((await ask('POST', `/old/take?key=${found.projects[0].key}`)).status).toBe(409);
    expect(readFileSync(at('app', 'library-dev', LIST)).equals(bytes)).toBe(true);
  });
  it('puts another state of the same project beside, never over', async () => {
    const id = await used();
    const old = lib(at('docs', 'cle', 'library'));
    old.saveProject({ text: text(3), id, name: 'Halle', create: true });
    old.saveProject({ text: text(77), id, base: 1 });
    done(old);
    const { projects } = (await ask('POST', '/old')).json;
    expect(projects).toMatchObject([{ beside: true }]);
    const taken = (await ask('POST', `/old/take?key=${projects[0].key}`)).json;
    expect(taken.name).toBe('Halle (retrouvé)');
    expect(taken.id).not.toBe(id);
    expect(JSON.parse((await ask('GET', `/projects/${id}`)).json.text).streetWidthM).toBe(4);
    expect((await ask('POST', '/old')).json).toMatchObject({ projects: [], known: 1 });
  });
  it('finds the last copies of a library that is gone, and .polis files, and says what it cannot read', async () => {
    const old = lib(at('app', 'library-dev'));
    old.saveProject({ text: text(3), name: 'Halle' });
    await daily(old);
    done(old);
    rmSync(at('app', 'library-dev'), { recursive: true });
    mkdirSync(at('docs', 'a', 'node_modules'), { recursive: true });
    writeFileSync(at('docs', 'a', 'Pont.polis'), text(8));
    writeFileSync(at('docs', 'a', 'Pont (1).polis'), text(8));
    writeFileSync(at('docs', 'a', 'node_modules', 'Non.polis'), text(12));
    writeFileSync(at('docs', 'abime.polis'), 'rien');
    const f = (await ask('POST', '/old')).json;
    expect(f.projects.map((p: { name: string; kind: string }) => [p.name.slice(0, 4), p.kind]).sort()).toEqual([['Hall', 'copy'], ['Pont', 'file']]);
    expect(f.unread).toMatchObject([{ from: expect.stringContaining('abime.polis') }]);
    for (const p of f.projects) expect((await ask('POST', `/old/take?key=${p.key}`)).status).toBe(200);
    expect((await ask('GET', '/')).json.projects).toHaveLength(2);
    expect((await ask('POST', '/old')).json.projects).toEqual([]);
  });
});

const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
const sql = (dir: string, text: string) => { const db = new DatabaseSync(path.join(dir, LIST)); try { db.exec(text); } finally { db.close(); } };
/** Every file under a folder, with its size and time. */
const tree = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' }).sort().map((f) => { const s = statSync(path.join(dir, f)); return `${f} ${s.isFile() ? `${s.size} ${s.mtimeMs}` : ''}`; });
const target = () => path.join(pick!, 'Bibliothèque Polis');
const search = (l: Library, limits = {}) => createFinder(() => [at('docs')], limits).find(l, base, false);

describe('a move is never a loss', () => {
  it('lets no other Polis write in the folder left behind, whatever it writes', async () => {
    const id = await used();
    const mine = lib(base);
    const other = openLibrary(base);
    more.push(other);
    await moveLibrary(mine, base, target());
    const writes: (() => unknown)[] = [
      () => other.saveProject({ text: text(99), id, base: 2 }), () => other.rename(id, 'x'), () => other.trash('project', id), () => other.settle(id, 1), () => other.forget('Ana'), () => other.describe(halle, info),
      () => other.remove(id), () => other.purge('2000-01-01'), () => other.noteHealth('', []),
    ];
    for (const w of writes) expect(w).toThrow('déplacée');
    await expect(other.addAsset(stream(), info)).rejects.toThrow('déplacée');
    await expect(other.backup(at('usb'))).rejects.toThrow('déplacée');
    await expect(moveLibrary(other, base, at('ailleurs'))).rejects.toThrow('déplacée');
    expect(lib(base).projects()[0]).toMatchObject({ head: 2, name: 'Halle' });
  });
  it('gives the usual folder a new number when it comes back: an older list never replaces a newer backup', async () => {
    await used();
    const usb = at('usb');
    const old = lib(base);
    await makeBackup(old, usb);
    await moveLibrary(old, base, target());
    done(old);
    const now = openLibrary(base);
    more.push(now);
    now.saveProject({ text: text(50), name: 'Fait depuis' });
    await makeBackup(now, usb);
    done(now);
    renameSync(pick!, at('docs', 'retrouvé'));
    usualPlace(base);
    const back = openLibrary(base);
    more.push(back);
    await expect(makeBackup(back, usb)).rejects.toThrow('autre bibliothèque');
    expect(lib(usb).projects()).toHaveLength(2);
    // What was done there can still be taken.
    const f = await search(back);
    expect(f.projects).toMatchObject([{ name: 'Fait depuis', beside: false }]);
  });
  it('starts again after a move that was cut off, and replaces nothing else', async () => {
    await used();
    const l = lib(base);
    // As a stopped move leaves it: the mark, a list, no choice.
    await l.backup(target());
    pick = at('disk');
    expect((await ask('POST', '/place')).status).toBe(409);
    writeFileSync(path.join(target(), 'polis-deplacement-autre'), '');
    expect((await ask('POST', '/place')).status).toBe(409);
    writeFileSync(path.join(target(), `polis-deplacement-${l.id()}`), '');
    expect((await ask('POST', '/place')).json).toMatchObject({ dir: target(), missing: 0, damaged: 0 });
    expect(readdirSync(target()).filter((f) => f.startsWith('polis-deplacement'))).toEqual([]);
    // The copies of a library that is gone are a library too.
    pick = at('autre');
    mkdirSync(path.join(pick, 'Bibliothèque Polis-copies'), { recursive: true });
    writeFileSync(path.join(pick, 'Bibliothèque Polis-copies', '2026-12-01.sqlite'), 'x');
    expect((await ask('POST', '/place')).status).toBe(409);
  });
  it('takes away the mark of a finished move before the library is used', async () => {
    await used();
    const l = lib(base);
    await moveLibrary(l, base, target());
    const mark = path.join(target(), `polis-deplacement-${l.id()}`);
    writeFileSync(mark, '');
    more.push(openLibrary(base));
    expect(existsSync(mark)).toBe(false);
  });
  it('moves a library that has a damaged file, and says so', async () => {
    await used();
    writeFileSync(path.join(base, 'assets', halle.slice(0, 2), halle), 'une hAlle');
    expect(await ask('POST', '/place')).toMatchObject({ status: 200, json: { missing: 0, damaged: 1 } });
    expect((await ask('GET', '/')).json.projects).toHaveLength(1);
  });
  it('does not go back to a usual folder that would open empty', async () => {
    await used();
    await ask('POST', '/place');
    for (const l of opened.splice(0)) try { l.close(); } catch { /* already */ }
    route = undefined;
    for (const d of [base, `${base}-copies`]) rmSync(d, { recursive: true });
    renameSync(pick!, at('debranche'));
    const r = await ask('POST', '/place?usual');
    expect([r.status, r.json.error]).toEqual([409, expect.stringContaining('vide')]);
    expect([placeOf(base), existsSync(base)]).toEqual([target(), false]);
  });
});

describe('what is found may be anyone’s', () => {
  it('does not hang on a list made to never end, and reads the others', async () => {
    const bad = lib(at('docs', 'a'));
    bad.saveProject({ text: text(1), name: 'x' });
    done(bad);
    sql(at('docs', 'a'), 'PRAGMA journal_mode = DELETE; ALTER TABLE project RENAME TO p0; CREATE VIEW project AS WITH RECURSIVE r(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM r) SELECT p0.* FROM p0, r WHERE r.x < 0');
    const trap = lib(at('docs', 'b'));
    done(trap);
    sql(at('docs', 'b'), 'CREATE TRIGGER t AFTER INSERT ON project BEGIN DELETE FROM project; END');
    const good = lib(at('docs', 'c'));
    good.saveProject({ text: text(2), name: 'Bon' });
    done(good);
    const start = Date.now();
    const f = await search(lib(base));
    expect(Date.now() - start).toBeLessThan(10_000);
    expect(f.projects.map((p) => p.name)).toEqual(['Bon']);
    expect(f.unread.map((u) => u.why)).toEqual(['Ce n’est pas une bibliothèque de Polis.', 'Ce n’est pas une bibliothèque de Polis.']);
    // Shown as the library itself: same refusal, without reading the view.
    writeFileSync(`${base}-place.json`, '{');
    pick = at('docs', 'a');
    expect((await ask('POST', '/place')).status).toBe(404);
  });
  it('stops in time, and says that it did not see everything', async () => {
    const l = lib(at('docs', 'a'));
    l.saveProject({ text: text(1), name: 'x' });
    done(l);
    expect((await search(lib(base), { list: 0 })).unread).toMatchObject([{ why: expect.stringContaining('trop de temps') }]);
    expect(await search(lib(base), { all: 0 })).toMatchObject({ projects: [], cut: true });
    rmSync(at('docs', 'a'), { recursive: true });
    mkdirSync(at('docs', ...'1234567'.split('')), { recursive: true });
    expect((await search(lib(base))).cut).toBe(false);
    mkdirSync(at('docs', ...'12345678'.split('')));
    expect((await search(lib(base))).cut).toBe(true);
  });
  it('writes nothing where it searches', async () => {
    mkdirSync(at('docs', 'Autre', 'copies'), { recursive: true });
    writeFileSync(at('docs', 'Autre', 'copies', 'a.txt'), 'a');
    sql(at('docs', 'Autre'), 'CREATE TABLE x (a)');
    const open = lib(at('docs', 'cle', 'library'));
    open.saveProject({ text: text(3), name: 'Halle' });
    await daily(open);
    const before = tree(at('docs'));
    const l = lib(base);
    const finder = createFinder(() => [at('docs')]);
    const f = await finder.find(l, base, false);
    expect(f.projects).toHaveLength(1);
    await finder.take(l, f.projects[0].key);
    expect(tree(at('docs'))).toEqual(before);
  });
  it('shows a version kept beside the latest, or only in a copy, when this library lacks it', async () => {
    const l = lib(base);
    const { id } = l.saveProject({ text: text(1), name: 'P' });
    const old = lib(at('docs', 'old'));
    old.saveProject({ text: text(3), id, name: 'P', create: true });
    old.saveProject({ text: text(1), id, base: 1 });
    old.saveProject({ text: text(77), id, base: 1, kind: 'kept' });
    await daily(old);
    old.forget('x');
    done(old);
    sql(at('docs', 'old'), 'DELETE FROM version WHERE n = 3');
    const finder = createFinder(() => [at('docs')]);
    const f = await finder.find(l, base, false);
    expect(f.projects.map((p) => [p.kind, p.versions, p.beside]).sort()).toEqual([['copy', 3, true], ['library', 2, true]]);
    const taken = await finder.take(l, f.projects.find((p) => p.kind === 'copy')!.key);
    expect(l.versions(taken.id).map((v) => JSON.parse(l.readProject(taken.id, v.n)).streetWidthM)).toEqual([77, 1, 3]);
    expect(await finder.find(l, base, false)).toMatchObject({ projects: [], known: 1 });
  });
  it('does not offer again the automatic versions that this library dropped with time', async () => {
    let now = Date.parse('2026-12-01T08:00:00Z');
    const l = new Library(base, { reserve: 0, now: () => new Date(now).toISOString() });
    more.push(l);
    const { id } = l.saveProject({ text: text(1), name: 'P' });
    for (let n = 1; n < 6; n++) l.saveProject({ text: text(n + 1), id, base: n });
    await l.backup(at('docs', 'cle'));
    for (let n = 6; n < 40; n++) { now += 60_000; l.saveProject({ text: text(n + 1), id, base: n }); }
    expect(readFileSync(path.join(base, DROPPED), 'utf8').split('\n').length).toBeGreaterThan(5);
    expect(l.versions(id).some((v) => v.n === 3)).toBe(false);
    expect(await search(l)).toMatchObject({ projects: [], known: 1 });
    // Without that proof, they are shown.
    rmSync(path.join(base, DROPPED));
    expect((await search(l)).projects).toHaveLength(1);
  });
  it('takes from a .polis the model that the library lacks, without a second project', async () => {
    const l = lib(base);
    const { id } = l.saveProject({ text: text(3, true), name: 'Halle' });
    const p = readProject(text(3, true));
    writeFileSync(at('docs', 'Halle.polis'), Buffer.from(await (await packProject(p, new Map([[halle, new Blob(['une halle'])]]))).arrayBuffer()));
    const finder = createFinder(() => [at('docs')]);
    const f = await finder.find(l, base, false);
    expect(f).toMatchObject({ known: 0, projects: [{ kind: 'file', files: 1, beside: false }] });
    expect(await finder.take(l, f.projects[0].key)).toEqual({ id, name: 'Halle', missing: 0, unreadable: 0, older: false });
    expect([l.projects().length, existsSync(l.pathOf(halle))]).toEqual([1, true]);
    expect(await finder.find(l, base, false)).toMatchObject({ projects: [], known: 1 });
  });
  it('gives small numbers to the versions of a list that has huge ones', async () => {
    const bad = lib(at('docs', 'a'));
    const { id } = bad.saveProject({ text: text(1), name: 'x' });
    bad.saveProject({ text: text(2), id, base: 1 });
    done(bad);
    sql(at('docs', 'a'), "PRAGMA foreign_keys = OFF; UPDATE version SET n = 9007199254740991 WHERE n = 2; UPDATE project SET head = 9007199254740991, lon = 9e999; UPDATE version SET saved_at = 'hier'");
    const l = lib(base);
    const finder = createFinder(() => [at('docs')]);
    const f = await finder.find(l, base, false);
    await finder.take(l, f.projects[0].key);
    expect(l.saveProject({ text: text(5), id, base: 2 })).toMatchObject({ n: 3, conflict: false });
    expect(l.projects()).toMatchObject([{ head: 3, versions: 3, at: [-1.55, 47.21] }]);
    expect(l.versions(id).every((v) => !Number.isNaN(Date.parse(v.savedAt)))).toBe(true);
  });
  it('takes what can be read of a project, and counts the rest', async () => {
    const bad = lib(at('docs', 'a'));
    const { id } = bad.saveProject({ text: text(1), name: 'x' });
    bad.saveProject({ text: text(2), id, base: 1 });
    done(bad);
    sql(at('docs', 'a'), "UPDATE version SET content = '{' WHERE n = 2");
    const l = lib(base);
    const finder = createFinder(() => [at('docs')]);
    const f = await finder.find(l, base, false);
    expect(f.projects).toMatchObject([{ versions: 1, unreadable: 1 }]);
    expect(await finder.take(l, f.projects[0].key)).toMatchObject({ id, unreadable: 1, older: true });
    expect(JSON.parse(l.readProject(id)).streetWidthM).toBe(1);
  });
  it('copies a list and its last saves of one same moment', async () => {
    const l = lib(at('docs', 'a'));
    const { id } = l.saveProject({ text: text(1), name: 'x' });
    let n = 1;
    mkdirSync(at('lu'));
    // Another Polis writes the last saves into the list just after it was copied, then starts a new -wal.
    await copyWhole(at('docs', 'a', LIST), at('lu', LIST), AbortSignal.timeout(20_000), () => {
      if (n > 3) return;
      for (let i = 0; i < 30; i++) l.saveProject({ text: text(++n), id, base: n - 1, kind: 'kept' });
      const db = new DatabaseSync(at('docs', 'a', LIST));
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      db.close();
      l.saveProject({ text: text(++n), id, base: n - 1, kind: 'kept' });
    });
    const copy = lib(at('lu'));
    expect([(await copy.check()).database, copy.projects()[0].head]).toEqual([true, n]);
    await expect(readList(at('docs', 'a', LIST), Date.now() - 1, {})).rejects.toThrow('temps');
  });
  it('knows a file that is only online', () => {
    const s = (size: number, blocks: number) => ({ size, blocks }) as ReturnType<typeof statSync> & object;
    expect([onlineOnly(s(9000, 0) as never), onlineOnly(s(9000, 24) as never), onlineOnly(s(300, 0) as never)]).toEqual([process.platform === 'win32', false, false]);
  });
});
