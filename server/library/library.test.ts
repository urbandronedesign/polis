import { createHash, randomUUID } from 'node:crypto';
import { chmodSync, closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync, writeSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AssetInfo } from '../../src/library/asset';
import { writeProject } from '../../src/library/container';
import type { ProjectFile } from '../../src/project/file';
import { blankBrief } from '../../src/brief/brief';
import { copiesDir, libraryDir, onNetwork } from './folder';
import { copies, daily, restore } from './keep';
import { inFrench, Library, LibraryError } from './library';
import { libraryRoute } from './route';

let root = '';
let lib: Library;
let day = 1;
const now = () => `2027-01-${String(day).padStart(2, '0')}T10:00:00.000Z`;
const open = (name = 'a', more = {}) => new Library(path.join(root, name), { now, reserve: 0, ...more });
beforeEach(() => { day = 1; root = mkdtempSync(path.join(tmpdir(), 'polis-library-')); lib = open(); });
afterEach(() => { lib.close(); rmSync(root, { recursive: true, force: true }); });

const hash = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const info = (name: string, more: Partial<AssetInfo> = {}): AssetInfo => ({ name, kind: 'model', source: '', licence: '', author: '', date: '', frame: null, ...more });
async function* stream(...parts: string[]) { for (const p of parts) yield Buffer.from(p); }
const halle = hash(Buffer.from('une halle'));
const text = (streetWidthM: number, use?: string, savedAt = now()) => writeProject({
  project: { format: 'polis', version: 1, savedAt, parcel: { id: '44109 HN 0012', at: [-1.55, 47.21] }, drawing: null, brief: null, streetWidthM } satisfies ProjectFile,
  models: [], assets: use ? [{ ...info('halle.3dm'), sha256: use, size: 9 }] : [],
});
const said = (f: () => unknown): string => { try { f(); return 'nothing'; } catch (e) { return inFrench(e).message; } };
const incoming = () => readdirSync(path.join(root, 'a', 'incoming'));

describe('files', () => {
  it('keeps the same file once, and fills what was blank', async () => {
    await lib.addAsset(stream('une ', 'halle'), info('halle.3dm', { author: 'Ana' }));
    const again = await lib.addAsset(stream('une halle'), info('autre.3dm', { author: 'Bob', licence: 'CC BY 4.0', frame: { crs: 'EPSG:2154', unit: 1, up: 'z' } }));
    expect(again).toEqual({ ...info('halle.3dm', { author: 'Ana', licence: 'CC BY 4.0', frame: { crs: 'EPSG:2154', unit: 1, up: 'z' } }), sha256: halle, size: 9 });
    expect(lib.assets()).toHaveLength(1);
    expect(lib.asset(halle)).toEqual(again);
    expect([existsSync(lib.pathOf(halle)), incoming()]).toEqual([true, []]);
  });
  it('leaves nothing of a file refused or cut off', async () => {
    const small = open('a', { maxAsset: 5 });
    await expect(small.addAsset(stream('une halle'), info('x'))).rejects.toThrow('trop lourd');
    small.close();
    const full = open('a', { reserve: 1e18 });
    await expect(full.addAsset(stream('une halle'), info('x'))).rejects.toThrow('presque plein');
    full.close();
    await expect(lib.addAsset((async function* () { yield Buffer.from('une'); throw new Error('coupé'); })(), info('x'))).rejects.toThrow('coupé');
    await expect(lib.addAsset(stream(), info('x'))).rejects.toThrow('vide');
    expect([lib.assets(), incoming()]).toEqual([[], []]);
  });
  it('gives no path for what is not a hash', () => { for (const bad of ['../library.sqlite', '', halle.toUpperCase()]) expect(() => lib.pathOf(bad)).toThrow('inconnu'); });
  it('sees a file lost, damaged or unknown, and a new import repairs it', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    expect(await lib.check(true)).toEqual({ database: true, missing: [], damaged: [], unknown: [] });
    writeFileSync(lib.pathOf(halle), 'une HALLE');
    expect((await lib.check()).damaged).toEqual([]);
    expect((await lib.check(true)).damaged).toEqual([halle]);
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    expect((await lib.check(true)).damaged).toEqual([]);
    rmSync(lib.pathOf(halle));
    writeFileSync(path.join(path.dirname(lib.pathOf(halle)), 'reste'), '');
    expect(await lib.check()).toMatchObject({ missing: [halle], unknown: ['reste'] });
  });
});

