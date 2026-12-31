import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { daily } from '../../server/library/keep';
import { Library } from '../../server/library/library';
import { libraryRoute } from '../../server/library/route';
import { saveBrief, blankBrief } from '../brief/brief';
import { saveList } from '../import/store';
import { kb } from '../kb/store';
import type { ParcelDossier } from '../plu/fetch';
import { loadTyped, saveTyped, type KeptRule } from '../plu/typed';
import type { Aside } from '../project/aside';
import { openOn } from '../project/pointer';
import { openProject } from '../project/project';
import { blankSynthesis, loadSynthesis, saveSynthesis } from '../synthesis-sheet/model';
import { setWorkshopHandle } from '../volume/handle';
import { storedDrawing } from '../project/work';
import { library } from './client';
import { openPolis } from './container';
import { createDesk, type Host } from './desk';
import { polisFile } from './models';
import { gather } from '../project/work';

const ID = '75111 AP 0015';
const dossier = () => ({ parcel: { id: ID, geometry: { type: 'Polygon', coordinates: [[[2, 48], [2.1, 48], [2.1, 48.1], [2, 48]]] } }, rules: [], tierA: {} }) as unknown as ParcelDossier;

/** One browser: its own memory, asked for by the name of who uses it. */
class Browser {
  local = new Map<string, string>();
  session = new Map<string, string>();
  files = new Map<string, Uint8Array>();
  /** Characters it can hold. */
  room = Infinity;
}
let at = new Browser();
const area = (which: 'local' | 'session') => ({
  getItem: (k: string) => at[which].get(k) ?? null, removeItem: (k: string) => void at[which].delete(k), key: (i: number) => [...at[which].keys()][i], get length() { return at[which].size; },
  setItem: (k: string, v: string) => { if (which === 'local' && [...at.local].reduce((s, [a, b]) => s + (a === k ? 0 : a.length + b.length), k.length + v.length) > at.room) throw new Error('full'); at[which].set(k, v); },
});
/** Without IndexedDB here: what is set aside. */
const kept: Aside[] = [];
vi.mock('../project/aside', () => ({
  asides: async (id: string) => kept.filter((a) => a.parcelId === id), asideModels: async () => [],
  dropAside: async (key: string) => void kept.splice(kept.findIndex((a) => a.key === key), 1),
  setAside: async (parcelId: string, name: string, raw: Aside['raw']) => void kept.unshift({ key: String(kept.length), parcelId, at: '', name, raw }),
}));
vi.mock('../import/store', async (original) => ({
  ...(await original<object>()), getFile: async (p: string, id: string) => at.files.get(`${p}/${id}`), putFile: async (p: string, id: string, b: Uint8Array) => void at.files.set(`${p}/${id}`, b),
}));

let dir = '';
let lib: Library;
let down = false;
let server: http.Server;
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-desk-'));
  down = false;
  kept.length = 0;
  setWorkshopHandle(null);
  at = new Browser();
  const route = libraryRoute(() => { if (down) throw new Error('file is not a database'); return (lib = new Library(dir, { reserve: 0 })); }, () => dir);
  server = http.createServer((q, s) => void route(q.url!.slice('/api/library'.length), q, s));
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => real(`http://127.0.0.1:${(server.address() as AddressInfo).port}${url}`, init));
  vi.stubGlobal('localStorage', area('local'));
  await kb.saveParcel(ID, undefined, undefined, {}); // the base of rules is one for all these tests
  vi.stubGlobal('sessionStorage', area('session'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  server.closeAllConnections();
  server.close();
  try { lib?.close(); } catch { /* never opened */ }
  for (const folder of [dir, `${dir}-copies`]) rmSync(folder, { recursive: true, force: true });
});

