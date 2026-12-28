/** The projects dialog, its button in the rail, and short messages. What it does is in desk.ts. */

import './projects.css';
import { getSettings } from '../config';
import { deliberate } from '../ui/deliberate';
import { clear, el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { tool } from '../ui/shell';
import { parcelByNumber } from '../data/apicarto';
import { pointInside } from '../project/file';
import { workHere, type Found } from '../project/found';
import { library, type LastBackup, type ListedProject, type Old, type OldFound, type Place } from './client';
import type { Desk } from './desk';

export interface ProjectsHost {
  /** The parcel shown, or null. */
  parcelId(): string | null;
  /** Shows the parcel at this point; its id, or null. */
  goTo(lon: number, lat: number): Promise<string | null>;
  save(): Promise<void>;
  saveFile(): Promise<void>;
  chooseFile(): void;
  /** Someone else sits down: the page starts again, and asks. */
  leave(): Promise<void>;
}

const day = (iso: string) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
const many = (n: number, one: string) => `${n} ${one}${n > 1 ? 's' : ''}`;

/** `desk` is asked for: it is made after this. */
export function mountProjects(rail: HTMLElement, desk: () => Desk, host: ProjectsHost) {
  const toastBox = el('p', { class: 'pj-toast', role: 'status' });
  let fade = 0;
  const toast = (text: string, warn = false) => {
    clearTimeout(fade);
    toastBox.textContent = text;
    toastBox.classList.toggle('warn', warn);
    if (text) fade = window.setTimeout(() => { toastBox.textContent = ''; }, warn ? 12_000 : 5000);
  };
  const button = el('button', { class: 'rail-chat rail-projects', type: 'button', title: 'Projets', onclick: () => void show() });
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h7l2 3h9v10H3z" /></svg><span class="rail-label">Projets</span>';
  rail.append(button);

  document.body.append(toastBox);

  /** The question: nobody gets past it without an answer. */
  let asking = false;
  const body = el('div');
  const say = el('p', { class: 'vw-alert', role: 'alert', hidden: true });
  const doing = el('p', { class: 'srcline', role: 'status' });
  const box = el('dialog', { class: 'modal pj', 'aria-labelledby': 'pj-title' }, el('h2', { id: 'pj-title', tabindex: -1 }), say, doing, body);
  box.addEventListener('cancel', (e) => { if (asking || working) e.preventDefault(); });
  // Chrome lets a second Escape through.
  box.addEventListener('close', () => { if (asking) box.showModal(); });
  document.body.append(box);
  const fail = (text: string) => { say.textContent = text; say.hidden = !text; };
  let working = false;
  /** One action: the whole dialog waits, an error is said and leaves everything as it was. */
  async function run(work: () => Promise<unknown>, thenClose = false): Promise<void> {
    if (working) return;
    working = true;
    box.toggleAttribute('data-busy', true);
    body.inert = true;
    fail('');
    try {
      await work();
      if (thenClose) { asking = false; box.close(); }
    } catch (e) {
      fail((e as Error).message);
      // The parcel is shown but its project did not open: what is there is still somebody's.
      const id = host.parcelId();
      if (id !== null && !desk().mine(id)) asking = true;
    } finally {
      working = false;
      box.removeAttribute('data-busy');
      body.inert = false;
      doing.textContent = '';
    }
    if (box.open) {
      await fill();
      if (!box.contains(document.activeElement)) box.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true });
    }
    paint();
  }

  const act = (label: string, work: () => void, main = false) => el('button', { class: `btn${main ? ' primary' : ''}`, type: 'button', onclick: work }, label);
  /** Something that cannot be undone by the next click: a sleeve on the table must not do it. */
  const careful = (label: string, what: string, work: () => void) => deliberate(act(label, () => {}), what, work);
  const line = (title: string, detail: string, ...buttons: (HTMLElement | null)[]) => el('li', {}, el('div', {}, el('b', {}, title), el('br'), el('span', { class: 'srcline' }, detail)), ...buttons);

  async function open(p: ListedProject, n?: number): Promise<void> {
    const here = p.parcel === host.parcelId() ? p.parcel : await host.goTo(...p.at);
    if (here === null) throw new Error('La parcelle de ce projet n’a pas pu être chargée. Vérifiez la connexion internet. Rien n’a été changé.');
    await desk().openListed(p, n);
  }
  function row(p: ListedProject): HTMLElement {
    const mine = desk().status.open?.id === p.id && p.parcel === host.parcelId();
    const more = el('div', { style: 'flex-basis:100%' });
    const versions = async () => {
      if (more.firstChild) return clear(more);
      const list = await library.versions(p.id);
      more.append(el('ul', { class: 'pj-list' }, ...list.map((v) => line(
        `Version ${v.n}${v.n === list.find((x) => !x.side)?.n ? ' (la dernière)' : ''}`,
        [day(v.savedAt), v.author || 'sans prénom', v.kind === 'kept' ? 'enregistrée à la main' : 'automatique', v.side && 'enregistrée à côté de la dernière : à choisir'].filter(Boolean).join(' · '),
        act('Prendre cette version', () => void run(() => open(p, v.n), true))))));
    };
    return el('li', { class: asking ? '' : 'pj-card' }, asking ? null : groundOf(p.at), el('div', {}, el('b', {}, p.name), mine ? ' (ouvert)' : '', el('br'),
      el('span', { class: 'srcline' }, [p.author || 'sans prénom', day(p.savedAt), p.parcel !== host.parcelId() && p.parcel].filter(Boolean).join(' · ')),
      p.conflicts ? el('p', { class: 'missing' }, `${many(p.conflicts + 1, 'version')} faites en même temps : choisissez dans « Versions ».`) : null),
    act(asking ? 'Continuer ce projet' : 'Ouvrir', () => void run(() => open(p), true), asking && mine),
    act('Versions', () => void versions().catch((e: Error) => fail(e.message))),
    asking ? null : careful('Corbeille', `Mettre « ${p.name} » à la corbeille`, () => void run(() => desk().trash(p.id, true))),
    more);
  }

  /** Goes to the parcel, then goes on with what this browser holds there: with a library, it is saved in it. */
  async function resume(f: Found): Promise<void> {
    doing.textContent = 'Recherche de la parcelle au cadastre…';
    const p = await parcelByNumber(f.parcel);
    if (!p) throw new Error(`La parcelle ${f.parcel} n’est plus au cadastre sous ce numéro. Le travail reste dans ce navigateur.`);
    const here = await host.goTo(...pointInside(p.geometry));
    if (here !== f.parcel) throw new Error('La parcelle de ce travail n’a pas pu être chargée. Vérifiez la connexion internet. Rien n’a été changé.');
    await desk().proceed();
  }
  const local = (f: Found) => line(f.name, [f.author || 'sans prénom', f.parcel, f.what].join(' · '), act('Continuer', () => void run(() => resume(f), true)));

  /** What this browser holds on the parcel, when it is not chosen yet: always there, with a library or without. */
  function found(): HTMLElement | null {
    const f = desk().found();
    return f && el('ul', { class: 'pj-list' }, line(f.name, [f.author || 'sans prénom', f.trashed ? 'à la corbeille : continuer l’en sort' : 'ouvert dans ce navigateur'].join(' · '),
      act('Continuer ce projet', () => void run(() => desk().proceed(), true), true)));
  }

  /** What the last backup or its return gave, said in its own place: a short message would be hidden behind this dialog. */
  let told = '';
  const backUp = (again: boolean) => void run(async () => {
    told = '';
    doing.textContent = again ? 'Sauvegarde en cours…' : 'Choisissez un dossier dans la fenêtre qui s’ouvre. La copie suit, et peut durer plusieurs minutes.';
    const b = await library.backup(again);
    if (b) told = `Sauvegarde terminée et relue. ${b.missing ? `Sans ${many(b.missing, 'fichier')} de la bibliothèque : absent ou abîmé, à importer de nouveau.` : ''}`;
  });
  function backupPart(can: boolean, last: LastBackup | null): HTMLElement {
    return more('Sauvegarder sur un autre disque', !!told,
      el('p', { class: 'srcline' }, 'Copie tous les projets et leurs fichiers dans un dossier : une clé USB, un autre disque. Les règles confirmées n’y sont pas, elles restent à la personne qui les a confirmées. Les prénoms y sont, et un projet supprimé ensuite y reste jusqu’à la sauvegarde suivante.'),
      last ? el('p', { class: 'srcline' }, `Dernière sauvegarde : ${day(last.at)}, dans ${last.to}.`) : el('p', { class: 'srcline' }, 'Aucune sauvegarde faite depuis cet ordinateur.'),
      last?.sameDisk ? el('p', { class: 'missing' }, 'Ce dossier est sur le même disque que la bibliothèque : si ce disque casse, tout est perdu. Choisissez une clé USB ou un autre disque.') : null,
      told ? el('p', { role: 'status' }, told) : null,
      can ? el('div', { class: 'actions' },
        act(last ? 'Choisir un autre dossier…' : 'Choisir un dossier et sauvegarder…', () => backUp(false), !last),
        last ? act('Sauvegarder au même endroit', () => backUp(true), true) : null,
        careful('Reprendre une sauvegarde…', 'Choisir une sauvegarde à reprendre', () => {
          if (!confirm('Reprendre une sauvegarde ? Ses projets prennent la place de tous ceux de cet ordinateur. Le travail ouvert ici est gardé, et la liste actuelle est mise de côté dans « Revenir à un jour précédent ».')) return;
          void run(async () => {
            told = '';
            doing.textContent = 'Choisissez le dossier de la sauvegarde. La copie suit, et peut durer plusieurs minutes.';
            const t = await desk().takeBackup();
            if (t) told = `Sauvegarde reprise. ${t.missing ? `${many(t.missing, 'fichier')} n’y ${t.missing > 1 ? 'étaient' : 'était'} pas : importez de nouveau les modèles concernés.` : ''} Pour la prochaine sauvegarde, choisissez un nouveau dossier.`;
          });
        })) : el('p', { class: 'srcline' }, NO_WINDOW));
  }

  /** The same, for the folder and for the search. */
  let placed = '';
  let old: OldFound | null = null;
  let oldTold = '';
  const NO_WINDOW = 'Choisir un dossier n’est possible que dans l’application Polis installée, ou sous Windows.';
  const move = (usual: boolean) => void run(async () => {
    placed = '';
    if (!usual) doing.textContent = 'Choisissez un dossier dans la fenêtre qui s’ouvre. Elle peut être derrière le navigateur. La copie suit, et peut durer plusieurs minutes.';
    const m = await desk().move(usual);
    if (!m) return;
    placed = m.before ? `Les projets sont maintenant dans ${m.dir}. Tout a été copié et relu. L’ancien dossier n’a pas été touché : ${m.before}. ${m.damaged ? `${many(m.damaged, 'fichier')} ${m.damaged > 1 ? 'étaient déjà abîmés : ils restent' : 'était déjà abîmé : il reste'} dans l’ancien dossier, gardez-le.` : 'Vous pourrez l’effacer vous-même.'}${m.missing ? ` Sans ${many(m.missing, 'fichier')} qui manquait déjà.` : ''}` : `Polis utilise les projets de ce dossier : ${m.dir}.${usual ? ' Pour la prochaine sauvegarde, choisissez un nouveau dossier.' : ''}`;
  });
  function placePart(p: Place, down: boolean): HTMLElement {
    return more('Où sont rangés les projets', down || !!placed,
      el('p', { class: 'pj-path' }, p.dir ?? 'Le choix du dossier est illisible.'),
      placed ? el('p', { role: 'status' }, placed) : null,
      el('p', { class: 'srcline' }, down ? 'Branchez le disque de ce dossier et rouvrez cette fenêtre, ou montrez où il est maintenant.'
        : 'Choisissez un disque de cet ordinateur : ni le réseau, ni un dossier synchronisé en ligne (OneDrive, Dropbox…). Les règles confirmées restent dans ce navigateur. Ce dossier ne remplace pas une sauvegarde sur un autre disque.'),
      el('div', { class: 'actions' },
        p.can ? act(down ? 'Montrer le dossier…' : 'Changer de dossier…', () => move(false)) : null,
        down && !p.usual ? careful('Revenir au dossier habituel', 'Revenir au dossier habituel', () => { if (confirm('Revenir au dossier habituel de Polis ? Il est comme vous l’aviez quitté : les projets faits depuis restent dans l’autre dossier.')) move(true); }) : null),
      p.can ? null : el('p', { class: 'srcline' }, NO_WINDOW));
  }
  const search = (inFolder: boolean) => void run(async () => {
    oldTold = '';
    doing.textContent = inFolder ? 'Choisissez où chercher dans la fenêtre qui s’ouvre. Elle peut être derrière le navigateur.' : 'Recherche d’anciens projets…';
    old = (await library.old(inFolder)) ?? old;
  });
  const take = (list: Old[]) => void run(async () => {
    let [done, missing, unreadable] = [0, 0, 0];
    const older: string[] = [];
    const failed: string[] = [];
    for (const o of list) {
      doing.textContent = `Reprise des projets… ${done + failed.length + 1} sur ${list.length}`;
      try {
        const t = await library.takeOld(o.key);
        missing += t.missing;
        unreadable += t.unreadable;
        if (t.older) older.push(`« ${t.name} »`);
        done++;
        if (old) old = { ...old, projects: old.projects.filter((x) => x !== o), known: old.known + 1 };
      } catch (e) {
        failed.push(`« ${o.name} » : ${(e as Error).message}`);
      }
    }
    oldTold = [done && `${many(done, 'projet')} repris dans la bibliothèque.`, missing && `${many(missing, 'fichier')} de modèle ${missing > 1 ? 'manquaient' : 'manquait'} : à importer de nouveau.`, unreadable && `${many(unreadable, 'version')} illisible${unreadable > 1 ? 's, laissées' : ', laissée'} de côté.`, older.length && `Dernière version illisible, la précédente s’ouvre : ${older.join(', ')}.`, failed.length && `Pas repris : ${failed.join(' ')}`].filter(Boolean).join(' ');
  });
  const FROM = { library: 'bibliothèque', copy: 'copie d’un jour précédent', file: 'fichier .polis' };
  function oldPart(can: boolean): HTMLElement {
    return more('Retrouver d’anciens projets', !!old,
      el('p', { class: 'srcline' }, 'Cherche les bibliothèques et les fichiers .polis de cet ordinateur : Bureau, Documents, Téléchargements et anciens dossiers de Polis. Rien n’est effacé ni remplacé. Le travail resté dans un autre navigateur ne se voit pas d’ici : ouvrez Polis dans ce navigateur.'),
      oldTold ? el('p', { role: 'status' }, oldTold) : null,
      old ? el('p', { role: 'status' }, [old.projects.length ? `${many(old.projects.length, 'projet')} à reprendre.` : 'Aucun autre projet à reprendre.', old.known && `Déjà dans la bibliothèque : ${old.known}.`, old.twice && `Retrouvés aussi ailleurs : ${old.twice}.`, old.cut && 'La recherche a été arrêtée avant la fin : cherchez dans un dossier précis.'].filter(Boolean).join(' ')) : null,
      old?.projects.length ? el('ul', { class: 'pj-list' }, ...old.projects.map((o) => line(o.name, [o.parcel, day(o.savedAt), FROM[o.kind], o.versions > 1 && many(o.versions, 'version'), o.files && `apporte ${many(o.files, 'fichier')} qui ${o.files > 1 ? 'manquent' : 'manque'}`, o.unreadable && `${many(o.unreadable, 'version')} illisible${o.unreadable > 1 ? 's, laissées' : ', laissée'} de côté`, o.beside && 'autre état d’un projet déjà là : il viendra à côté', o.from].filter(Boolean).join(' · '), act('Reprendre', () => take([o]))))) : null,
      old?.unread.length ? el('details', {}, el('summary', {}, `Illisibles (${old.unread.length})`), el('ul', { class: 'pj-list' }, ...old.unread.map((u) => line(u.from, u.why)))) : null,
      el('div', { class: 'actions' },
        old && old.projects.length > 1 ? act('Tout reprendre', () => take(old!.projects), true) : null,
        act(old ? 'Chercher de nouveau' : 'Chercher sur cet ordinateur', () => search(false), !old),
        can ? act('Chercher dans un dossier…', () => search(true)) : null));
  }

  const more = (title: string, open: boolean, ...inside: (HTMLElement | null)[]) => el('details', { open }, el('summary', {}, title), ...inside);

  /** The ground around the parcel: one tile of the plan, and a dot where the project is. */
  function groundOf([lon, lat]: [number, number]): HTMLElement {
    const z = 17;
    const x = ((lon + 180) / 360) * 2 ** z;
    const r = (lat * Math.PI) / 180;
    const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z;
    const [fx, fy] = [x % 1, y % 1];
    const shape = 16 / 8; // of .pj-ground
    const up = Math.min(Math.max(fy * shape - 0.5, 0), shape - 1);
    const src = getSettings().basemapPlan.replace('{z}', String(z)).replace('{x}', String(Math.floor(x))).replace('{y}', String(Math.floor(y)));
    return el('div', { class: 'pj-ground', 'aria-hidden': 'true' },
      el('img', { src, alt: '', loading: 'lazy', style: `top:${-up * 100}%`, onerror: (e) => (e.target as HTMLElement).remove() }),
      el('i', { style: `left:${fx * 100}%;top:${(fy * shape - up) * 100}%` }));
  }

  /** Part shown on the page, when it is not the question « whose project ». */
  let section = '';
  const plain = (d: Element) => d.querySelector('summary')!.textContent!.replace(/ \(\d+\)$/, '');
  function lay(alerts: (HTMLElement | null)[], projects: HTMLElement, side: (HTMLElement | null)[], folds: HTMLElement[]): void {
    const parts = [projects, ...folds];
    const names = ['Projets', ...folds.map(plain)];
    if (!names.includes(section)) section = 'Projets';
    const pick = (name: string) => {
      section = name;
      parts.forEach((p, i) => { p.hidden = names[i] !== name; if (p instanceof HTMLDetailsElement) p.open = true; });
      nav.querySelectorAll('.it').forEach((b, i) => { if (names[i] === name) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    };
    const nav = el('nav', { class: 'pj-nav list-scroll', 'aria-label': 'Projets et bibliothèque' }, ...names.map((name, i) => el('button', { class: 'it', type: 'button', onclick: () => pick(name) },
      el('span', {}, name), el('span', { class: 'n' }, i ? /\((\d+)\)$/.exec(folds[i - 1].querySelector('summary')!.textContent!)?.[1] ?? '' : String(projects.querySelectorAll('.pj-card').length)))));
    folds.forEach((f) => f.querySelector('summary')!.addEventListener('click', (e) => e.preventDefault()));
    body.replaceChildren(nav, el('div', { class: 'pj-main list-scroll' }, ...alerts, ...parts), el('div', { class: 'pj-side list-scroll' }, ...side));
    pick(section);
  }

  async function fill(): Promise<void> {
    const d = desk();
    const state = await d.refresh();
    const id = host.parcelId();
    const closed = state.is === 'none' || asking;
    const [aside, copies, backups, place] = await Promise.all([d.asides().catch(() => []), closed ? [] : library.copies().catch(() => []), closed ? null : library.backups().catch(() => null), closed ? null : library.place().catch(() => null)]);
    const { open: now } = d.status;
    box.querySelector('h2')!.textContent = asking ? 'À qui est ce projet ?' : 'Projets';

    const who = el('input', { class: 'inp', id: 'pj-who', list: 'pj-names', autocomplete: 'off', maxlength: 60, value: d.who(), oninput: () => d.setWho(who.value) });
    const names = state.is === 'open' ? state.names : [];
    const called = el('input', { class: 'inp', id: 'pj-new', autocomplete: 'off', maxlength: 120, placeholder: id === null ? '' : d.nextName() });
    const renamed = now && el('input', { class: 'inp', id: 'pj-name', autocomplete: 'off', maxlength: 120, value: now.name, onchange: () => void run(() => d.rename(now.id, renamed!.value)) });
    const mine = asking ? d.found()?.id : undefined;
    const here = id === null ? [] : d.projects(id).filter((p) => p.id !== mine);
    const all = state.is === 'open' ? state.projects : [];
    const others = all.filter((p) => p.parcel !== id && !p.trashedAt);
    // The library's projects are listed above: here, only what it does not hold.
    const loose = asking ? [] : workHere().filter((f) => f.parcel !== id && !all.some((p) => p.id === f.project));
    const thrown = all.filter((p) => p.trashedAt && (!asking || (p.parcel === id && p.id !== mine)));
    const head: (HTMLElement | null)[] = [
      asking ? el('p', { class: 'hint' }, 'Cette parcelle a déjà du travail sur cet ordinateur. Continuez-le, avec les règles déjà confirmées, ou commencez le vôtre : rien n’est effacé.') : null,
      d.lost ? el('div', {}, el('p', { class: 'vw-alert' }, d.lost), act('J’ai compris', () => void run(() => d.acceptLibrary()))) : null,
      state.is === 'down' ? el('p', { class: 'vw-alert' }, `${state.why} Votre dessin continue de s’enregistrer dans ce navigateur. Pour le mettre à l’abri, enregistrez un fichier .polis.`) : null,
      state.is === 'none' ? el('p', { class: 'hint' }, 'Ce Polis n’a pas de bibliothèque : votre travail reste dans ce navigateur. Enregistrez-le en fichier .polis.') : null,
      state.is === 'open' && state.trouble ? el('p', { class: 'vw-alert' }, state.trouble) : null,
      state.is === 'open' && state.damaged.length ? el('p', { class: 'vw-alert' }, `${many(state.damaged.length, 'fichier')} de la bibliothèque ${state.damaged.length > 1 ? 'sont abîmés ou absents' : 'est abîmé ou absent'}. Importez de nouveau les modèles concernés.`) : null,
    ];
    const person: (HTMLElement | null)[] = [
      state.is === 'none' ? null : el('div', { class: 'field' }, el('label', { for: 'pj-who' }, 'Votre prénom'), who, el('datalist', { id: 'pj-names' }, ...names.map((value) => el('option', { value }))),
        el('p', { class: 'srcline' }, 'Facultatif. Il est écrit à côté de chaque version, pour savoir qui a fait quoi.')),
      state.is === 'open' && !asking ? el('p', { class: 'srcline' }, 'Tous ceux qui utilisent cet ordinateur voient ces projets et peuvent les ouvrir. Une version ne contient jamais les confirmations de règles.') : null,
    ];
    const current: (HTMLElement | null)[] = [
      asking || id === null ? null : el('div', {},
        renamed && state.is === 'open' ? el('div', { class: 'field' }, el('label', { for: 'pj-name' }, 'Projet ouvert'), renamed) : null,
        d.status.savedAt ? el('p', { class: 'srcline' }, `Enregistré dans la bibliothèque à ${hour(d.status.savedAt)}.`) : null,
        d.status.problem && state.is === 'open' ? el('p', { class: 'vw-alert' }, d.status.problem) : null,
        el('div', { class: 'actions' },
          state.is === 'open' ? act('Enregistrer', () => void run(host.save), true) : null,
          act('Enregistrer un fichier .polis', () => void run(host.saveFile)))),
    ];
    const theirs: (HTMLElement | null)[] = [
      asking ? found() : null,
      here.length ? el('p', { class: 'eyebrow' }, asking ? 'Dans la bibliothèque' : 'Sur cette parcelle') : null,
      here.length ? el('ul', { class: 'pj-list' }, ...here.map(row)) : null,
    ];
    const fresh: (HTMLElement | null)[] = [
      id !== null && (asking || here.length || now) ? el('div', { class: 'field' }, el('label', { for: 'pj-new' }, asking ? 'Ou commencer le vôtre' : 'Commencer un nouveau projet sur cette parcelle'), called,
        el('div', { class: 'actions' }, act(asking ? 'Commencer le vôtre' : 'Commencer', () => void run(() => d.startNew(called.value), true)))) : null,
    ];
    const folds = [
      !loose.length ? null : more(`Dans ce navigateur seulement (${loose.length})`, true, el('p', { class: 'srcline' }, 'Travail gardé par ce navigateur, sur cet ordinateur. Continuez-le pour le ranger dans la bibliothèque.'), el('ul', { class: 'pj-list' }, ...loose.map(local))),
      asking || !aside.length ? null : more(`Travail mis de côté (${aside.length})`, false, el('ul', { class: 'pj-list' }, ...aside.map((a) => line(a.name, day(a.at), act('Reprendre', () => void run(() => d.takeBack(a), true)))))),
      !thrown.length ? null : more(`Corbeille (${thrown.length})`, false, el('p', { class: 'srcline' }, 'Un projet y reste 90 jours. Supprimé définitivement, il reste encore 14 jours dans les copies de chaque jour.'), el('ul', { class: 'pj-list' }, ...thrown.map((p) => line(p.name, [p.author || 'sans prénom', day(p.savedAt)].join(' · '), act('Remettre', () => void run(() => d.trash(p.id, false))),
        asking ? null : careful('Supprimer définitivement', `Supprimer définitivement « ${p.name} »`, () => {
          if (confirm(`Supprimer définitivement « ${p.name} », toutes ses versions et ses règles confirmées ? Personne ne pourra le reprendre depuis cette liste.`)) void run(() => d.remove(p));
        }))))),
      asking || !names.length ? null : more(`Prénoms (${names.length})`, false, el('p', { class: 'srcline' }, 'Effacer un prénom ne change pas le travail. Il reste 14 jours au plus dans les copies de chaque jour.'), el('ul', { class: 'pj-list' }, ...names.map((n) => line(n, 'écrit à côté de ses versions',
        careful('Effacer ce prénom', `Effacer le prénom « ${n} » de la bibliothèque`, () => { if (confirm(`Effacer « ${n} » de tous les projets ?`)) void run(() => d.forgetName(n)); }))))),
      place && state.is === 'open' ? oldPart(place.can) : null,
      place && placePart(place, state.is === 'down'),
      backups && backupPart(backups.can, backups.last),
      !copies.length ? null : more('Revenir à un jour précédent', state.is === 'down', el('p', { class: 'srcline' }, 'Une copie de la liste des projets est faite chaque jour, sur cet ordinateur. Les règles confirmées n’y sont pas : elles restent dans ce navigateur. Revenir à une copie change tous les projets ; la liste actuelle est mise de côté et peut revenir de la même façon.'),
        el('ul', { class: 'pj-list' }, ...copies.map((c) => line(new Date(`${c.day}T12:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + (c.aside ? ' (mise de côté)' : ''),
          c.projects === null ? 'copie illisible' : many(c.projects, 'projet'),
          c.projects === null ? null : careful('Revenir à cette copie', 'Revenir à cette copie', () => {
            if (confirm('Revenir à cette copie ? Tous les projets reviennent à ce jour. Le travail ouvert ici est gardé, et la liste actuelle est mise de côté.')) void run(() => d.putBack(c.name));
          }))))),
    ].filter((x) => x !== null) as HTMLElement[];
    if (asking) return body.replaceChildren(...[...head, ...person, ...theirs, ...fresh, ...folds].filter((x) => x !== null));
    const projects = el('section', {},
      el('h2', {}, 'Nouveau terrain'),
      el('button', { class: 'inp pj-search', type: 'button', onclick: () => document.getElementById('search-input')?.focus() }, 'Chercher une adresse, en haut (Ctrl K)'),
      el('h2', {}, 'Reprendre un projet'),
      here.length || others.length ? el('ul', { class: 'pj-cards' }, ...here.map(row), ...others.map(row))
        : el('p', { class: 'pj-none' }, loose.length ? 'Aucun projet dans la bibliothèque. Du travail existe dans ce navigateur : voir à gauche.' : 'Aucun projet sur cet ordinateur. Cherchez une adresse pour commencer, ou ouvrez un fichier .polis.'));
    lay(head, projects, [...(id === null ? [] : [el('h2', {}, id)]), ...current, ...fresh, ...person,
      el('div', { class: 'actions' }, act('Changer de personne', () => void run(host.leave)))], folds);
  }

  async function show(): Promise<void> {
    fail('');
    told = placed = oldTold = '';
    old = null;
    await fill();
    // The question holds the whole window; the page leaves the steps and the assistant in reach.
    if (box.open && box.classList.contains('page') === asking) box.close();
    box.classList.toggle('page', !asking);
    if (!asking) openPage(box, '.rail-projects');
    else if (!box.open) box.showModal();
  }
  box.prepend(pageHead('pj-page', 'Projets', () => { if (!working) box.close(); }, tool('Ouvrir un fichier .polis…', 'M3 6h7l2 3h9v10H3z', () => { box.close(); host.chooseFile(); })));
  /** The mark in the rail. */
  function paint(): void {
    const id = host.parcelId();
    // Answered another way: a file was opened.
    if (asking && !working && (id === null || desk().mine(id))) { asking = false; if (box.open) box.close(); }
    const { open, problem, aside } = desk().status;
    button.classList.toggle('warn', !!problem || aside);
    button.querySelector('.rail-label')!.textContent = problem || aside ? 'Projets !' : 'Projets';
    button.title = [open ? `Projet « ${open.name} »` : 'Projets', problem].filter(Boolean).join('. ');
  }

  return {
    toast, paint, show,
    /** The page leaves the place to the parcel just asked for. */
    leave(): void { if (box.open && !asking && !working) box.close(); },
    /** What is being done, in the dialog when it is open. */
    busy(text: string): void {
      if (box.open) doing.textContent = text;
      else if (text) toast(text);
    },
    ask(): Promise<void> {
      asking = true;
      return show().catch((e: Error) => { asking = false; toast(e.message, true); });
    },
  };
}