describe('projects', () => {
  it('keeps versions, and none when nothing changed', () => {
    const { id, n } = lib.saveProject({ text: text(10), name: 'Halle sud' });
    expect(lib.saveProject({ text: text(10, undefined, 'plus tard'), id, base: n, kind: 'kept' })).toMatchObject({ id, n: 1, conflict: false });
    expect(lib.versions(id)).toMatchObject([{ n: 1, kind: 'kept' }]);
    expect(lib.saveProject({ text: text(12), id, base: 1 })).toMatchObject({ id, n: 2, conflict: false });
    expect([lib.readProject(id), lib.readProject(id, 1)].map((t) => JSON.parse(t).streetWidthM)).toEqual([12, 10]);
    expect(lib.projects()).toMatchObject([{ name: 'Halle sud', parcel: '44109 HN 0012', head: 2, versions: 2, conflicts: 0 }]);
  });
  it('allows several projects on one parcel', () => {
    lib.saveProject({ text: text(10), name: 'Ana' });
    lib.saveProject({ text: text(10), name: 'Bob' });
    expect(lib.projects()).toHaveLength(2);
  });
  it('keeps both when two people saved from the same version', () => {
    const { id } = lib.saveProject({ text: text(1) });
    lib.saveProject({ text: text(2), id, base: 1, author: 'Ana' });
    expect(lib.saveProject({ text: text(3), id, base: 1, author: 'Bob' })).toMatchObject({ id, n: 3, conflict: true });
    expect(JSON.parse(lib.readProject(id)).streetWidthM).toBe(2);
    // Bob goes on: one version of his, the latest.
    expect(lib.saveProject({ text: text(4), id, base: 3, own: true, author: 'Bob' })).toMatchObject({ n: 4, conflict: true });
    expect(side(id)).toEqual([[4, 'Bob']]);
    lib.settle(id, 4);
    expect(lib.projects()[0]).toMatchObject({ head: 2, conflicts: 0, versions: 3 });
  });
  it('forgets old automatic versions (the last 20, and one for the hour), never those a person saved', () => {
    const { id } = lib.saveProject({ text: text(1), kind: 'kept' });
    for (let k = 2; k <= 40; k++) lib.saveProject({ text: text(k), id, base: k - 1 });
    expect(lib.versions(id).map((v) => v.n)).toEqual([...Array.from({ length: 20 }, (_, i) => 40 - i), 20, 1]);
  });
  it('refuses a damaged project and leaves the good one', () => {
    const { id } = lib.saveProject({ text: text(1) });
    expect(() => lib.saveProject({ text: text(2).replace('44109', '<b>'), id, base: 1 })).toThrow('abîmé');
    expect(() => lib.saveProject({ text: text(2, 'x'), id, base: 1 })).toThrow('illisible');
    expect(lib.versions(id)).toHaveLength(1);
  });
});

describe('trash', () => {
  it('holds nothing a project uses, and gives back what it holds', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    const { id } = lib.saveProject({ text: text(1, halle), name: 'Halle sud' });
    expect(lib.assets()[0].projects).toEqual([{ id, name: 'Halle sud' }]);
    expect(() => lib.trash('asset', halle)).toThrow('Halle sud');
    lib.trash('project', id);
    // Work done on it meanwhile is kept, in the trash with it.
    expect(lib.saveProject({ text: text(2, halle), id, base: 1 })).toMatchObject({ n: 2, trashed: true });
    lib.trash('asset', halle);
    day = 20;
    lib.trash('project', id, false);
    // In the trash for long, but the project came back: the file stays.
    expect(lib.purge(now())).toEqual({ projects: 0, assets: 0, bytes: 0 });
    expect(existsSync(lib.pathOf(halle))).toBe(true);
  });
  it('is emptied only of what is old enough', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    const { id } = lib.saveProject({ text: text(1, halle) });
    lib.trash('project', id);
    lib.trash('asset', halle);
    expect(lib.purge(now())).toMatchObject({ projects: 0, assets: 0 });
    day = 5;
    expect(lib.purge(now())).toEqual({ projects: 1, assets: 1, bytes: 9 });
    expect([lib.projects(), lib.assets(), existsSync(lib.pathOf(halle)), lib.usage()]).toEqual([[], [], false, { assets: 0, trashed: 0, projects: 0 }]);
  });
  it('keeps for 90 days, and a project saved since stays longer', async () => {
    const one = lib.saveProject({ text: text(1) });
    const two = lib.saveProject({ text: text(1), name: 'B' });
    for (const { id } of [one, two]) lib.trash('project', id);
    await daily(lib, '2027-02-05T10:00:00.000Z'); // 35 days
    expect(lib.projects()).toHaveLength(2);
    day = 28;
    lib.saveProject({ text: text(2), id: two.id, base: 1, mark: two.mark });
    await daily(lib, '2027-04-10T10:00:00.000Z'); // 99 days, and 72 since the last save
    expect(lib.projects().map((p) => p.id)).toEqual([two.id]);
  });
});

