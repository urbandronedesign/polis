/**
 * The projects of a parcel: which one is open, saving it, opening another. No screen here (src/library/screens.ts).
 *
 * Two rules hold everything. The working copy of this browser (src/project/work.ts) is replaced only once what it held is
 * safe, in the library or set aside whole; when anything fails before that, nothing has changed. And work or confirmations
 * are never handed on without someone choosing in this window: until `mine`, nothing kept is shown, written or signed.
 */

import type { Brief } from '../brief/brief';
import { kb } from '../kb/store';
import type { ParcelDossier } from '../plu/fetch';
import { asides, dropAside, setAside, type Aside } from '../project/aside';
import type { ProjectFile } from '../project/file';
import { labels } from '../project/parts';
import { openOn, setOpen, workKey, workKeyOf, type Open } from '../project/pointer';
import { dropUnread, gather, hasWork, rawOf, rawWork, replaceWork, signature, unread, type Raw } from '../project/work';
import { keep } from '../data/keep';
import type { Library, ListedProject, State } from './client';
import { readProject, undated, writeProject, type OpenedProject, type Progress, type ReadProject } from './container';
import { modelsOf, storeModels } from './models';

export interface Host {
  dossier(): ParcelDossier | null;
  brief(): Brief | null;
  /** Closes the pages where someone writes (synthesis, predictions), and waits until their last words are written: a page left open would write them in the next project. */
  closePages?(): Promise<void>;
  /** Closes the workshop, and waits until it has written its last change. */
  closeWorkshop(): Promise<void>;
  /** The working copy is another one: read it again and show it. `other`: it is another project, not an older version of the same, nor the one found here. */
  changed(other: boolean): Promise<void>;
  /** What is being done, for the person; empty when it is over. */
  busy(text: string): void;
}

/** How the work open on the parcel stands. */
export interface Status {
  open: Open | null;
  /** Time of the last successful save in the library, from this page. */
  savedAt: string | null;
  /** Something the person must know: not saved, saved beside another version, a model without its file. */
  problem: string;
  /** Two versions wait for a choice. */
  aside: boolean;
}

const uuid = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(16)); // randomUUID is refused on the lab's address
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return [...b].map((v, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + v.toString(16).padStart(2, '0')).join('');
};
const CHOSEN = 'polis.chosen';
const WHO = 'polis.who';
const quoted = (names: string[]) => names.map((n) => `« ${n} »`).join(', ');
/** The library this browser knows. */
const KNOWN = 'polis.library';
const OPEN = 'polis.open.';
const FULL = 'Mémoire du navigateur pleine : le projet n’a pas pu être ouvert. Rien n’a été changé.';

/** `lib` is replaced in tests. The parcel shown must be this window's alone (window.ts). */
const oddProposals = ({ project: { proposalsUnread: k = 0 } }: { project: ProjectFile }): string => (k ? `${k > 1 ? `${k} propositions des études n’ont` : 'Une proposition des études n’a'} pas pu être lue${k > 1 ? 's' : ''} : ${k > 1 ? 'elles sont gardées telles quelles' : 'elle est gardée telle quelle'} dans le projet.` : '');