const draw = (baseZ: number) => localStorage.setItem(`polis.volume.${ID}`, JSON.stringify({ corners: 'c', project: { blocks: [], baseZ, testRule: false, testSides: [] } }));
const drawn = () => storedDrawing(ID)?.project.baseZ;
const place = { at: [1, 2] as [number, number], from: 'sol' as const, up: 0, turn: 0, unit: 1, scale: 1, axis: 'z' as const, card: false, bare: false, visible: true };
const addModel = (id: string, name: string, text: string) => {
  at.files.set(`${ID}/${id}`, new TextEncoder().encode(text));
  saveList(ID, [...JSON.parse(localStorage.getItem(`polis.models.${ID}`) ?? '[]'), { id, name, kind: '3dm', placement: place }]);
};
const models = () => (JSON.parse(localStorage.getItem(`polis.models.${ID}`) ?? '[]') as { id: string; name: string }[]).map((m) => [m.name, new TextDecoder().decode(at.files.get(`${ID}/${m.id}`))]);
/** Shows the parcel in a browser. */
const sit = async (b = new Browser(), who = '', lib = library, host: Partial<Host> = {}) => {
  at = b;
  const d = dossier();
  const desk = createDesk({ dossier: () => d, brief: () => null, closeWorkshop: async () => {}, changed: async () => { d.streetWidthM = undefined; }, busy: () => {}, ...host }, lib);
  if (who) desk.setWho(who);
  return { desk, d, asks: await desk.arrive() };
};
/** Someone sits down at an empty parcel and works. */
const work = async (b: Browser, who: string, does: () => unknown) => {
  const s = await sit(b, who);
  await does();
  await s.desk.save('auto');
  await s.desk.refresh();
  return s;
};
/** The library of another kind: none, as in the lab, or closed. */
const without = (is: 'none' | 'down') => ({ ...library, state: async () => (is === 'none' ? { is } : { is, why: 'fermée.' }) }) as typeof library;
const confirmRead = () => kb.saveParcel(ID, 'doc', 'UG', { hauteur_max_m: { key: 'hauteur_max_m' } as never });
const confirmed = async () => [...loadTyped(ID).filter((r) => r.confirmed), ...Object.keys((await kb.choices(ID, 'doc', 'UG')) ?? {})].length;
const rule: KeptRule = { key: 'hauteur_max_m', value: '18', unit: 'm', article: '10', page: '4', quote: 'La hauteur ne dépasse pas 18 m', documentId: 'd', zoneCode: 'UG', confirmed: true };

it('work from before becomes the first project, with its models and confirmations, and nothing is erased', async () => {
  draw(31);
  addModel('a', 'halle.3dm', 'une halle');
  saveTyped(ID, [rule]);
  await kb.saveParcel(ID, 'doc', 'UG', { hauteur_max_m: { key: 'hauteur_max_m' } as never });
  const before = new Map(at.local);
  const { desk, asks } = await sit(at, 'Ana');
  // Whose it is, nobody knows any more: it is asked, and signed by nobody.
  expect([asks, desk.found()]).toEqual([true, { id: null, name: 'Travail sans nom', author: '', trashed: false }]);
  await desk.proceed();
  expect((await library.versions(openOn(ID)!.id)).map((v) => v.author)).toEqual(['']);
  expect(desk.projects(ID)).toMatchObject([{ name: 'Projet 1', versions: 1 }]);
  expect(openOn(ID)).toMatchObject({ name: 'Projet 1', base: 1 });
  expect(loadTyped(ID)[0].confirmed).toBe(true);
  expect(await kb.choices(ID, 'doc', 'UG')).toBeDefined();
  expect([drawn(), models()]).toEqual([31, [['halle.3dm', 'une halle']]]);
  for (const [k, v] of before) if (!k.includes('models')) expect(at.local.get(k.includes('saisie') ? `${k}@${openOn(ID)!.id}` : k)).toBe(v);
  expect((await lib.check(true)).missing).toEqual([]);
});

it('two students on one parcel: asked whose it is, each keeps their drawing, models and confirmations', async () => {
  await work(at, 'Ana', () => { draw(31); addModel('a', 'halle.3dm', 'une halle'); saveTyped(ID, [rule]); });
  const ana = openOn(ID)!;
  // Next student, same browser, another day.
  at.session.clear();
  const { desk, asks } = await sit(at, 'Ben');
  expect(asks).toBe(true);
  await desk.startNew('Pont');
  expect([drawn(), models(), loadTyped(ID)]).toEqual([undefined, [], []]);
  expect(await kb.choices(ID, 'doc', 'UG')).toBeUndefined();
  draw(50);
  addModel('b', 'pont.3dm', 'un pont');
  await desk.save('kept');
  await desk.refresh();
  expect(desk.projects(ID).map((p) => [p.name, p.author]).sort()).toEqual([['Pont', 'Ben'], ['Projet 1', 'Ana']]);
  await desk.openListed(desk.projects(ID).find((p) => p.id === ana.id)!);
  expect([drawn(), models()]).toEqual([31, [['halle.3dm', 'une halle']]]);
});