describe('backup', () => {
  it('opens as a library, and is brought up to date without copying again', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    const { id } = lib.saveProject({ text: text(7, halle) });
    const to = path.join(root, 'copie');
    expect(await lib.backup(to)).toEqual({ copied: 1, missing: [], damaged: [] });
    await lib.addAsset(stream('un pont'), info('pont.3dm'));
    expect(await lib.backup(to)).toEqual({ copied: 1, missing: [], damaged: [] });
    const copy = open('copie');
    expect(await copy.check(true)).toEqual({ database: true, missing: [], damaged: [], unknown: [] });
    expect([copy.readProject(id), copy.assets().length]).toEqual([lib.readProject(id), 2]);
    copy.close();
    await expect(lib.backup(lib.dir)).rejects.toThrow('autre dossier');
  });
  it('is not opened by an older Polis', () => {
    const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(path.join(root, 'a', 'library.sqlite'));
    db.exec('PRAGMA user_version = 9');
    db.close();
    expect(() => open()).toThrow('mettez Polis à jour');
  });
});

const side = (id: string) => lib.versions(id).filter((v) => v.side).map((v) => [v.n, v.author]);
const spoil = (file: string) => {
  const fd = openSync(file, 'r+');
  for (let p = 8; p < statSync(file).size / 4096; p += 5) writeSync(fd, Buffer.alloc(4096, 0xab), 0, 4096, p * 4096);
  closeSync(fd);
};
const heavy = (l: Library) => { for (let i = 0; i < 60; i++) l.saveProject({ text: writeProject({ project: { ...JSON.parse(text(i + 1)), brief: { ...blankBrief('44109 HN 0012'), goal: 'g'.repeat(9000 + i) } }, models: [], assets: [] }) }); };

