/** The history with the real library behind it, and a page reduced to what it needs. */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { copies, restore } from '../../server/library/keep';
import { Library, LibraryError } from '../../server/library/library';
import { readTalk, type SavedTurn } from '../chat/history';
import { Refused } from '../library/client';
import { createHistory } from './chatHistory';

class Fake {
  kids: unknown[] = []; className = ''; textContent = ''; checked = false; value = ''; on: Record<string, (e: unknown) => void> = {}; attrs: Record<string, string> = {};
  append(...x: unknown[]) { this.kids.push(...x); }
  prepend(...x: unknown[]) { this.kids.unshift(...x); }
  replaceChildren(...x: unknown[]) { this.kids = x; }
  replaceWith() {} focus() {} select() {} closest() { return null; } querySelector() { return null; }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  addEventListener(k: string, f: (e: unknown) => void) { this.on[k] = f; }
}
const store = new Map<string, string>();
const text = (t: string) => Object.assign(new Fake(), { textContent: t });
beforeAll(() => {
  vi.stubGlobal('Node', Fake);
  vi.stubGlobal('document', { createElement: () => new Fake(), createTextNode: text });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterAll(() => { vi.unstubAllGlobals(); });

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const turn = (question: string): SavedTurn => ({ at: '2027-01-01T10:00:00.000Z', parcel: 'P1', question, method: '', files: [], by: 'M', steps: [], notes: [], sources: [], rule: null, checked: { lines: [[{ text: 'x' }]], cited: [], conditions: [], files: [] } });
const more = { readers: ['x'], joined: false, own: false, paid: 0 };

let root = '';
let lib: Library;
let place: { project: string | null; parcel: string };
let said: string[];
let shown: unknown[];
let h: ReturnType<typeof createHistory>;
beforeEach(() => {
  store.clear();
  root = mkdtempSync(path.join(tmpdir(), 'polis-histoire-'));
  lib = new Library(path.join(root, 'a'), { reserve: 0 });
  [place, said, shown] = [{ project: A, parcel: 'P1' }, [], []];
  const ask = async <T>(f: () => T): Promise<T> => { try { return f(); } catch (e) { throw e instanceof LibraryError ? new Refused(e.message, e.status) : e; } };
  h = createHistory({ place: () => ({ ...place }), menu: (...c) => { shown = c; }, open: () => h.begin(), left: () => h.begin(), say: (t) => said.push(t) }, {
    chats: (o) => ask(() => lib.chats.list({ ...o, all: !!o.all })), chat: (id) => ask(() => lib.chats.read(id)), saveChat: (id, t, r) => ask(() => lib.chats.save(id, t, r)),
    renameChat: async (id, n) => { await ask(() => lib.chats.rename(id, n)); }, removeChats: (ids) => ask(() => lib.chats.remove(ids)),
  });
});
afterEach(() => { lib.close(); rmSync(root, { recursive: true, force: true }); });
const all = () => lib.chats.list({ all: true });
const questions = (id: string) => readTalk(lib.chats.read(id).text)!.turns.map((t) => t.question);
const found = (cls: string, x: unknown = shown): Fake[] => (x instanceof Fake ? [...(x.className === cls ? [x] : []), ...x.kids.flatMap((k) => found(cls, k))] : Array.isArray(x) ? x.flatMap((k) => found(cls, k)) : []);

it('files a question where it was asked, even when another project is open once it is answered', async () => {
  const [k, home] = [h.now(), { ...place }];
  place = { project: B, parcel: 'P2' };
  h.begin();
  await h.add(k, home, turn('de A'), more);
  expect(readTalk(lib.chats.read(k.id).text)).toMatchObject({ project: A, parcel: 'P1' });
  expect(h.now().talk.turns).toEqual([]);
});
it('gives the project its conversation when the project comes after', async () => {
  const k = h.now();
  await h.add(k, { project: null, parcel: 'P1' }, turn('1'), more);
  await h.add(k, place, turn('2'), more);
  expect(readTalk(lib.chats.read(k.id).text)!.project).toBe(A);
});
it('says so when the conversation was erased elsewhere, and does not bring it back', async () => {
  const k = h.now();
  await h.add(k, place, turn('1'), more);
  lib.chats.remove([k.id]);
  await h.add(k, place, turn('2'), more);
  await h.add(k, place, turn('3'), more);
  expect(all()).toEqual([]);
  expect(said).toHaveLength(1);
  expect(said[0]).toContain('effacée ailleurs');
});
it('never keeps what was asked while the box was unticked; what it cost counts', async () => {
  const k = h.now();
  store.set('polis.chatKeep', '0');
  await h.add(k, place, turn('privée'), { ...more, paid: 50, own: true });
  expect(all()).toEqual([]);
  store.set('polis.chatKeep', '1');
  await h.add(k, place, turn('gardée'), { ...more, paid: 7 });
  await h.add(k, place, null, { ...more, paid: 3 });
  expect(questions(k.id)).toEqual(['gardée']);
  expect(readTalk(lib.chats.read(k.id).text)).toMatchObject({ paid: 60, own: true });
});
it('looks at every project only when no parcel is open, and decides it each time', async () => {
  await h.add(h.now(), place, turn('a'), more);
  h.begin();
  await h.add(h.now(), { project: B, parcel: 'P2' }, turn('b'), more);
  place = { project: null, parcel: '' };
  await h.show();
  expect(found('ch-row')).toHaveLength(2);
  place = { project: B, parcel: 'P2' };
  await h.show();
  expect(found('ch-row')).toHaveLength(1);
});
it('leaves alone the conversation already on screen', async () => {
  const k = h.now();
  await h.add(k, place, turn('1'), more);
  await h.show();
  found('chat-pick')[0].on.click({});
  await new Promise((ok) => setTimeout(ok, 10));
  expect(h.now()).toBe(k);
});
it('goes on as a conversation of its own when another window went on with it', async () => {
  const k = h.now();
  await h.add(k, place, turn('1'), more);
  const id = k.id;
  lib.chats.save(id, JSON.stringify({ ...k.talk, turns: [turn('1'), turn('ailleurs')] }), 1);
  await h.add(k, place, turn('ici'), more);
  expect(questions(id)).toEqual(['1', 'ailleurs']);
  expect(questions(k.id)).toEqual(['1', 'ici']);
});

describe('the copy made before a list changes', () => {
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const dir = () => path.join(root, 'a');
  const older = (more = '') => { lib.close(); const db = new DatabaseSync(path.join(dir(), 'library.sqlite')); db.exec(`DROP TABLE chat; PRAGMA user_version = 2; ${more}`); db.close(); };
  const reopen = () => new Library(dir(), { reserve: 0 });
  it('leaves nothing behind when the change fails', () => {
    older('CREATE TABLE chat (id TEXT)'); // in the way
    for (let i = 0; i < 3; i++) expect(reopen).toThrow();
    expect(readdirSync(`${dir()}-copies`)).toEqual([]);
    const db = new DatabaseSync(path.join(dir(), 'library.sqlite'));
    db.exec('DROP TABLE chat');
    db.close();
    lib = reopen();
    expect(copies(dir())).toMatchObject([{ projects: 0, aside: true }]);
  });
  it('and restoring never drops the list it has just set aside, however old', () => {
    lib.close();
    const at = `${dir()}-copies`;
    mkdirSync(at, { recursive: true });
    const list = path.join(dir(), 'library.sqlite');
    const db = new DatabaseSync(list);
    db.prepare('VACUUM INTO ?').run(path.join(at, '2027-01-01.sqlite'));
    db.close();
    for (let i = 0; i < 7; i++) writeFileSync(path.join(at, `avant-2027-01-0${i + 1}-x.sqlite`), '');
    utimesSync(list, 1_600_000_000, 1_600_000_000);
    restore(dir(), '2027-01-01.sqlite', 'marque');
    const left = readdirSync(at).filter((f) => f.endsWith('-marque.sqlite'));
    expect(left).toHaveLength(1);
    expect(existsSync(path.join(at, left[0]))).toBe(true);
    lib = reopen();
  });
});