it('a rule confirmed, and nothing drawn: the next student is asked, and starts with none', async () => {
  const mine = '75111 AP 0099';
  const d = { ...dossier(), parcel: { ...dossier().parcel, id: mine } } as ParcelDossier;
  const make = () => createDesk({ dossier: () => d, brief: () => null, closeWorkshop: async () => {}, changed: async () => {}, busy: () => {} }, library);
  at = new Browser();
  const first = make();
  expect(await first.arrive()).toBe(false);
  await kb.saveParcel(mine, 'doc', 'UG', { hauteur_max_m: { key: 'hauteur_max_m' } as never });
  await first.begin();
  expect(await kb.hasChoices(mine)).toBe(true);
  at.session.clear();
  const next = make();
  expect(await next.arrive()).toBe(true);
  await next.startNew('Autre');
  expect(await kb.hasChoices(mine)).toBe(false);
});

it('confirmations come back with the project they were made in', async () => {
  const d = dossier();
  at = new Browser();
  const desk = createDesk({ dossier: () => d, brief: () => null, closeWorkshop: async () => {}, changed: async () => { d.typed = loadTyped(ID).map((entry) => ({ entry })) as never; }, busy: () => {} }, library);
  await desk.arrive();
  draw(31);
  saveTyped(ID, [rule]);
  d.typed = [{ entry: rule }] as never;
  await desk.save('auto');
  const mine = openOn(ID)!;
  await desk.startNew('Autre');
  expect(loadTyped(ID)).toEqual([]);
  await desk.refresh();
  await desk.openListed(desk.projects(ID).find((p) => p.id === mine.id)!);
  expect(loadTyped(ID)[0]).toMatchObject({ value: '18', confirmed: true });
});

it('two browsers on one project: both versions are kept, a person chooses, and nobody is asked again', async () => {
  const [one, two] = [new Browser(), new Browser()];
  const a = await work(one, 'Ana', () => draw(1));
  const b = await sit(two, 'Ben');
  expect(b.asks).toBe(true);
  await b.desk.openListed(b.desk.projects(ID)[0]);
  draw(2);
  await b.desk.save('auto');
  at = one;
  draw(3);
  await a.desk.save('auto');
  expect(a.desk.status).toMatchObject({ aside: true, problem: expect.stringContaining('Les deux versions sont gardées') });
  await a.desk.refresh();
  const [p] = a.desk.projects(ID);
  expect((await library.versions(p.id)).map((v) => [v.n, v.author, v.side])).toEqual([[3, 'Ana', true], [2, 'Ben', false], [1, 'Ana', false]]);
  await a.desk.openListed(p, 3);
  expect(drawn()).toBe(3);
  await a.desk.refresh();
  expect(a.desk.projects(ID)[0]).toMatchObject({ conflicts: 0, author: 'Ana' });
  expect(JSON.parse(await library.read(p.id)).drawing.project.baseZ).toBe(3);
  expect(JSON.parse(await library.read(p.id, 2)).drawing.project.baseZ).toBe(2);
  // Ben goes on from an older version: beside, not over.
  at = two;
  draw(4);
  await b.desk.save('auto');
  expect(JSON.parse(await library.read(p.id)).drawing.project.baseZ).toBe(3);
});

it('goes back to an older version, and the latest is still there', async () => {
  const { desk } = await work(at, '', () => draw(1));
  draw(2);
  await desk.save('kept');
  draw(9); // not saved yet
  await desk.openListed(desk.projects(ID)[0], 1);
  expect(drawn()).toBe(1);
  const { id } = openOn(ID)!;
  expect(await Promise.all((await library.versions(id)).map(async (v) => JSON.parse(await library.read(id, v.n)).drawing.project.baseZ))).toEqual([1, 9, 2, 1]);
});