describe('nothing one person saves is erased by another', () => {
  const two = () => {
    const { id } = lib.saveProject({ text: text(1) });
    lib.saveProject({ text: text(2), id, base: 1, author: 'Ana' });
    return id;
  };
  it('an automatic save never replaces a side version saved by hand', () => {
    const id = two();
    lib.saveProject({ text: text(3), id, base: 1, author: 'Bob', kind: 'kept' });
    lib.saveProject({ text: text(4), id, base: 3, own: true, author: 'Bob' });
    expect(side(id)).toEqual([[4, 'Bob'], [3, 'Bob']]);
  });
  it('nor someone else’s, nor one without a name', () => {
    const id = two();
    lib.saveProject({ text: text(3), id, base: 1, author: 'Bob' });
    lib.saveProject({ text: text(4), id, base: 3, author: 'Carl' });
    expect(side(id)).toEqual([[4, 'Carl'], [3, 'Bob']]);
    const blank = two();
    lib.saveProject({ text: text(3), id: blank, base: 1 });
    lib.saveProject({ text: text(4), id: blank, base: 3 });
    expect(side(blank)).toEqual([[4, ''], [3, '']]);
  });
  it('saving again what was opened is no conflict, even after someone else’s save', () => {
    const id = two();
    expect(lib.saveProject({ text: text(1), id, base: 1, author: 'Bob' })).toMatchObject({ n: 1, conflict: false });
    expect(lib.versions(id)).toHaveLength(2);
  });
  it('keeps 20 automatic versions, then one an hour for a day, then one a day for 30 days', () => {
    let t = Date.UTC(2027, 0, 1, 8);
    const l = open('t', { now: () => new Date(t).toISOString() });
    let { id, n } = l.saveProject({ text: text(1) });
    const save = (k: number) => { n = l.saveProject({ text: text(k), id, base: n }).n; };
    for (let i = 2; i <= 91; i++) { t += 120_000; save(i); }
    const at = l.versions(id).map((v) => v.savedAt.slice(11, 16));
    expect(at).toHaveLength(23);
expect(at.slice(20)).toEqual(['10:20', '09:58', '08:58']);
    for (let d = 1; d <= 40; d++) { t += 86_400_000; save(100 + d); }
    const days = l.versions(id).map((v) => v.savedAt.slice(0, 10));
    expect([days.length, new Set(days).size]).toEqual([30, 30]);
    l.close();
  });
  it('makes again, under its own number, a project that a restored list does not know', () => {
    const gone = randomUUID();
    expect(() => lib.saveProject({ text: text(1), id: gone, base: 4 })).toThrow('inconnu');
    expect(lib.saveProject({ text: text(1), id: gone, base: 4, create: true, name: 'Halle' })).toMatchObject({ id: gone, n: 1, conflict: false });
    expect(() => lib.saveProject({ text: text(1), id: '../x', create: true })).toThrow('inconnu');
    // The list is older than the page: what the page holds comes after it.
    expect(lib.saveProject({ text: text(9), id: gone, base: 4 })).toMatchObject({ n: 2, conflict: false });
  });
  it('says which files of the project it does not have, saved or not before', async () => {
    const { id, missing } = lib.saveProject({ text: text(1, halle) });
    expect(missing).toEqual([halle]);
    expect(lib.saveProject({ text: text(1, halle), id, base: 1 }).missing).toEqual([halle]);
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    expect(lib.saveProject({ text: text(1, halle), id, base: 1 }).missing).toEqual([]);
  });
  it('a number given again after a restore is not taken for the version a page started from', async () => {
    const { id, mark } = lib.saveProject({ text: text(1) });
    await daily(lib, now());
    const old = lib.saveProject({ text: text(2), id, base: 1, mark });
    lib.close();
    restore(lib.dir, copies(lib.dir)[0].name, 'x');
    lib = open();
    // Another person saves: their version takes the number of the one that is gone.
    expect(lib.saveProject({ text: text(3), id, base: 1, mark })).toMatchObject({ n: 2, conflict: false });
    expect(lib.saveProject({ text: text(4), id, base: old.n, mark: old.mark })).toMatchObject({ n: 3, conflict: true });
    expect(JSON.parse(lib.readProject(id)).streetWidthM).toBe(3);
  });
  it('opens a list made before versions had marks', () => {
    const { id } = lib.saveProject({ text: text(1) });
    lib.close();
    const db = new (process.getBuiltinModule('node:sqlite').DatabaseSync)(path.join(root, 'a', 'library.sqlite'));
    db.exec('DROP TABLE chat; ALTER TABLE version DROP COLUMN mark; PRAGMA user_version = 1');
    db.close();
    lib = open();
    // As it was, set aside beside the copies of each day: it can be put back.
    expect(copies(path.join(root, 'a'))).toMatchObject([{ day: '2027-01-01', projects: 1, aside: true }]);
    const [v] = lib.versions(id);
    expect(v.mark).toMatch(/^[0-9a-f]{16}$/);
    expect(lib.saveProject({ text: text(2), id, base: 1, mark: v.mark })).toMatchObject({ n: 2, conflict: false });
  });
  it('deletes for good one project of the trash, and takes a first name off every version', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    await lib.addAsset(stream('un pont'), info('pont.3dm'));
    const pont = hash(Buffer.from('un pont'));
    const a = lib.saveProject({ text: text(1, halle), author: 'Ana' });
    const b = lib.saveProject({ text: text(1, pont), author: 'Ana' });
    lib.saveProject({ text: text(2, pont), author: 'Ben', id: b.id, base: 1 });
    expect(() => lib.remove(a.id)).toThrow('corbeille');
    lib.trash('project', a.id);
    lib.remove(a.id);
    expect(lib.projects().map((p) => p.id)).toEqual([b.id]);
    expect(lib.assets().map((x) => [x.name, !!x.trashedAt]).sort()).toEqual([['halle.3dm', true], ['pont.3dm', false]]);
    expect(lib.forget('Ana')).toBe(1);
    expect(lib.versions(b.id).map((v) => v.author)).toEqual(['Ben', '']);
  });
});