export function createDesk(host: Host, lib: Library, tell: () => void = () => {}) {
  let state: State = { is: 'none' };
  let status: Status = { open: null, savedAt: null, problem: '', aside: false };
  /** The working copy at the last save: nothing is sent when nothing moved. */
  let sent = '';
  let last: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  let replacing = false;
  /** Rules were confirmed on the parcel shown when it was opened. */
  let foundChoices = false;
  /** One thing at a time: a save must never read a working copy that is being replaced. */
  const turn = <T>(work: () => Promise<T>): Promise<T> => {
    waiting++;
    const run = last.catch(() => {}).then(work).finally(() => { waiting--; host.busy(''); });
    last = run;
    return run;
  };
  const say = (next: Partial<Status>) => { status = { ...status, ...next }; tell(); };
  const percent = (what: string): Progress => (p) => host.busy(`${what} ${Math.round(p * 100)} %`);
  const parcel = (): ParcelDossier => {
    const d = host.dossier();
    if (!d) throw new Error('Choisissez d’abord une parcelle.');
    return d;
  };
  const who = () => sessionStorage.getItem(WHO) ?? '';
  /** What was chosen in this window, by project (`workKey`). A parcel found empty is noted under its own name while it is shown. */
  const marks = (): string[] => (sessionStorage.getItem(CHOSEN) ?? '').split('\n').filter(Boolean);
  const mine = (id: string) => marks().includes(workKey(id));
  const choose = (id: string) => sessionStorage.setItem(CHOSEN, [...new Set([...marks(), workKey(id)])].join('\n'));
  /** The trash included. */
  const listed = (id: string): ListedProject[] => (state.is === 'open' ? state.projects.filter((p) => p.parcel === id) : []);
  const on = (id: string): ListedProject[] => listed(id).filter((p) => !p.trashedAt);
  const shownId = () => host.dossier()?.parcel.id;

  /** The library is not the one this browser knew: emptied, moved or gone. */
  function lost(): string {
    const known = localStorage.getItem(KNOWN);
    if (state.is === 'open' && known === null) keep(KNOWN, state.id);
    if (known === null || state.is === 'down' || (state.is === 'open' && state.id === known)) return '';
    return state.is === 'none' ? 'La bibliothèque des projets a disparu de cet ordinateur. Votre travail reste dans ce navigateur : enregistrez-le en fichier .polis.'
      : 'Ce n’est plus la même bibliothèque sur cet ordinateur : les projets d’avant n’y sont pas. Le travail ouvert ici reste dans ce navigateur.';
  }
  async function refresh(id = shownId()): Promise<State> {
    state = await lib.state();
    const open = id === undefined ? null : openOn(id);
    const known = on(id ?? '').find((p) => p.id === open?.id);
    // Renamed in another window.
    if (id !== undefined && open && known && known.name !== open.name) setOpen(id, { ...open, name: known.name });
    const problem = state.is === 'down' ? `Bibliothèque fermée : ${state.why} Votre dessin continue de s’enregistrer dans ce navigateur.` : lost();
    say({ open: id === undefined ? null : openOn(id), aside: !!known?.conflicts, ...(problem ? { problem } : {}) });
    return state;
  }

  /** Gives a name and a number to work that had none. What was confirmed in it goes with it. */
  async function adopt(id: string, name = nextName(id)): Promise<Open> {
    // Nobody signs work found here before saying that they go on with it.
    const open: Open = { id: uuid(), name, author: mine(id) ? who() : '', base: null };
    const [from, to] = [workKeyOf(id, null), workKeyOf(id, open)];
    const typed = localStorage.getItem(`polis.saisie.${from}`);
    if (typed !== null && !keep(`polis.saisie.${to}`, typed)) throw new Error('Mémoire du navigateur pleine : le projet n’a pas pu être rangé. Rien n’a été changé.');
    await kb.carryChoices(from, to);
    const was = mine(id);
    if (!setOpen(id, open)) throw new Error('Mémoire du navigateur pleine : le projet n’a pas pu être rangé. Rien n’a été changé.');
    if (was) choose(id);
    // They are this project's now: left there, they would come back in the next one that has no name yet.
    localStorage.removeItem(`polis.saisie.${from}`);
    await kb.forget(from);
    return open;
  }
  function nextName(id: string): string {
    const taken = new Set(listed(id).map((p) => p.name));
    let n = 1;
    while (taken.has(`Projet ${n}`)) n++;
    return `Projet ${n}`;
  }

  /**
   * Into the library, with the files it lacks. `lacking`: models this browser has lost. `refused`: files the library did not
   * take; they are still here. `work`: as it was when the save was asked for, when the workshop closes meanwhile.
   */
  async function push(kind: 'auto' | 'kept', d = parcel(), work = { project: gather(d, host.brief()), now: signature(d.parcel.id) }): Promise<{ lacking: string[]; refused: string[] }> {
    const { id } = d.parcel;
    const m = await modelsOf(id, percent('Lecture des modèles…'));
    const { project } = work;
    const text = writeProject({ project, models: m.models, assets: m.assets });
    const open = openOn(id) ?? (await adopt(id));
    if (open.sent) {
      // The latest version may be this window's own, sent as it closed: then nobody else is there.
      const head = (await lib.versions(open.id)).find((v) => !v.side);
      if (head && head.mark !== open.mark && readProject(await lib.read(open.id, head.n)).project.savedAt === open.sent) Object.assign(open, { base: head.n, mark: head.mark });
    }
    setOpen(id, { ...open, sent: project.savedAt });
    const first = { name: open.name, create: 1 as const };
    const q = { author: open.author, kind, base: open.base ?? undefined, mark: open.mark, ...(open.own ? { own: 1 as const } : {}) };
    const saved = await lib.save(text, open.id, open.base === null ? { ...q, ...first } : q)
      // Not known any more: an older copy of the list was put back. The work is here, so it goes in again.
      .catch((e: { status?: number }) => { if (e.status === 404) return lib.save(text, open.id, { ...q, ...first }); throw e; });
    const lacking = [...m.missing];
    const refused: string[] = [];
    let why = '';
    for (const [i, sha] of saved.missing.entries()) {
      host.busy(`Enregistrement des modèles… ${i + 1} sur ${saved.missing.length}`);
      const a = m.assets.find((x) => x.sha256 === sha);
      const b = a && (await m.bytes(sha));
      if (a && b) await lib.addFile(b, a).catch((e: Error) => { refused.push(a.name); why = e.message; });
      else lacking.push(a?.name ?? 'modèle sans nom');
    }
    // Said to be saved only once read again: always for what a person saves, and for a first time.
    if ((kind === 'kept' || open.base === null) && undated(await lib.read(open.id, saved.n)) !== undated(text)) throw new Error('La bibliothèque n’a pas rendu ce qui lui a été donné : le projet n’est pas enregistré. Votre travail reste dans ce navigateur.');
    // A name typed meanwhile stays.
    const now = openOn(id);
    if (!now || now.id === open.id) setOpen(id, { ...(now ?? open), base: saved.n, mark: saved.mark, own: saved.conflict || undefined, sent: undefined });
    if (host.dossier() !== d) return { lacking, refused };
    sent = work.now;
    const problem = [
      lost(),
      saved.trashed && 'Ce projet est dans la corbeille : reprenez-le dans « Projets ».',
      saved.conflict && 'Quelqu’un d’autre a enregistré ce projet entre-temps. Les deux versions sont gardées : choisissez dans « Projets ».',
      lacking.length && `Enregistré sans le fichier de ${quoted(lacking)} : ce navigateur ne l’a plus. Importez-le de nouveau.`,
      refused.length && `La bibliothèque n’a pas pris le fichier de ${quoted(refused)} : ${why} Il reste dans ce navigateur.`,
    ].filter(Boolean).join(' ');
    say({ open: openOn(id), savedAt: new Date().toISOString(), problem, aside: status.aside || saved.conflict });
    return { lacking, refused };
  }

  /** Without a first name: taken back, it is signed by who takes it. */
  async function putAside(id: string): Promise<void> {
    const open = openOn(id);
    const raw = { ...rawWork(id), [OPEN + id]: open && JSON.stringify({ ...open, author: '' }) };
    await setAside(id, open?.name || 'Travail sans nom', raw).catch(() => { throw new Error('Mémoire du navigateur pleine : le travail de cette parcelle n’a pas pu être mis de côté. Rien n’a été changé.'); });
  }
  /** What is open is safe elsewhere: in the library, or whole in this browser. Otherwise throws. Returns what to tell. */
  async function secure(id: string): Promise<string> {
    // Work, or rules confirmed, without a project: it gets one, or the next project of this parcel would find them.
    if (!openOn(id) && (hasWork(id) || (await kb.hasChoices(id)))) await adopt(id);
    // Nothing drawn, but a project that the library has never seen: what was confirmed in it would be out of reach.
    if (!hasWork(id) && openOn(id)?.base !== null) return '';
    let why = unread(id).length ? 'une partie est illisible' : '';
    if (state.is === 'open') {
      try {
        const { refused } = await push('auto');
        if (refused.length) why = `la bibliothèque n’a pas pris le fichier de ${quoted(refused)}`;
      } catch (e) {
        why = (e as Error).message;
      }
      if (!why) return '';
    }
    await putAside(id);
    return why && `Le travail d’avant a été mis de côté en entier dans ce navigateur (« Projets », « Travail mis de côté ») : ${why}`;
  }

  /** Puts a project in place of what is open. `p` null: an empty one. `open` null: none at all. */
  async function put(p: (ReadProject & { file(sha: string): Promise<Blob> }) | null, open: Open | null): Promise<string[]> {
    const { id } = parcel().parcel;
    return replaceBy(async () => {
      const { list, missing } = p ? await storeModels(p, id, percent('Ouverture des modèles…')) : { list: [], missing: [] };
      const empty: ProjectFile = { format: 'polis', version: 1, savedAt: '', parcel: { id, at: [0, 0] }, drawing: null, brief: null, streetWidthM: null };
      return { raw: rawOf(id, p?.project ?? empty, open, list), missing };
    });
  }
  async function replaceBy(prepare: () => Promise<{ raw: Raw; missing: string[] }>): Promise<string[]> {
    const d = parcel();
    const { id } = d.parcel;
    const before = openOn(id)?.id;
    replacing = true;
    try {
      await host.closePages?.();
      // Saved while the workshop is still open: when the browser is full, it alone has the last drawing.
      let safe = signature(id);
      const notes = [await secure(id)];
      const { raw, missing } = await prepare();
      if (signature(id) !== safe) { safe = signature(id); notes.push(await secure(id)); }
      if (signature(id) !== safe || host.dossier() !== d) throw new Error('Le travail a changé pendant l’ouverture. Rien n’a été remplacé : réessayez.');
      const live = rawWork(id);
      await host.closeWorkshop();
      if (!replaceWork(id, raw)) {
        const open = openOn(id);
        // The browser was too full for the last drawing, or for a proposal: what it shows now is older than what was saved, and must not come over it.
        if (open && state.is === 'open' && Object.entries(live).some(([k, v]) => k !== `polis.open.${id}` && localStorage.getItem(k) !== v)) setOpen(id, { ...open, base: 0, mark: undefined });
        throw new Error(FULL);
      }
      choose(id);
      sent = '';
      notes.push(missing.length ? `Le fichier de ${quoted(missing)} n’a pas pu être repris : importez-le de nouveau.` : '');
      say({ open: openOn(id), savedAt: null, problem: [...new Set(notes)].filter(Boolean).join(' '), aside: false });
      await show(openOn(id)?.id !== before);
      return missing;
    } finally {
      replacing = false;
    }
  }
  const show = (other: boolean) => host.changed(other).catch((e: Error) => say({ problem: `Le projet est ouvert, mais l’écran n’a pas suivi : ${e.message} Rechargez la page.` }));

  /** After another list was put in place. */
  async function again(): Promise<void> {
    await refresh();
    const id = shownId();
    if (id !== undefined && mine(id) && hasWork(id)) await push('auto');
    await refresh();
  }

  const desk = {
    get state() { return state; },
    get status() { return status; },
    /** The working copy is being replaced: neither the workshop nor a rule may write in it. */
    get replacing() { return replacing; },
    refresh,
    who,
    setWho(name: string): void {
      sessionStorage.setItem(WHO, name.trim().slice(0, 60));
      const id = shownId();
      const open = id === undefined ? null : openOn(id);
      // Not while the question is open: what is here is still signed by the person before.
      if (id !== undefined && open && mine(id)) setOpen(id, { ...open, author: who() });
    },
    projects: on,
    nextName: () => nextName(parcel().parcel.id),
    /** Somebody has chosen, in this window, the project open on this parcel; or there is none and nothing was found here. */
    mine,
    /** What this browser holds on the parcel shown, for the question; null when there is nothing. */
    found(): { id: string | null; name: string; author: string; trashed: boolean } | null {
      const id = shownId();
      if (id === undefined) return null;
      const open = openOn(id);
      if (!open && !hasWork(id) && !foundChoices) return null;
      return { id: open?.id ?? null, name: open?.name || 'Travail sans nom', author: open?.author ?? '', trashed: !!listed(id).find((p) => p.id === open?.id)?.trashedAt };
    },

    /**
     * A parcel is about to be shown, by this window alone. True when somebody must first say whose project it is: there is
     * work or a project, in this browser or in the library, and nobody has chosen in this window. The library may be closed
     * or absent: the question is the same.
     */
    async arrive(id = parcel().parcel.id): Promise<boolean> {
      if (replacing) await last.catch(() => {});
      sent = '';
      say({ savedAt: null, problem: '', aside: false });
      await refresh(id);
      const broken = unread(id);
      if (broken.length) {
        await putAside(id);
        dropUnread(id);
        say({ problem: `Illisible dans ce navigateur : ${broken.join(', ')}. Tout a été mis de côté tel quel (« Projets », « Travail mis de côté »). Une version d’avant est peut-être dans la bibliothèque.` });
      }
      foundChoices = await kb.hasChoices(id);
      const open = openOn(id);
      const trashed = !!listed(id).find((p) => p.id === open?.id)?.trashedAt;
      // A parcel found empty was noted while it was shown; elsewhere since, anyone may have worked on it.
      sessionStorage.setItem(CHOSEN, marks().filter((k) => (k.includes('@') ? !trashed || k !== workKey(id) : k === id)).join('\n'));
      if (mine(id)) return false;
      if (!open && !hasWork(id) && !foundChoices && !listed(id).length) { choose(id); return false; }
      return true;
    },
    /** Someone goes on with what this browser holds on the parcel shown, confirmations included. */
    proceed: () => turn(async () => {
      const { id } = parcel().parcel;
      let failed = '';
      if (state.is === 'open') {
        // First what the person before left unsaved, under their name.
        if (hasWork(id)) await push('auto').catch((e: Error) => { failed = `Pas enregistré dans la bibliothèque : ${e.message}`; });
        const open = openOn(id);
        if (listed(id).find((p) => p.id === open?.id)?.trashedAt) await lib.trash(open!.id, false);
      }
      // A browser with no room left must not lock anyone out: the work then goes on without a name, unsigned.
      const open = openOn(id) ?? (await adopt(id).catch(() => null));
      if (open && !setOpen(id, { ...open, author: who(), own: undefined })) setOpen(id, { ...open, author: '', own: undefined });
      choose(id);
      await refresh();
      if (failed) say({ problem: failed });
      await show(false);
    }),
    /** Someone else sits down at this window: everything is asked again. */
    leave(): void {
      sessionStorage.removeItem(CHOSEN);
      sessionStorage.removeItem(WHO);
    },
    /** Something was confirmed on a parcel without a project: it gets one, so that it belongs to somebody. */
    begin: () => turn(async () => {
      const { id } = parcel().parcel;
      if (openOn(id) || !mine(id)) return;
      if (state.is === 'open') await push('auto');
      else say({ open: await adopt(id) });
    }),

    save: (kind: 'auto' | 'kept') => turn(() => push(kind)),
    /** Nothing when nothing moved, or when nobody has said whose project it is. Without a library, the work still gets its name. */
    async autosave(): Promise<void> {
      const d = host.dossier();
      const id = d?.parcel.id;
      if (!d || id === undefined || waiting || !mine(id) || !hasWork(id) || signature(id) === sent) return;
      // Taken now: the workshop may be closing.
      const work = { project: gather(d, host.brief()), now: signature(id) };
      await turn(async () => {
        // Down a moment ago: it may be back.
        if (state.is === 'down') await refresh();
        // Its name first: another parcel is perhaps about to be shown.
        if (!openOn(id)) await adopt(id).then((open) => { if (host.dossier() === d) say({ open }); });
        if (state.is === 'open') await push('auto', d, work);
      }).catch((e: Error) => say({ problem: `Pas enregistré dans la bibliothèque : ${e.message}` }));
    },

    startNew: (name: string) => turn(() => put(null, { id: uuid(), name: name.trim() || desk.nextName(), author: who(), base: null })),

    /** A project of the library, on the parcel shown. `n`: an older version, or one saved beside: it then becomes the latest. */
    openListed: (p: Pick<ListedProject, 'id' | 'name' | 'head'>, n?: number) => turn(async () => {
      const id = parcel().parcel.id;
      const wanted = readProject(await lib.read(p.id, n));
      if (wanted.lost || wanted.project.partsDropped) throw new Error('Une partie de ce projet est illisible. Rien n’a été changé.');
      const here = openOn(id);
      // What is open here is saved first, and may itself have become the latest version.
      if (here?.id === p.id && hasWork(id)) await push('auto');
      const head = (await lib.versions(p.id)).find((v) => !v.side) ?? { n: p.head, mark: undefined };
      if (n === undefined && here?.id === p.id && openOn(id)?.base === head.n && mine(id)) return;
      const from = n === undefined ? readProject(await lib.read(p.id)) : wanted;
      const missing = await put({ ...from, file: lib.file }, { id: p.id, name: p.name, author: who(), base: head.n, mark: head.mark });
      const odd = oddProposals(from);
      if (n === undefined) return void (odd && say({ problem: [status.problem, odd].filter(Boolean).join(' ') }));
      await push('kept');
      // The person has looked at the versions and chosen: those left beside stay in the list, and ask nothing more.
      for (const v of await lib.versions(p.id)) if (v.side) await lib.settle(p.id, v.n);
      say({ aside: false, ...(missing.length ? {} : { problem: odd }) });
    }),

    /**
     * A .polis file, on its parcel, already shown. Returns what to tell. It becomes a project of its own, even when the library
     * has the same: that one may be somebody else's, with their confirmations (the same exercise given to a whole class).
     */
    openFile: (p: OpenedProject, name: string) => turn(async (): Promise<string> => {
      const { id } = parcel().parcel;
      const taken = new Set(listed(id).map((x) => x.name));
      let called = name;
      for (let i = 2; taken.has(called); i++) called = `${name} (${i})`;
      const missing = await put(p, { id: uuid(), name: called, author: who(), base: null });
      const { problem } = status;
      if (state.is === 'open') {
        await push('kept').catch((e: Error) => { throw new Error(`Le projet est ouvert, mais pas encore dans la bibliothèque : ${e.message}`); });
        await refresh();
      }
      const { partsAside: kept = [], partsDropped } = p.project;
      return [
        problem,
        (missing.length > 0 || p.lost > 0) && 'Projet ouvert, mais une partie de ses modèles manque dans ce fichier.',
        kept.length > 0 && `Cette version de Polis ne peut pas lire : ${labels(kept)}. C’est gardé tel quel dans le projet.`,
        oddProposals(p),
        partsDropped && 'Une partie du fichier est abîmée : elle a été ignorée.',
      ].filter(Boolean).join(' ');
    }),
    asides: async () => { const id = host.dossier()?.parcel.id; return id === undefined ? [] : asides(id); },
    /** Work set aside comes back as it was; what is open is made safe first. */
    takeBack: (a: Aside) => turn(async () => {
      if (a.parcelId !== parcel().parcel.id) throw new Error('Ce travail est sur une autre parcelle.');
      const key = `${OPEN}${a.parcelId}`;
      let was: Open | null = null;
      try { was = JSON.parse(a.raw[key] ?? 'null') as Open | null; } catch { /* a project without a name */ }
      // Older than what the library may hold: it comes beside, not over. Signed by who takes it back.
      await replaceBy(async () => ({ raw: { ...a.raw, [key]: was && JSON.stringify({ ...was, author: who(), own: undefined, sent: undefined }) }, missing: [] }));
      await dropAside(a.key);
    }),

    rename: (id: string, name: string) => turn(async () => {
      await lib.rename(id, name);
      await refresh();
    }),
    /** The project open here is closed too: nobody finds it, or its confirmations, on the screen. */
    trash: (id: string, into: boolean) => turn(async () => {
      const at = shownId();
      const here = into && at !== undefined && openOn(at)?.id === id;
      await lib.trash(id, into);
      if (here) await put(null, null);
      await refresh();
    }),
    /** One project of the trash, for good, with what this browser kept of it. */
    remove: (p: Pick<ListedProject, 'id' | 'parcel'>) => turn(async () => {
      const open = openOn(p.parcel);
      if (open?.id === p.id && p.parcel === shownId()) throw new Error('Ce projet est ouvert ici : ouvrez-en un autre d’abord.');
      await lib.remove(p.id);
      const key = workKeyOf(p.parcel, p);
      if (open?.id === p.id) for (const k of Object.keys(rawWork(p.parcel))) localStorage.removeItem(k);
      localStorage.removeItem(`polis.saisie.${key}`);
      await kb.forget(key);
      for (const a of await asides(p.parcel)) if (a.raw[`${OPEN}${p.parcel}`]?.includes(p.id)) await dropAside(a.key);
      await refresh();
    }),
    /** A first name, taken off the library and this browser. */
    forgetName: (name: string) => turn(async () => {
      await lib.forget(name);
      for (const k of Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!)) {
        if (!k.startsWith(OPEN)) continue;
        const open = openOn(k.slice(OPEN.length));
        if (open?.author === name) setOpen(k.slice(OPEN.length), { ...open, author: '' });
      }
      if (who() === name) sessionStorage.removeItem(WHO);
      await refresh();
    }),
    /** The person has read that the library is another one. */
    acceptLibrary: async () => { if (state.is === 'open') keep(KNOWN, state.id); else localStorage.removeItem(KNOWN); say({ problem: '' }); await refresh(); },
    get lost() { return lost(); },
    /** The list of an earlier day. What is open here is saved in it again: a restore never costs the work on screen. */
    putBack: (name: string) => turn(async () => { await lib.putBack(name); await again(); }),
    /** The same, from a backup on another disk. Null: the person chose no folder. */
    takeBackup: () => turn(async () => {
      const taken = await lib.takeBackup();
      if (!taken) return null;
      // Another library, chosen on purpose: nothing to warn of.
      const now = await refresh();
      if (now.is === 'open') keep(KNOWN, now.id);
      await again();
      return taken;
    }),
    /** The library goes to another folder, or is shown where it is. Null: the person chose no folder. */
    move: (usual: boolean) => turn(async () => {
      const moved = await lib.move(usual);
      if (!moved) return null;
      const now = await refresh();
      if (now.is === 'open') keep(KNOWN, now.id);
      await again();
      return moved;
    }),
  };
  return desk;
}
export type Desk = ReturnType<typeof createDesk>;