it('opening a file makes a project of it, and what was open stays in the library', async () => {
  draw(7);
  addModel('a', 'halle.3dm', 'une halle');
  const { blob } = await polisFile(gather(dossier(), null));
  const { desk } = await work(new Browser(), '', () => draw(1));
  await desk.openFile(await openPolis(blob), 'De Léa');
  expect([drawn(), models(), openOn(ID)?.name]).toEqual([7, [['halle.3dm', 'une halle']], 'De Léa']);
  await desk.openFile(await openPolis(blob), 'De Léa');
  expect(desk.projects(ID).map((p) => p.name).sort()).toEqual(['De Léa', 'De Léa (2)', 'Projet 1']);
});

it('a full browser changes nothing, and the library still has both', async () => {
  const { desk } = await work(at, '', () => saveBrief({ ...blankBrief(ID), goal: 'g'.repeat(3000) }));
  const { id } = openOn(ID)!;
  await desk.startNew('Autre');
  draw(2);
  await desk.save('auto');
  await desk.refresh();
  const before = new Map(at.local);
  at.room = [...at.local].reduce((s, [a, b]) => s + a.length + b.length, 100);
  await expect(desk.openListed(desk.projects(ID).find((p) => p.id === id)!)).rejects.toThrow('Rien n’a été changé');
  expect([...at.local].sort()).toEqual([...before].sort());
});

it('without its library: the drawing stays, it is said, and the work is set in it when it opens', async () => {
  down = true;
  const { desk, asks } = await sit(at);
  draw(5);
  expect([asks, desk.state.is, drawn(), openOn(ID)]).toEqual([false, 'down', 5, null]);
  expect(desk.status.problem).toContain('Bibliothèque fermée');
  await desk.autosave();
  expect(drawn()).toBe(5);
  down = false;
  await desk.autosave();
  await desk.refresh();
  expect(desk.projects(ID)).toHaveLength(1);
});

it('a window closed before the library answered is not taken for somebody else', async () => {
  const { desk } = await work(at, '', () => draw(1));
  const before = localStorage.getItem(`polis.open.${ID}`)!;
  draw(2);
  await desk.save('auto');
  // The answer never came, and what was sent is not quite what stayed here.
  const { drawing: _, savedAt } = JSON.parse(await library.read(openOn(ID)!.id));
  localStorage.setItem(`polis.open.${ID}`, JSON.stringify({ ...JSON.parse(before), sent: savedAt }));
  draw(2.5);
  const again = await sit(at);
  expect(again.asks).toBe(false);
  draw(3);
  await again.desk.save('auto');
  expect(again.desk.status).toMatchObject({ aside: false, problem: '' });
  expect((await library.versions(openOn(ID)!.id)).map((v) => v.side)).toEqual([false, false, false]);
});
it('a model that cannot be read just now is not saved as gone', async () => {
  const { desk } = await sit(at);
  draw(1);
  addModel('a', 'halle.3dm', 'une halle');
  at.files.get = () => { throw new Error('closing'); };
  await desk.autosave();
  expect([desk.status.problem, desk.projects(ID)]).toEqual([expect.stringContaining('n’a pas pu être lu'), []]);
});

it('saves by itself only what moved', async () => {
  const { desk } = await work(at, '', () => draw(1));
  const sent = vi.spyOn(library, 'save');
  await desk.autosave();
  expect(sent).not.toHaveBeenCalled();
  saveBrief({ ...blankBrief(ID), goal: 'Un atelier' });
  await desk.autosave();
  await desk.autosave();
  expect(sent).toHaveBeenCalledTimes(1);
  sent.mockRestore();
});

it('a restore from the page brings back the day, and never costs the work on screen', async () => {
  const { desk } = await work(at, '', () => draw(1));
  await daily(lib, new Date().toISOString());
  draw(2);
  await desk.save('kept');
  await desk.startNew('Autre');
  draw(3);
  await desk.save('auto');
  const [copy] = await library.copies();
  await desk.putBack(copy.name);
  expect(drawn()).toBe(3);
  expect(desk.projects(ID).map((p) => [p.name, p.versions]).sort()).toEqual([['Autre', 1], ['Projet 1', 1]]);
  expect((await library.copies()).some((c) => c.aside)).toBe(true);
});