describe('a lost or damaged list', () => {
  it('is not taken for an empty library, with files or without', async () => {
    lib.saveProject({ text: text(1) });
    lib.close();
    const list = path.join(root, 'a', 'library.sqlite');
    truncateSync(list, 0);
    expect(() => open()).toThrow('a disparu');
    rmSync(list);
    expect(() => open()).toThrow('a disparu');
    expect(existsSync(list)).toBe(false); // nothing empty is put in its place
    rmSync(path.join(root, 'a', 'polis-library.json'));
    mkdirSync(path.join(root, 'a', 'assets', 'ab'), { recursive: true });
    writeFileSync(path.join(root, 'a', 'assets', 'ab', 'x'), '');
    expect(() => open()).toThrow('a disparu');
    lib = open('neuve');
  });
  it('never replaces a good backup', async () => {
    heavy(lib);
    const to = path.join(root, 'copie');
    await lib.backup(to);
    lib.close();
    spoil(path.join(root, 'a', 'library.sqlite'));
    lib = open();
    await expect(lib.backup(to)).rejects.toThrow('illisible');
    const copy = open('copie');
    expect([copy.projects().length, (await copy.check(true)).database]).toEqual([60, true]);
    copy.close();
  });
  it('does not mix the backups of two computers', async () => {
    const other = open('b');
    const to = path.join(root, 'copie');
    lib.saveProject({ text: text(1), name: 'Ana' });
    await lib.backup(to);
    await expect(other.backup(to)).rejects.toThrow('autre bibliothèque');
    other.close();
    const copy = open('copie');
    expect(copy.projects().map((p) => p.name)).toEqual(['Ana']);
    copy.close();
  });
  it('leaves a damaged file out of the backup, says so, and repairs the backup’s own', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    const to = path.join(root, 'copie');
    await lib.backup(to);
    const there = path.join(to, 'assets', halle.slice(0, 2), halle);
    writeFileSync(there, 'une HALLE');
    expect(await lib.backup(to)).toMatchObject({ copied: 1, damaged: [] });
    expect(readFileSync(there, 'utf8')).toBe('une halle');
    writeFileSync(lib.pathOf(halle), 'une HALLE');
    expect(await lib.backup(path.join(root, 'autre'))).toMatchObject({ copied: 0, damaged: [halle] });
    expect(readFileSync(there, 'utf8')).toBe('une halle');
  });
  it('refuses to be its own backup, by another name', async () => {
    symlinkSync(path.join(root, 'a'), path.join(root, 'lien'), 'junction');
    await expect(lib.backup(path.join(root, 'lien'))).rejects.toThrow('autre dossier');
    await expect(lib.backup(path.join(root, 'a', 'dedans'))).rejects.toThrow('autre dossier');
  });
  it('is not disturbed by the files Windows adds', async () => {
    mkdirSync(path.join(root, 'a', 'assets'), { recursive: true });
    writeFileSync(path.join(root, 'a', 'assets', 'desktop.ini'), '');
    expect(await lib.check()).toMatchObject({ database: true, unknown: ['desktop.ini'] });
  });
});

