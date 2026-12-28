import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { newId, newTalk, type Talk } from '../../src/chat/history';
import { writeProject } from '../../src/library/container';
import { copies, daily, restore } from './keep';
import { Library } from './library';
import { readList } from './read';
import { libraryRoute } from './route';

let root = '';
let lib: Library;
let hour = 10;
const dir = () => path.join(root, 'a');
const open = () => new Library(dir(), { now: () => `2027-01-01T${hour}:00:00.000Z`, reserve: 0 });
beforeEach(() => { hour = 10; root = mkdtempSync(path.join(tmpdir(), 'polis-chats-')); lib = open(); });
afterEach(() => { lib.close(); rmSync(root, { recursive: true, force: true }); });

const PARCEL = '75111 AB 0012';
const talk = (question: string, answer: string, more: Partial<Talk> = {}): string => JSON.stringify({
  ...newTalk(), parcel: PARCEL, readers: ['ollama'], ...more,
  turns: [{ at: '2027-01-01T10:00:00.000Z', parcel: PARCEL, question, method: '', files: [], by: 'Modèle', steps: [], notes: [], sources: [], rule: null, checked: { lines: [[{ text: answer }]], cited: [], conditions: [], files: [] } }],
} satisfies Talk);
const save = (q = 'Que dit le règlement ?', a = 'Lisez l’extrait.', more: Partial<Talk> = {}) => { const id = newId(); lib.chats.save(id, talk(q, a, more), 0); return id; };
const project = () => lib.saveProject({ text: writeProject({ project: { format: 'polis', version: 1, savedAt: '', parcel: { id: PARCEL, at: [2.3, 48.8] }, drawing: null, brief: null, streetWidthM: 10 }, models: [], assets: [] }), name: 'Halle' }).id;

it('keeps a conversation after Polis is closed, newest first', () => {
  const a = save('Première');
  hour = 11;
  const b = save('Seconde');
  lib.close();
  lib = open();
  expect(lib.chats.list({ parcel: PARCEL }).map((c) => c.id)).toEqual([b, a]);
  expect(lib.chats.list({ parcel: 'autre' })).toEqual([]);
  expect(JSON.parse(lib.chats.read(a).text).turns[0].question).toBe('Première');
});
it('shows those of the project, and those of the parcel from before it had one', () => {
  const p = project();
  const mine = save('Du projet', '', { project: p });
  const before = save('De la parcelle');
  const other = save('D’un autre', '', { project: '00000000-0000-4000-8000-000000000000' });
  expect(lib.chats.list({ project: p, parcel: PARCEL }).map((c) => c.id).sort()).toEqual([mine, before].sort());
  expect(lib.chats.list({ all: true })).toHaveLength(3);
  expect(lib.chats.list({ all: true }).find((c) => c.id === mine)!.project).toBe('Halle');
  // Gone for good with its project, and only with it.
  lib.trash('project', p);
  lib.remove(p);
  expect(lib.chats.list({ all: true }).map((c) => c.id).sort()).toEqual([before, other].sort());
});
it('finds words without their accents, in the title, the questions and the answers', () => {
  const a = save('Quelle orientation ?', 'La façade reçoit le soleil d’été.');
  save('Bonjour');
  expect(lib.chats.list({ all: true, q: 'ete FACADE' }).map((c) => c.id)).toEqual([a]);
  lib.chats.rename(a, '  Séance   du lundi ');
  expect(lib.chats.list({ all: true, q: 'seance' })[0].title).toBe('Séance du lundi');
  // Going on does not take the name away.
  lib.chats.save(a, talk('Quelle orientation ?', 'Suite'), 1);
  expect(lib.chats.read(a)).toMatchObject({ title: 'Séance du lundi', rev: 2 });
});
it('never writes over what another window added, nor brings back what was erased', () => {
  const a = save();
  lib.chats.save(a, talk('Suite', 'ici'), 1);
  expect(() => lib.chats.save(a, talk('Suite', 'ailleurs'), 1)).toThrow('autre fenêtre');
  expect(lib.chats.remove([a, newId()])).toBe(1);
  expect(() => lib.chats.save(a, talk('Suite', 'ici'), 2)).toThrow('effacée');
  expect(() => lib.chats.read(a)).toThrow('n’est plus');
  for (const bad of ['{}', 'x', '{"v":1,"turns":[]}']) expect(() => lib.chats.save(newId(), bad, 0)).toThrow('illisible');
  expect(() => lib.chats.read('../x')).toThrow('inconnue');
});
it('is in the copies of each day, and can still be read by the search of old libraries', async () => {
  project();
  const a = save();
  await daily(lib, '2027-01-01T10:00:00.000Z');
  lib.chats.remove([a]);
  lib.close();
  const names: string[] = [];
  await readList(path.join(dir(), 'library.sqlite'), Date.now() + 20_000, { project: (p) => names.push(p.name) });
  expect(names).toEqual(['Halle']);
  restore(dir(), copies(dir())[0].name);
  lib = open();
  expect(lib.chats.list({ all: true })).toHaveLength(1);
});
it('answers the page', async () => {
  const handle = libraryRoute(() => lib, dir);
  const server = http.createServer((q, r) => void handle(q.url!, q, r));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = async (method: string, url: string, body?: string) => { const r = await fetch(at + url, { method, body }); return [r.status, await r.json()]; };
  try {
    const id = newId();
    expect(await ask('PUT', `/chats/${id}?rev=0`, talk('Une question', 'x'))).toEqual([200, { rev: 1 }]);
    expect((await ask('PUT', `/chats/${id}?rev=0`, talk('Une question', 'x')))[0]).toBe(409);
    expect((await ask('GET', `/chats?parcel=${encodeURIComponent(PARCEL)}`))[1]).toMatchObject([{ id, title: 'Une question', turns: 1 }]);
    expect((await ask('POST', `/chats/${id}/rename?name=Autre`))[0]).toBe(200);
    expect((await ask('GET', `/chats/${id}`))[1]).toMatchObject({ title: 'Autre', rev: 1 });
    expect((await ask('POST', '/chats', '{"a":1}'))[0]).toBe(400);
    expect(await ask('POST', '/chats', JSON.stringify([id]))).toEqual([200, { removed: 1 }]);
    expect((await ask('GET', `/chats/${id}`))[0]).toBe(404);
  } finally {
    server.close();
  }
});