it('opens again from the button when the list is damaged', async () => {
  const { desk } = await work(at, '', () => draw(1));
  await daily(lib, new Date().toISOString());
  lib.close();
  for (const f of readdirSync(dir)) if (/-(wal|shm)$/.test(f)) rmSync(path.join(dir, f));
  writeFileSync(path.join(dir, 'library.sqlite'), 'x'.repeat(9000));
  // Polis started again.
  server.closeAllConnections();
  const route = libraryRoute(() => (lib = new Library(dir, { reserve: 0 })), () => dir);
  server.removeAllListeners('request');
  server.on('request', (q, s) => void route(q.url!.slice('/api/library'.length), q, s));
  expect((await desk.refresh()).is).toBe('down');
  await desk.putBack((await library.copies())[0].name);
  expect([desk.state.is, desk.projects(ID).length, drawn()]).toEqual(['open', 1, 1]);
});

it('says which model could not be stored', async () => {
  const { desk } = await work(at, '', () => { draw(1); addModel('a', 'halle.3dm', 'une halle'); at.files.clear(); });
  expect(desk.status.problem).toContain('halle.3dm');
});

// --- nothing is handed on without someone choosing in this window ---------------------------

for (const is of ['open', 'down', 'none'] as const) {
  it(`the next person is asked, and can go on or start their own: library ${is}`, async () => {
    const b = new Browser();
    const lib = is === 'open' ? library : without(is);
    const ana = await sit(b, 'Ana', lib);
    expect(ana.asks).toBe(false);
    draw(31);
    saveTyped(ID, [rule]);
    await confirmRead();
    await ana.desk.begin();
    await ana.desk.autosave();
    const anas = openOn(ID)!;
    // The same window, reloaded: nothing is asked.
    expect((await sit(b, 'Ana', lib)).asks).toBe(false);
    b.session.clear();
    const ben = await sit(b, 'Ben', lib);
    expect([ben.asks, ben.desk.mine(ID), ben.desk.found()?.author]).toEqual([true, false, 'Ana']);
    await ben.desk.startNew('');
    expect([drawn(), await confirmed(), openOn(ID)!.author, openOn(ID)!.id === anas.id]).toEqual([undefined, 0, 'Ben', false]);
    // Ana's work is whole: in the library, or set aside.
    if (is === 'open') {
      await ben.desk.refresh();
      await ben.desk.openListed(ben.desk.projects(ID).find((p) => p.id === anas.id)!);
    } else await ben.desk.takeBack((await ben.desk.asides())[0]);
    expect([drawn(), await confirmed()]).toEqual([31, 2]);
  });
  it(`going on without a first name never signs as the person before: library ${is}`, async () => {
    const b = new Browser();
    const lib = is === 'open' ? library : without(is);
    const ana = await sit(b, 'Ana', lib);
    draw(31);
    await ana.desk.autosave();
    draw(32); // not saved when the window closed
    b.session.clear();
    const next = await sit(b, '', lib);
    next.desk.setWho('Be'); // typed, then erased, before choosing
    expect(openOn(ID)?.author).toBe('Ana');
    next.desk.setWho('');
    await next.desk.proceed();
    expect([drawn(), openOn(ID)!.author]).toEqual([32, '']);
    if (is !== 'open') return;
    draw(33);
    await next.desk.save('kept');
    expect((await library.versions(openOn(ID)!.id)).map((v) => v.author)).toEqual(['', 'Ana', 'Ana']);
  });
}

it('until someone chooses, nothing is saved in the project found', async () => {
  const b = new Browser();
  await work(b, 'Ana', () => draw(1));
  b.session.clear();
  const { desk } = await sit(b, 'Ben');
  draw(2);
  await desk.autosave();
  await desk.begin();
  expect(await library.versions(openOn(ID)!.id)).toHaveLength(1);
});

it('the same starter file opened by two students makes two projects, and confirmations stay with the first', async () => {
  draw(7);
  const starter = await (await polisFile(gather(dossier(), null))).blob.arrayBuffer();
  for (const lib of [library, without('none')]) {
    const b = new Browser();
    vi.stubGlobal('confirm', () => true);
    const ana = await sit(b, 'Ana', lib);
    await openProject(new Blob([starter]), 'exercice', async () => ana.d, ana.desk);
    await confirmRead();
    const first = openOn(ID)!.id;
    expect((await openProject(new Blob([starter]), 'exercice', async () => ana.d, ana.desk))?.said).toContain('déjà ouvert');
    expect(openOn(ID)!.id).toBe(first);
    b.session.clear();
    const ben = await sit(b, 'Ben', lib);
    await openProject(new Blob([starter]), 'exercice', async () => ben.d, ben.desk);
    expect([openOn(ID)!.id === first, await confirmed(), drawn()]).toEqual([false, 0, 7]);
  }
});