describe('the copy of each day', () => {
  it('is sound while the same Polis saves', async () => {
    heavy(lib);
    const { id } = lib.saveProject({ text: text(1) });
    let [going, w] = [true, 1];
    const copy = daily(lib, now()).finally(() => { going = false; });
    while (going) { lib.saveProject({ text: text(++w), id, base: w - 1 }); await new Promise((ok) => setImmediate(ok)); }
    expect(await copy).toMatchObject({ copy: 'ok' });
    expect(copies(lib.dir)[0].projects).toBe(61);
  });
  it('calls the list damaged only when it is: a passing error is tried again, and no restore is advised', async () => {
    lib.saveProject({ text: text(1) });
    const db = (lib as unknown as { db: { prepare(q: string): unknown } }).db;
    const real = db.prepare.bind(db);
    for (const errcode of [10, 5, 13]) {
      db.prepare = (q) => { if (q.startsWith('VACUUM')) throw Object.assign(new Error('x'), { code: 'ERR_SQLITE_ERROR', errcode }); return real(q); };
      const e = await daily(lib, now()).then(() => null, (x: Error) => x);
      expect(e?.message).not.toMatch(/abîmée|illisible|estaurez/);
      expect(e).toBeInstanceOf(LibraryError);
    }
    db.prepare = real;
    expect(await daily(lib, now())).toMatchObject({ copy: 'ok' });
  });
  it('survives the folder of the library, which is never taken for a new one', async () => {
    const { id } = lib.saveProject({ text: text(1) });
    await daily(lib, now());
    lib.close();
    rmSync(lib.dir, { recursive: true });
    expect(said(open)).toContain('disparu');
    restore(lib.dir, copies(lib.dir)[0].name, 'x');
    lib = open();
    expect(lib.projects().map((p) => p.id)).toEqual([id]);
  });
  it('is made once, checked, and put back by one call; what was there is set aside', async () => {
    const { id } = lib.saveProject({ text: text(1) });
    expect(await daily(lib, now())).toMatchObject({ copy: 'ok' });
    lib.saveProject({ text: text(2), id, base: 1 });
    expect(await daily(lib, now())).toMatchObject({ copy: 'today' });
    expect(copies(lib.dir)).toMatchObject([{ day: '2027-01-01', projects: 1 }]);
    lib.close();
    restore(lib.dir, copies(lib.dir)[0].name, 'x');
    lib = open();
    expect(lib.versions(id)).toHaveLength(1);
    // The one set aside can come back the same way.
    const aside = copies(lib.dir).find((c) => c.aside)!;
    lib.close();
    restore(lib.dir, aside.name, 'y');
    lib = open();
    expect(lib.versions(id)).toHaveLength(2);
  });
  it('is not made of a damaged list, and still repairs it', async () => {
    heavy(lib);
    await daily(lib, now());
    lib.close();
    spoil(path.join(lib.dir, 'library.sqlite'));
    lib = open();
    day = 2;
    expect(await daily(lib, now())).toMatchObject({ copy: 'damaged' });
    expect(copies(lib.dir).map((c) => c.day)).toEqual(['2027-01-01']);
    lib.close();
    restore(lib.dir, copies(lib.dir)[0].name, 'x');
    lib = open();
    expect((await lib.check()).database).toBe(true);
    expect(lib.projects()).toHaveLength(60);
  });
  it('comes back even when the list is gone, and refuses a copy that is not one', () => {
    lib.close();
    expect(() => restore(lib.dir, '../library.sqlite', 'x')).toThrow('inconnue');
    mkdirSync(copiesDir(lib.dir), { recursive: true });
    writeFileSync(path.join(copiesDir(lib.dir), '2027-01-01.sqlite'), 'rien');
    expect(() => restore(lib.dir, '2027-01-01.sqlite', 'x')).toThrow('ne peut pas être lue');
    lib = open();
    expect(lib.projects()).toEqual([]);
  });
  it('keeps 14 days, and reads every file again once a month', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    for (day = 1; day <= 20; day++) await daily(lib, now());
    expect(copies(lib.dir)).toHaveLength(14);
    writeFileSync(lib.pathOf(halle), 'une HALLE');
    day = 25;
    expect((await daily(lib, now())).damaged).toEqual([]);
    expect((await daily(lib, '2027-02-05T10:00:00.000Z')).damaged).toEqual([halle]);
    expect(lib.health().damaged).toEqual([halle]);
  });
});

describe('in words a person can use', () => {
  it('a full disk, a read-only list, a list that is not one', () => {
    const { id } = lib.saveProject({ text: text(1) });
    const db = (lib as unknown as { db: { exec(q: string): void } }).db;
    db.exec('PRAGMA max_page_count = 1');
    expect(said(() => lib.saveProject({ text: writeProject({ project: { ...JSON.parse(text(2)), brief: { ...blankBrief('x'), goal: 'g'.repeat(19000) } }, models: [], assets: [] }), id, base: 1 }))).toMatch(/disque est plein/);
    lib.close();
    chmodSync(path.join(root, 'a', 'library.sqlite'), 0o444);
    expect(said(() => { const l = open(); try { l.saveProject({ text: text(2), id, base: 1 }); } finally { l.close(); } })).toMatch(/lecture seule|ne peut pas écrire/);
    chmodSync(path.join(root, 'a', 'library.sqlite'), 0o666);
    writeFileSync(path.join(root, 'b.txt'), '');
    mkdirSync(path.join(root, 'c'));
    writeFileSync(path.join(root, 'c', 'library.sqlite'), 'x'.repeat(9000));
    expect(said(() => open('c'))).toMatch(/illisible/);
    lib = open();
  });
  it('a file held by another program is never named and missing', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    lib.trash('asset', halle);
    // A folder in place of the file: it cannot be erased as a file.
    rmSync(lib.pathOf(halle));
    mkdirSync(path.join(lib.pathOf(halle), 'x'), { recursive: true });
    day = 9;
    expect(lib.purge(now())).toMatchObject({ assets: 1 });
    expect(await lib.check()).toMatchObject({ missing: [] });
  });
});

describe('where it lives', () => {
  it('follows each system, never the folder that Windows carries from PC to PC', () => {
    expect(libraryDir({ LOCALAPPDATA: 'C:/x/Local', APPDATA: 'C:/x/Roaming' }, 'win32', 'C:/x', true)).toBe(path.join('C:/x/Local', 'Polis', 'library'));
    expect(libraryDir({}, 'win32', 'C:/x', true)).toBe(path.join('C:/x', 'AppData', 'Local', 'Polis', 'library'));
    expect(libraryDir({}, 'darwin', '/Users/x', true)).toBe(path.join('/Users/x', 'Library', 'Application Support', 'Polis', 'library'));
    expect(libraryDir({}, 'linux', '/home/x', true)).toBe(path.join('/home/x', '.local', 'share', 'Polis', 'library'));
    expect(libraryDir({ POLIS_DATA_DIR: '/t' }, 'linux', '/home/x', true)).toBe(path.join('/t', 'library'));
    // A development server must not write among the projects of the installed app.
    expect(libraryDir({ LOCALAPPDATA: 'C:/x' }, 'win32', 'C:/x', false)).toBe(path.join('C:/x', 'Polis', 'library-dev'));
  });
  it.runIf(process.platform === 'win32')('does not open on a network folder', () => {
    expect(() => new Library('\\\\127.0.0.1\\nothing\\library')).toThrow('réseau');
  });
  it('knows a network folder on each system', () => {
    expect(onNetwork('\\\\serveur\\eleves\\Polis', 'win32')).toBe(true);
    expect(onNetwork('\\\\?\\UNC\\serveur\\eleves', 'win32')).toBe(true);
    expect(onNetwork('C:\\Users\\x', 'win32')).toBe(false);
    const mounts = '/dev/disk3s1 on / (apfs, local, journaled)\n//ana@serveur/eleves on /Volumes/eleves (smbfs, nodev, nosuid)\n';
    expect(onNetwork('/Volumes/eleves/Polis', 'darwin', mounts)).toBe(true);
    expect(onNetwork('/Users/x/Library', 'darwin', mounts)).toBe(false);
    const linux = '/dev/sda1 / ext4 rw 0 0\nserveur:/home /home nfs4 rw 0 0\n//s/e /mnt/mes\\040cours cifs rw 0 0\n';
    expect(onNetwork('/home/x/.local/share', 'linux', linux)).toBe(true);
    expect(onNetwork('/mnt/mes cours/Polis', 'linux', linux)).toBe(true);
    expect(onNetwork('/homelab', 'linux', linux)).toBe(false);
  });
});