it('a project put in the trash is closed, and the next person is asked', async () => {
  const b = new Browser();
  const { desk } = await work(b, 'Ana', async () => { draw(31); saveTyped(ID, [rule]); });
  const { id } = openOn(ID)!;
  draw(32); // the last change goes with it
  await desk.trash(id, true);
  expect([drawn(), openOn(ID), await confirmed()]).toEqual([undefined, null, 0]);
  expect(JSON.parse(await library.read(id)).drawing.project.baseZ).toBe(32);
  b.session.clear();
  expect((await sit(b, 'Ben')).asks).toBe(true);
});
it('a project put in the trash from elsewhere is not handed on; going on takes it out', async () => {
  const b = new Browser();
  await work(b, 'Ana', () => draw(31));
  const { id } = openOn(ID)!;
  await library.trash(id, true);
  const again = await sit(b, 'Ana');
  expect([again.asks, again.desk.found()?.trashed]).toEqual([true, true]);
  await again.desk.proceed();
  expect([again.desk.projects(ID).map((p) => p.id), drawn()]).toEqual([[id], 31]);
});
it('deletes one project of the trash for good, with its confirmations and what was set aside; and erases a first name', async () => {
  const b = new Browser();
  const { desk } = await work(b, 'Ana', () => { draw(31); saveTyped(ID, [rule]); });
  const { id } = openOn(ID)!;
  await desk.trash(id, true);
  await desk.remove({ id, parcel: ID });
  expect([desk.state.is === 'open' && desk.state.projects, [...b.local.keys()].filter((k) => k.includes(id))]).toEqual([[], []]);
  draw(1);
  await desk.save('auto');
  expect(openOn(ID)!.author).toBe('Ana');
  await desk.forgetName('Ana');
  expect([openOn(ID)!.author, desk.who(), (await library.versions(openOn(ID)!.id))[0].author]).toEqual(['', '', '']);
});

const workshop = (baseZ: () => number) => setWorkshopHandle({ parcelId: ID, drawing: () => ({ corners: 'c', project: { blocks: [], baseZ: baseZ(), testRule: false, testSides: [] } }) } as never);
it('a full browser: the drawing of the open workshop is saved, before the workshop closes', async () => {
  for (const is of ['open', 'none'] as const) {
    let mem = 1;
    const host = { closeWorkshop: async () => setWorkshopHandle(null) };
    const b = new Browser();
    const { desk } = await sit(b, 'Ana', is === 'open' ? library : without(is), host);
    draw(1);
    workshop(() => mem);
    await desk.autosave();
    const { id } = openOn(ID)!;
    mem = 2; // it could not be written in the browser
    if (is === 'open') {
      const saving = desk.autosave();
      setWorkshopHandle(null); // the person leaves it at once
      await saving;
      expect(JSON.parse(await library.read(id)).drawing.project.baseZ).toBe(2);
      workshop(() => mem);
      mem = 3;
    }
    await desk.startNew('Autre');
    if (is === 'open') expect(JSON.parse(await library.read(id)).drawing.project.baseZ).toBe(3);
    else expect(JSON.parse(kept[0].raw[`polis.volume.${ID}`]!).project.baseZ).toBe(2);
  }
});