describe('route', () => {
  let server: http.Server;
  let at = '';
  let closed = false;
  beforeEach(async () => {
    const route = libraryRoute(() => { if (closed) throw new Error('file is not a database'); return lib; }, () => lib.dir);
    server = http.createServer((q, s) => void route(q.url!, q, s));
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });
  afterEach(() => { closed = false; server.closeAllConnections(); server.close(); });
  const send = (method: string, url: string, body?: string) => fetch(at + url, { method, body });

  it('stores and gives back a file, only as a download', async () => {
    const said = encodeURIComponent(JSON.stringify(info('hallé (1).html')));
    expect(await (await send('PUT', `/assets?info=${said}`, 'une halle')).json()).toMatchObject({ sha256: halle, size: 9 });
    const r = await send('GET', `/assets/${halle}`);
    expect(await r.text()).toBe('une halle');
    expect(r.headers.get('content-type')).toBe('application/octet-stream');
    expect(r.headers.get('content-disposition')).toBe("attachment; filename*=UTF-8''hall%C3%A9%20%281%29.html");
    rmSync(lib.pathOf(halle));
    expect((await send('GET', `/assets/${halle}`)).status).toBe(404);
  });
  it('stores a project and its next version', async () => {
    const { id } = (await (await send('PUT', '/projects?name=Halle&kind=kept', text(3))).json()) as { id: string };
    expect(await (await send('PUT', `/projects/${id}?base=1`, text(4))).json()).toMatchObject({ id, n: 2, conflict: false });
    expect(JSON.parse(((await (await send('GET', `/projects/${id}?n=1`)).json()) as { text: string }).text).streetWidthM).toBe(3);
    expect(await (await send('GET', '/')).json()).toMatchObject({ projects: [{ id, head: 2 }], assets: [] });
    expect((await send('POST', `/trash?project=${id}`)).status).toBe(200);
    expect(lib.projects()[0].trashedAt).toBe(now());
  });
  it.each([
    ['GET', '/assets/..%2flibrary.sqlite', 404], ['GET', '/autre', 404], ['DELETE', `/assets/${halle}`, 404], ['PUT', '/assets', 400], ['PUT', '/projects', 400], ['GET', '/projects/x?n=1e99', 400], ['POST', '/trash?asset=x', 404],
  ])('refuses %s %s', async (method, url, status) => {
    const r = await send(method, url, method === 'PUT' ? 'x' : undefined);
    expect([r.status, typeof ((await r.json()) as { error: string }).error]).toEqual([status, 'string']);
  });
  it('does not give out a damaged file', async () => {
    await lib.addAsset(stream('une halle'), info('halle.3dm'));
    writeFileSync(lib.pathOf(halle), 'une HALLE');
    const r = await send('GET', `/assets/${halle}`);
    expect([r.status, ((await r.json()) as { error: string }).error]).toEqual([409, expect.stringContaining('abîmé')]);
  });
  it('makes the copy of the day by itself, and puts one back', async () => {
    const { id } = lib.saveProject({ text: text(1) });
    await send('GET', '/');
    for (let i = 0; i < 50 && !copies(lib.dir).length; i++) await new Promise((ok) => setTimeout(ok, 50));
    lib.saveProject({ text: text(2), id, base: 1 });
    const { copies: list } = (await (await send('GET', '/copies')).json()) as { copies: { name: string }[] };
    const dir = lib.dir;
    // The route closes the library and opens it again.
    const again = libraryRoute(() => (lib = new Library(dir, { now, reserve: 0 })), () => dir);
    const other = http.createServer((q, s) => void again(q.url!, q, s));
    await new Promise<void>((ok) => other.listen(0, '127.0.0.1', ok));
    lib.close();
    const r = await fetch(`http://127.0.0.1:${(other.address() as { port: number }).port}/copies?name=${list[0].name}`, { method: 'POST' });
    other.closeAllConnections();
    other.close();
    expect(r.status).toBe(200);
    expect(lib.versions(id)).toHaveLength(1);
  });
  it('still offers the copies when the library cannot open', async () => {
    await daily(lib, now());
    closed = true;
    const r = await send('GET', '/');
    expect(r.status).toBe(500);
    expect(await r.json()).toMatchObject({ error: expect.any(String), closed: true });
    expect(await (await send('GET', '/copies')).json()).toMatchObject({ copies: [{ projects: 0 }] });
  });
  it('renames a project, and makes one again under its number', async () => {
    const { id } = (await (await send('PUT', '/projects?name=Halle', text(3))).json()) as { id: string };
    await send('POST', `/projects/${id}/rename?name=Pont`);
    expect(lib.projects()[0].name).toBe('Pont');
    const gone = randomUUID();
    expect((await send('PUT', `/projects/${gone}?base=2`, text(3))).status).toBe(404);
    expect((await send('PUT', `/projects/${gone}?base=2&create=1`, text(3))).status).toBe(200);
  });
});