it('a full browser, a proposal shown: when another project cannot be opened, the older proposals never come over the newer', async () => {
  const b = new Browser();
  const slot = `polis.etudes.${ID}`;
  const studies = (levels: number) => JSON.stringify({ next: 2, open: 1, list: [{ id: 1, name: 'Tour', blocks: [{ id: 1, outline: [[0, 0], [9, 0], [9, 9]], holes: [], from: 0, levels, floorH: 3 }], z: 30, plants: [] }], bin: [] });
  const { desk } = await sit(b, 'Ana', library, { closeWorkshop: async () => setWorkshopHandle(null) });
  draw(1);
  localStorage.setItem(slot, studies(5));
  await desk.autosave();
  const { id } = openOn(ID)!;
  const other = [...(await library.read(id))].join('').replaceAll('Tour', 'T'.repeat(30));
  // Nine storeys on screen; the browser could not keep them.
  setWorkshopHandle({ parcelId: ID, kept: () => ({ [slot]: studies(9) }), drawing: () => JSON.parse(localStorage.getItem(`polis.volume.${ID}`)!) } as never);
  b.room = [...b.local].reduce((s, [k, v]) => s + k.length + v.length, 0);
  await expect(desk.openFile(await openPolis(new Blob([other])), 'Autre')).rejects.toThrow(/pleine/);
  b.room = Infinity;
  await desk.autosave();
  const last = JSON.parse(await library.read(id)).parts.find((p: { name: string }) => p.name === 'etudes').data.list[0].blocks[0].levels;
  expect([last, JSON.parse(localStorage.getItem(slot)!).list[0].blocks[0].levels]).toEqual([9, 5]);
});

it('a damaged drawing is set aside as it was, and it is said, before anything can write over it', async () => {
  const b = new Browser();
  at = b;
  localStorage.setItem(`polis.volume.${ID}`, '{"corners":"c","project":{"blo');
  const { desk } = await sit(b);
  expect(kept[0].raw[`polis.volume.${ID}`]).toBe('{"corners":"c","project":{"blo');
  expect(desk.status.problem).toContain('le dessin');
  await sit(b);
  expect(kept).toHaveLength(1);
});

it('says that the library is another one, or gone, until the person has read it', async () => {
  const b = new Browser();
  await work(b, 'Ana', () => draw(1));
  lib.close();
  for (const folder of [dir, `${dir}-copies`]) rmSync(folder, { recursive: true, force: true });
  server.closeAllConnections();
  server.removeAllListeners('request');
  const route = libraryRoute(() => (lib = new Library(dir, { reserve: 0 })), () => dir);
  server.on('request', (q, s) => void route(q.url!.slice('/api/library'.length), q, s));
  await library.state(); // the first call finds the old connection closed
  const { desk } = await sit(b, 'Ana');
  expect(desk.status.problem).toContain('plus la même bibliothèque');
  draw(2);
  await desk.save('auto');
  expect(desk.status.problem).toContain('plus la même bibliothèque');
  await desk.acceptLibrary();
  expect(desk.lost).toBe('');
  expect((await sit(b, 'Ana', without('none'))).desk.status.problem).toContain('disparu');
});

it('a model the library refuses does not keep anyone from starting: the work is set aside whole, and it is said', async () => {
  const b = new Browser();
  const refusing = { ...library, addFile: async () => { throw new Error('Le disque est presque plein.'); } } as typeof library;
  const { desk } = await sit(b, 'Ana', refusing);
  draw(1);
  addModel('m', 'halle.3dm', 'halle');
  await desk.startNew('Autre');
  expect([openOn(ID)!.name, desk.status.problem, kept.length]).toEqual(['Autre', expect.stringMatching(/mis de côté.*halle\.3dm/), 1]);
});

it('one sitting leaves one version beside the latest, even without a first name; another person’s stays', async () => {
  const [one, two] = [new Browser(), new Browser()];
  const a = await work(one, '', () => draw(1));
  const b = await sit(two, '');
  await b.desk.openListed(b.desk.projects(ID)[0]);
  draw(2);
  await b.desk.save('auto');
  at = one;
  for (let i = 0; i < 4; i++) { draw(10 + i); await a.desk.save('auto'); }
  const side = async () => (await library.versions(openOn(ID)!.id)).filter((v) => v.side).length;
  expect(await side()).toBe(1);
  one.session.clear();
  const c = await sit(one, '');
  await c.desk.proceed();
  for (let i = 0; i < 3; i++) { draw(20 + i); await c.desk.save('auto'); }
  expect(await side()).toBe(2);
});

it('cut off at any write, no work ends in another project', async () => {
  await library.state();
  for (let k = 1; ; k++) {
    for (const p of lib.projects()) { lib.trash('project', p.id); lib.remove(p.id); }
    const b = new Browser();
    const { desk } = await work(b, 'Ana', () => { draw(31); saveTyped(ID, [rule]); });
    const ana = openOn(ID)!.id;
    draw(32);
    let left = k;
    let dead = false;
    const tick = () => { if (dead || --left < 0) { dead = true; throw new Error('killed'); } };
    const [set, del] = [b.local.set.bind(b.local), b.local.delete.bind(b.local)];
    b.local.set = (key, v) => { tick(); return set(key, v); };
    b.local.delete = (key) => { tick(); return del(key); };
    await desk.startNew('Ben').catch(() => {});
    [b.local.set, b.local.delete] = [set, del];
    if (!dead) break;
    b.session.clear();
    const ben = await sit(b, 'Ben');
    expect(ben.asks).toBe(true);
    await ben.desk.startNew('Autre');
    await ben.desk.refresh();
    expect([drawn(), await confirmed()]).toEqual([undefined, 0]);
    const versions = await library.versions(ana);
    expect(JSON.parse(await library.read(ana, versions[0].n)).drawing.project.baseZ).toBe(32);
    expect(k).toBeLessThan(80);
  }
});

it('the synthesis and the predictions follow the project, and the last words go in the right one', async () => {
  for (const lib of [library, without('none')]) {
    const b = new Browser();
    const words = () => [loadSynthesis(ID)?.entries.forces[0].text, loadSynthesis(ID)?.compared.vent.before];
    const write = (text: string) => { const s = loadSynthesis(ID) ?? blankSynthesis(); s.entries.forces[0].text = text; s.compared.vent.before = `vent ${text}`; saveSynthesis(ID, s); };
    const ana = await sit(b, 'Ana', lib);
    write('Ana'); // nothing else: neither drawing nor rule
    await ana.desk.begin();
    await ana.desk.autosave();
    const anas = openOn(ID)!;
    b.session.clear();
    // Ben: the page is still open with words not yet written when the project changes.
    let typing = '';
    const ben = await sit(b, 'Ben', lib, { closePages: async () => { if (typing) write(typing); typing = ''; } });
    expect(ben.asks).toBe(true);
    await ben.desk.startNew('');
    expect(loadSynthesis(ID)).toBeNull();
    write('Ben');
    typing = 'Ben, la fin';
    if (lib === library) {
      await ben.desk.refresh();
      await ben.desk.openListed(ben.desk.projects(ID).find((p) => p.id === anas.id)!);
    } else await ben.desk.takeBack((await ben.desk.asides())[0]);
    expect(words()).toEqual(['Ana', 'vent Ana']);
    await ben.desk.refresh();
    if (lib === library) await ben.desk.openListed(ben.desk.projects(ID).find((p) => p.id !== anas.id)!);
    else await ben.desk.takeBack((await ben.desk.asides())[0]);
    expect(words()).toEqual(['Ben, la fin', 'vent Ben, la fin']);
  }
});

it('says when it is another project, so that the conversation goes with the one before', async () => {
  const b = new Browser();
  const told: boolean[] = [];
  const { desk } = await sit(b, 'Ana', library, { changed: async (other) => void told.push(other) });
  const last = () => told.splice(0);
  draw(1);
  await desk.save('auto');
  draw(2);
  await desk.save('kept');
  expect(last()).toEqual([]);
  const first = openOn(ID)!;
  await desk.refresh();
  await desk.openListed(desk.projects(ID)[0], 1); // an older version of the same
  expect(last()).toEqual([false]);
  await desk.startNew('Autre');
  await desk.openListed({ ...first, head: 3 });
  await desk.openFile(await openPolis((await polisFile(gather(dossier(), null))).blob), 'fichier');
  await desk.trash(openOn(ID)!.id, true);
  expect(last()).toEqual([true, true, true, true]);
  b.session.clear();
  await library.trash(first.id, false);
  const next = await sit(b, '', library, { changed: async (other) => void told.push(other) });
  await next.desk.openListed(next.desk.projects(ID)[0]);
  expect(last()).toEqual([true]);
  b.session.clear();
  await (await sit(b, '', library, { changed: async (other) => void told.push(other) })).desk.proceed();
  expect(last()).toEqual([false]);
});

it('a browser with no room left does not lock anyone out', async () => {
  const b = new Browser();
  at = b;
  draw(1);
  const { desk, asks } = await sit(b, '', without('none'));
  b.room = 0;
  expect(asks).toBe(true);
  await desk.proceed();
  expect([desk.mine(ID), drawn()]).toEqual([true, 1]);
});
