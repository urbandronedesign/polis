/**
 * Joined files as the person sees them: the button, drop and paste, the tray above the bar, the page opened
 * by a reference. What is read, sent and checked is decided in files/ and guard.ts, without any of this.
 * Every word of a document is written as text: none of it ever becomes a tag of this page.
 */

import './attach.css';
import { el } from '../ui/dom';
import { FILE_REF, type Checked } from './guard';
import { canSee } from './llm';
import type { Conversation, Joined } from './loop';
import { notSent } from './files/last';
import { MOST_OPENED, overLimit, type FolderAccess } from './files/folder';
import { ACCEPT, FORMATS, LIMITS, plainName, Refused } from './files/kinds';
import { linked, pathsIn, type Folder, type Place, type Shown } from './linked';
import { ofUnit, type Ability, type ChatFile } from './files/model';
import { partsOf, planFiles, type Plan } from './files/plan';
import { abilityOf, filesGo, learnSees, providerOf, testAgain, wasTested, type Choice } from './providers';

const PATHS = {
  clip: 'M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8-8',
  close: 'M6 6l12 12M18 6L6 18', doc: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6', folder: 'M3 6h6l2 2h10v11H3z', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
};
const icon = (name: keyof typeof PATHS) => {
  const box = el('span', { class: 'chat-icon', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 24 24"><path d="${PATHS[name]}"/></svg>`; // the fixed drawings above
  return box;
};
const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} ko` : `${(n / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`);
const TYPES: Record<string, string> = { 'application/pdf': 'PDF', 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/webp': 'WebP', 'image/heic': 'HEIC', 'text/markdown': 'Markdown', 'text/csv': 'CSV', 'application/json': 'JSON', 'text/plain': 'Texte' };
const about = (f: ChatFile) => [TYPES[f.media] ?? 'Word', size(f.size), f.type === 'image' ? '' : `${f.pages.length} ${ofUnit(f, f.pages.length > 1)}`].filter(Boolean).join(' · ');

interface Row { key: number; name: string; size: number; state: 'reading' | 'ready' | 'refused'; doing: string; file?: ChatFile; stop: AbortController }

export interface AttachOptions {
  /** What a drop or a paste must land on. */
  root: HTMLElement;
  conversation(): Conversation;
  /** The one written in the bar: the line above « Envoyer » must say the same. */
  choice(): Choice | null;
  /** Characters already taken by the rules, the tools and the history. */
  weight(): Promise<number>;
  /** Files arrived: the bar opens. */
  open(): void;
  /** For screen readers. */
  say(text: string): void;
  /** A question to the person, in the conversation. */
  card(node: HTMLElement): void;
  pickModel(): void;
  /** Opens a menu above `from`; `shut` closes it. */
  menu(from: HTMLElement, label: string, ...content: (Node | null)[]): void;
  shut(): void;
  /** Which project a folder is linked to. */
  place(): Place;
  /** A Polis shared in the lab: its files are those of another computer. */
  lab(): boolean;
}
export interface Ready { joined: Joined; ability: Ability; plan: Plan }

export function createAttach(o: AttachOptions) {
  let rows: Row[] = [];
  let next = 1;
  /** Next « PJ » number: given once a file is accepted. */
  let number = 1;
  let plan: Plan | null = null;
  let turn = 0;
  /** A question is being prepared: what leaves is what is shown now. */
  let locked = false;

  const linkedBox = el('div', { class: 'cf-folder', hidden: true });
  /** Why a path did not open: beside the folder, which stays linked. */
  const trouble = el('div', { class: 'cf-folder', hidden: true });
  const list = el('ul', { class: 'cf-list' });
  const where = el('p', { class: 'cf-where' });
  const kept = el('p', { class: 'cf-kept' }, 'Les fichiers restent dans cette conversation, le temps qu’elle est ouverte. Ils ne sont pas dans le fichier .polis. Un document joint n’est jamais lu comme le PLU officiel.');
  const tray = el('section', { class: 'cf-tray', 'aria-label': 'Fichiers à envoyer avec la question', hidden: true }, linkedBox, trouble, list, where, kept);
  const picker = el('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, tabindex: -1, 'aria-hidden': 'true', onchange: () => { add([...(picker.files ?? [])]); picker.value = ''; } });
  const button = el('button', { class: 'btn cf-add', type: 'button', 'aria-label': 'Joindre des fichiers', title: `Joindre des fichiers : ${FORMATS}. Vous pouvez aussi les déposer ici, coller une image ou un chemin.`, onclick: () => (o.lab() ? picker.click() : openAdd()) }, icon('clip'));
  const veil = el('div', { class: 'cf-veil', hidden: true }, el('p', {}, 'Déposez les fichiers ici pour l’assistant'));
  o.root.append(picker, veil);

  const files = () => rows.flatMap((r) => (r.file ? [r.file] : []));
  const reading = () => rows.some((r) => r.state === 'reading');

  // --- adding -----------------------------------------------------------------

  let queue: Promise<unknown> = Promise.resolve();
  function add(given: File[]): void {
    if (!given.length) return;
    o.open();
    if (locked) return o.say(where.textContent = 'La question se prépare. Attendez son envoi, ou annulez, puis joignez ce fichier.');
    for (const f of given) {
      const row: Row = { key: next++, name: plainName(f.name), size: f.size, state: 'reading', doing: 'en attente', stop: new AbortController() };
      const all = [...rows.filter((r) => r.state !== 'refused'), ...o.conversation().files.filter((x) => !taken.has(x))];
      const refuse = (why: string) => { row.state = 'refused'; row.doing = why; };
      if (all.length >= LIMITS.files) refuse(`${LIMITS.files} fichiers au plus par conversation. Retirez-en un, ou commencez une nouvelle conversation.`);
      else if (all.reduce((n, r) => n + r.size, f.size) > LIMITS.totalBytes) refuse(`Plus de ${LIMITS.totalBytes / 1e6} Mo de fichiers au total dans la conversation.`);
      rows.push(row);
      // One after the other: two large documents opened together could fill the memory.
      if (row.state === 'reading') queue = queue.then(() => read(f, row));
    }
    const no = rows.filter((r) => r.state === 'refused');
    o.say(no.length ? `Refusé : ${no.map((r) => `${r.name}, ${r.doing}`).join('. ')}` : `${given.length > 1 ? `${given.length} fichiers ajoutés` : 'Fichier ajouté'}, lecture en cours.`);
    void refresh();
  }
  async function read(f: File, row: Row): Promise<void> {
    if (!rows.includes(row)) return;
    row.doing = 'lecture…';
    draw();
    try {
      // pdf.js is heavy: only when a file is joined.
      const { readFile } = await import('./files/read');
      const file = await readFile(f, 0, (doing) => { row.doing = doing; draw(); }, row.stop.signal);
      if (!rows.includes(row)) return void file.close?.();
      const twin = [...files(), ...o.conversation().files].find((x) => x.size === file.size && (x.sha256 ? x.sha256 === file.sha256 : x.name === file.name));
      if (twin) {
        file.close?.();
        throw new Refused(`Déjà joint : PJ${twin.n}.`);
      }
      file.n = number++;
      Object.assign(row, { file, state: 'ready', doing: '' });
      o.say(`${file.name} : prêt. ${file.notes.join(' ')}`);
    } catch (e) {
      if (row.stop.signal.aborted) return;
      if (!(e instanceof Refused)) console.error('Fichier joint', (e as Error).name);
      Object.assign(row, { state: 'refused', doing: e instanceof Refused ? e.message : 'Ce fichier n’a pas pu être lu.' });
      o.say(`${row.name} refusé : ${row.doing}`);
    }
    void refresh();
  }
  function remove(row: Row): void {
    if (locked) return;
    row.stop.abort();
    row.file?.close?.();
    const at = rows.indexOf(row);
    rows = rows.filter((r) => r !== row);
    o.say(`${row.name} retiré.`);
    void refresh();
    ([...list.querySelectorAll<HTMLElement>('.cf-remove')][Math.min(at, rows.length - 1)] ?? button).focus();
  }

  // --- by its path: a file, a folder ---------------------------------------------

  let folder: Folder | null = null;
  let lost: Shown['lost'] | null = null;
  let offer: Shown['offer'] | null = null;
  /** The system can ask for a folder itself: in the Polis app, or on Windows. */
  let can = false;
  /** Where `folder` was linked: another project has its own. */
  let home: Place | null = null;
  let listed = false;
  /** Read by the model, by number in the list: kept for the conversation. */
  let opened = new Map<string, Promise<ChatFile>>();
  /** « folder → destination », agreed by the person since Polis was opened. */
  const mayLeave = new Set<string>();
  /** From the folder: they have their own limit. */
  const taken = new WeakSet<ChatFile>();
  const keyOf = (p: Place) => JSON.stringify([p.project, p.parcel]);

  const isHere = () => !!home && keyOf(home) === keyOf(o.place());
  /** `at` null: not known, to be asked again before the next question. */
  function setFolder(next: Folder | null, at: Place | null): void {
    folder = next;
    lost = offer = null;
    trouble.hidden = true;
    home = at;
    listed = false;
  }
  /** What is linked to the project open now. */
  let looking = 0;
  async function look(): Promise<void> {
    if (o.lab()) return;
    const at = o.place();
    const mine = ++looking;
    const s = await linked.show(at).catch(() => null); // no such route: an older Polis
    if (mine !== looking) return;
    if (!s) {
      // Not the folder of another project, whatever the reason.
      if (!isHere()) setFolder(null, null);
      return draw();
    }
    // The same work, saved since: its folder follows. Any other project on this parcel is asked.
    if (s.offer && folder?.id === s.offer.id && home && !home.project && home.parcel === at.parcel) {
      home = null;
      await linked.keep(at).catch(() => {});
      return look();
    }
    setFolder(s.folder, at);
    can = s.can;
    lost = s.lost ?? null;
    offer = s.offer ?? null;
    draw();
  }
  /** Another parcel or project is on the screen: the tray must not keep showing the folder of the one before. */
  let seen = '';
  function moved(): void {
    const at = o.place();
    if (locked || seen === keyOf(at)) return;
    seen = keyOf(at);
    if (isHere()) return;
    if (home && home.parcel !== at.parcel) { setFolder(null, null); draw(); }
    void look();
  }
  /** Before a question: the project may have changed, or been saved, since. */
  async function sameFolder(): Promise<void> {
    if (!isHere()) await look();
  }
  function openAdd(): void {
    const path = el('input', { id: 'cf-path', class: 'inp', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'D:\\Projet\\plan.pdf' });
    const say = el('p', { class: 'srcline', role: 'status' });
    const go = async () => {
      if (!path.value.trim()) return path.focus();
      say.textContent = 'Ouverture…';
      const why = await addPaths([path.value]);
      if (why) say.textContent = why;
      else o.shut();
    };
    o.menu(button, 'Ajouter à la conversation',
      el('button', { class: 'chat-pick', type: 'button', onclick: () => { o.shut(); picker.click(); } }, el('span', { class: 'chat-pick-name' }, 'Joindre des fichiers…'), el('span', { class: 'chat-pick-note' }, 'PDF, image, Word, texte')),
      can ? el('button', { class: 'chat-pick', type: 'button', onclick: () => { o.shut(); void chooseFolder(); } }, el('span', { class: 'chat-pick-name' }, folder ? 'Lier un autre dossier…' : 'Lier un dossier…'), el('span', { class: 'chat-pick-note' }, 'L’assistant y ouvre les fichiers utiles, sans rien modifier')) : null,
      el('form', { class: 'cf-path', onsubmit: (e: Event) => { e.preventDefault(); void go(); } }, el('label', { for: 'cf-path' }, 'Ou le chemin d’un fichier ou d’un dossier'), path, el('button', { class: 'btn', type: 'submit' }, 'Ajouter'), say));
  }
  async function chooseFolder(): Promise<void> {
    const at = o.place();
    o.say('Choisissez le dossier dans la fenêtre qui s’ouvre.');
    try {
      const next = await linked.choose(at);
      if (next) took(next, at);
    } catch (e) {
      tell((e as Error).message);
    }
  }
  function took(next: Folder, at: Place): void {
    if (locked) {
      home = null; // the server has the new one: asked again before the next question
      return void tell(`La question se prépare avec le dossier d’avant. « ${next.name} » servira à la suivante.`);
    }
    setFolder(next, at);
    o.open();
    draw();
    o.say(`Dossier « ${next.name} » lié : ${count(next)}.`);
  }
  /** Shown in the tray even when nothing else is there. */
  function tell(why: string): void {
    trouble.replaceChildren(icon('folder'), el('div', { class: 'cf-words' }, el('span', { class: 'cf-state' }, why)), el('button', { class: 'btn', type: 'button', onclick: () => { trouble.hidden = true; draw(); button.focus(); } }, 'Fermer'));
    trouble.hidden = false;
    o.open();
    draw();
    o.say(why);
  }
  const count = (f: Folder) => (f.files.length ? `${f.files.length}${f.more ? ' premiers fichiers lisibles' : f.files.length > 1 ? ' fichiers lisibles' : ' fichier lisible'}` : 'aucun fichier lisible');
  /** Paths the person typed or pasted. Returns why one could not be opened. */
  async function addPaths(paths: string[]): Promise<string | null> {
    if (locked) return 'La question se prépare. Attendez son envoi, ou annulez.';
    trouble.hidden = true;
    const at = o.place();
    const why: string[] = [];
    for (const p of paths) {
      try {
        const got = await linked.path(p, at);
        if (got instanceof File) add([got]);
        else took(got, at);
      } catch (e) {
        why.push(`${paths.length > 1 ? `${plainName(p.replace(/"/g, ''))} : ` : ''}${(e as Error).message}`);
      }
    }
    return why.join(' ') || null;
  }
  /** The text is a path and nothing else: it is opened, not sent. */
  function takePath(text: string): boolean {
    const paths = o.lab() ? null : pathsIn(text);
    if (!paths) return false;
    void addPaths(paths).then((why) => { if (why) tell(why); });
    return true;
  }
  function drawFolder(): void {
    linkedBox.hidden = !folder && !lost && !offer;
    /** Where this one is linked, whatever is open when the button is pressed. */
    const at = home ?? o.place();
    const away = el('button', { class: 'btn', type: 'button', disabled: locked, onclick: () => {
      void linked.unlink(at).catch(() => {});
      const name = folder?.name;
      setFolder(null, at);
      draw();
      o.say(name ? `Dossier « ${name} » délié. Rien n’y a été changé.` : '');
      button.focus();
    } }, 'Délier');
    if (lost) return linkedBox.replaceChildren(icon('folder'), el('div', { class: 'cf-words' }, el('strong', {}, `Dossier « ${lost.name} »`), el('span', { class: 'cf-state' }, lost.why)), away);
    if (offer) return linkedBox.replaceChildren(icon('folder'), el('div', { class: 'cf-words' }, el('strong', {}, `Dossier « ${offer.name} »`), el('span', { class: 'cf-state' }, 'Lié à cette parcelle avant ce projet. Le lier à ce projet ?')),
      el('button', { class: 'btn', type: 'button', onclick: () => void linked.keep(at).then(look, (e: Error) => tell(e.message)) }, 'Lier'), el('button', { class: 'btn', type: 'button', onclick: () => { offer = null; draw(); button.focus(); } }, 'Non'));
    if (!folder) return linkedBox.replaceChildren();
    const f = folder;
    const all = el('button', { class: 'btn', type: 'button', 'aria-expanded': String(listed), onclick: () => { listed = !listed; draw(); linkedBox.querySelector<HTMLElement>('[aria-expanded]')?.focus(); } }, listed ? 'Masquer la liste' : 'Voir la liste');
    linkedBox.replaceChildren(icon('folder'),
      el('div', { class: 'cf-words' }, el('strong', { title: f.name }, `Dossier lié : ${f.name}`), el('span', {}, `${count(f)}, sous-dossiers compris. Lecture seule : l’assistant voit les noms, puis ouvre les fichiers utiles.`)),
      all, el('button', { class: 'btn', type: 'button', disabled: locked, onclick: () => void look().then(() => o.say(folder ? `Liste relue : ${count(folder)}.` : 'Dossier introuvable.')) }, 'Relire'), away,
      ...(listed ? [el('ul', { class: 'cf-all' }, ...f.files.map((x) => el('li', {}, el('span', { title: x.path }, x.path), el('span', { class: 'mono' }, x.away ? 'en ligne' : size(x.size)),
        el('button', { class: 'cf-open', type: 'button', disabled: locked, 'aria-label': `Joindre ${x.path}`, onclick: () => void linked.file(f.list, x.n).then((file) => add([file]), (e: Error) => tell(e.message)) }, 'Joindre'))))] : []));
  }
  /** What the model may use of the folder, for one question. */
  function access(): FolderAccess | undefined {
    if (!folder?.files.length || !isHere()) return undefined;
    const f = folder;
    const talk = o.conversation();
    return {
      name: f.name, files: f.files, more: f.more,
      open: (n, signal) => {
        const x = f.files.find((y) => y.n === n);
        if (!x) return Promise.reject(new Refused(`Aucun fichier numéro ${n}. Appelle lister_dossier.`));
        // By its name: read again, the list may give this number to another file.
        const key = `${f.id} ${x.path} ${x.at}`;
        const before = opened.get(key);
        if (before) return before.then((file) => { if (file.gone) throw new Refused('L’utilisateur a retiré ce fichier de la conversation.'); return file; });
        if (opened.size >= MOST_OPENED) return Promise.reject(new Refused(`${MOST_OPENED} fichiers du dossier sont déjà ouverts dans cette conversation : réponds avec ceux-là.`));
        const mine = opened;
        const got = (async () => {
          const file = await linked.file(f.list, n, signal);
          const { readFile } = await import('./files/read');
          const made = await readFile(file, 0, () => {}, signal);
          const all = [...talk.files, ...files()];
          const twin = all.find((y) => y.size === made.size && !!y.sha256 && y.sha256 === made.sha256 && !y.gone);
          if (twin || overLimit(all, made.size) || mine !== opened) {
            made.close?.();
            if (twin && talk.files.includes(twin)) return twin;
            throw new Refused(twin ? `Déjà joint par l’utilisateur : PJ${twin.n}.` : 'Trop de fichiers ouverts dans cette conversation.');
          }
          made.n = number++;
          taken.add(made);
          return made;
        })();
        opened.set(key, got);
        got.catch(() => { if (mine.get(key) === got) mine.delete(key); }); // can be tried again
        return got;
      },
    };
  }

  // --- the tray ---------------------------------------------------------------

  /** Says what will leave, for the model chosen now. Asks its server what it can take, and sends nothing of the files. */
  async function refresh(): Promise<void> {
    draw();
    const mine = ++turn;
    const c = o.choice();
    plan = null;
    if (!c || !files().length) return draw();
    const [ability, used] = await Promise.all([abilityOf(c, AbortSignal.timeout(10_000)), o.weight()]).catch(() => [null, 0] as const);
    if (mine !== turn) return;
    plan = ability && planFiles(files(), ability, Math.ceil(used / 3.5));
    draw();
  }
  function draw(): void {
    tray.hidden = !rows.length && !folder && !lost && !offer && trouble.hidden;
    kept.hidden = !rows.length;
    drawFolder();
    // Kept across drawings: reading a long PDF draws often.
    const held = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
    list.replaceChildren(...rows.map((r) => {
      const item = plan?.items.find((i) => i.file === r.file);
      const unsure = plan?.askVision && r.file && (r.file.type === 'image' || r.file.pages.some((p) => !p)) ? 'ce modèle ne dit pas s’il voit les images : Polis le vérifiera d’abord, avec une image de test' : '';
      return el('li', { class: `cf-row ${r.state}${item?.blind ? ' blind' : ''}` },
        r.file?.thumb ? el('img', { class: 'cf-thumb', src: r.file.thumb, alt: '' }) : el('span', { class: 'cf-thumb' }, icon('doc')),
        el('div', { class: 'cf-words' },
          el('strong', { title: r.name }, r.name),
          el('span', {}, r.file ? `PJ${r.file.n} · ${about(r.file)}` : size(r.size)),
          r.state === 'reading' ? el('span', { class: 'cf-state' }, r.doing) : null,
          r.state === 'refused' ? el('span', { class: 'cf-state' }, `Non joint. ${r.doing}`) : null,
          ...(r.file?.notes ?? []).map((n) => el('span', { class: 'cf-state' }, n)),
          unsure || item ? el('span', { class: 'cf-state' }, `À l’envoi : ${unsure || item!.say}.`) : null),
        el('button', { class: 'cf-remove', type: 'button', 'data-key': String(r.key), 'aria-label': `Retirer ${r.name}`, title: 'Retirer', disabled: locked, onclick: () => remove(r) }, icon('close')));
    }));
    if (held) list.querySelector<HTMLElement>(`[data-key="${held}"]`)?.focus();
    const c = o.choice();
    const n = rows.filter((r) => r.state !== 'refused').length;
    where.hidden = !n;
    where.classList.toggle('net', !!c?.cloud);
    where.replaceChildren(`${filesGo(c, n === 1)}${files().some((f) => f.type === 'image') ? ' Le lieu et la date des photos sont retirés.' : ''} ${locked ? 'Préparation en cours : « Annuler » arrête tout.' : 'Rien ne part avant « Envoyer ».'}`,
      ...(c && !locked && plan?.items.some((i) => i.blind) && wasTested(c) ? [' ', el('button', { class: 'btn cf-again', type: 'button', title: 'Refaire le test de vision de ce modèle, avec une image de test', onclick: () => { testAgain(c); void refresh(); } }, 'Vérifier de nouveau')] : []));
  }

  // --- sending ----------------------------------------------------------------

  /**
   * Everything that goes with the question. Null when the person has something to decide first: a card then
   * says what, and calls `again`: with `true` to send without what the model does not see.
   */
  async function prepare(c: Choice, signal: AbortSignal, blindOk: boolean, same: () => boolean, again: (blind: boolean) => void): Promise<Ready | null> {
    const mine = files();
    turn++; // a plan still being made for the tray must not replace this one
    const all = [...o.conversation().files, ...mine];
    let ability = await abilityOf(c, signal);
    if (ability.vision === undefined && all.some((f) => f.type === 'image' || (f.type === 'pdf' && f.pages.some((p) => !p)))) {
      const { testPicture } = await import('./files/read');
      const vision = await canSee(providerOf(c.provider, c.address).chat(c.model), signal, await testPicture());
      learnSees(c.provider, c.model, vision);
      ability = { ...ability, vision };
    }
    const now = planFiles(mine, ability, Math.ceil((await o.weight()) / 3.5));
    plan = now;
    draw();
    const blind = now.items.filter((i) => i.blind);
    if (!same()) return null; // nothing to ask about a model that is no longer the one chosen
    if (blind.length && !blindOk) {
      const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Fichiers que ce modèle ne voit pas' },
        el('p', { class: 'eyebrow' }, 'Avant l’envoi'),
        el('strong', {}, `${c.name} ne voit pas les images.`),
        el('ul', {}, ...blind.map((i) => el('li', {}, `${i.file.name} : ${i.say}.`))),
        el('div', { class: 'actions' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => { card.remove(); o.pickModel(); } }, 'Choisir un autre modèle'),
          el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); again(true); } }, 'Envoyer sans ce qu’il ne voit pas'),
          wasTested(c) ? el('button', { class: 'btn', type: 'button', title: 'Le test a pu échouer parce que le serveur était occupé', onclick: () => { card.remove(); testAgain(c); again(false); } }, 'Vérifier de nouveau') : null));
      o.card(card);
      return null;
    }
    const { parts, reads, note } = await partsOf(now, ability, o.conversation().key);
    return { ability, joined: { files: mine, parts, reads, note }, plan: now };
  }

  /** Under the question, once sent: what left, and a way to take it out of the conversation. */
  function sentList({ joined, plan: { items: said } }: Ready): HTMLElement | null {
    if (!joined.files.length) return null;
    return el('ul', { class: 'cf-sent', 'aria-label': 'Fichiers envoyés' }, ...joined.files.map((f) => {
      const row = el('li', {}, icon('clip'),
        el('button', { class: 'cf-open', type: 'button', onclick: () => view(f, 1) }, f.name),
        el('span', {}, `PJ${f.n} : ${said.find((i) => i.file === f)?.say ?? 'envoyé'}`),
        el('button', { class: 'cf-forget', type: 'button', 'aria-label': `Retirer ${f.name} de la conversation`, onclick: () => {
          const c = o.conversation();
          f.gone = true;
          rows = rows.filter((x) => x.file !== f); // back in the tray after a failure
          c.files = c.files.filter((x) => x !== f);
          c.reads = c.reads.filter((x) => x.n !== f.n);
          f.close?.();
          row.replaceChildren(icon('clip'), el('span', {}, `${f.name} (PJ${f.n}) retiré : l’assistant ne peut plus le relire. Ce qui a déjà été envoyé ne revient pas.`));
          o.say(`${f.name} retiré de la conversation.`);
          void refresh();
        } }, 'Retirer'));
      return row;
    }));
  }

  // --- references and pages ----------------------------------------------------

  /** Opened by the model in the answer being written: not yet in the conversation. */
  let fresh: ChatFile[] = [];
  const byNumber = (n: number) => [...o.conversation().files, ...sending, ...fresh].find((f) => f.n === n && !f.gone);
  let sending: ChatFile[] = [];

  /** The text of an answer, with its references as buttons. */
  function withRefs(text: string): Node[] {
    const out: Node[] = [];
    let at = 0;
    for (const m of text.matchAll(FILE_REF)) {
      const f = byNumber(Number(m[1]));
      if (!f) continue;
      out.push(document.createTextNode(text.slice(at, m.index)));
      const page = Number(m[2] ?? 1);
      const label = `PJ${f.n}${m[2] ? ` ${f.unit === 'page' ? 'p.' : 'partie'} ${m[2]}${m[3] ? `–${m[3]}` : ''}` : ''}`;
      // The name stays out of the sentence: « PLU hauteur 30 m.pdf » would read as a rule there.
      const what = `Document joint par vous : ${f.name}. Ouvrir la page`;
      out.push(el('button', { class: 'cf-ref', type: 'button', title: what, 'aria-label': `${label}. ${what}`, onclick: () => view(f, page) }, label));
      at = m.index + m[0].length;
    }
    out.push(document.createTextNode(text.slice(at)));
    return out;
  }
  /** Written by Polis under an answer that rests on joined files. */
  function notices(c: Checked): HTMLElement[] {
    const names = (list: Checked['files']) => [...new Set(list.map((x) => x.n))].flatMap((n) => { const f = byNumber(n); return f ? [`« ${f.name} »`] : []; }).join(', ');
    const rules = names(c.files.filter((f) => f.rule));
    const pictures = names(c.files.filter((f) => f.unchecked));
    return [
      ...(o.conversation().joined && c.lines.some((l) => l.length) ? [el('p', { class: 'chat-condition cf-notice cf-always' }, 'Un document est joint : seules les règles citées avec leur article viennent du PLU officiel.')] : []),
      ...(rules ? [el('p', { class: 'chat-condition cf-notice' }, `${rules} : document que vous avez joint, pas le règlement officiel lu par Polis. Ce qu’il dit n’est ni retenu, ni donné comme applicable à la parcelle. Vérifiez dans l’étape Règles.`)] : []),
      ...(pictures ? [el('p', { class: 'chat-condition cf-notice' }, `Lu par le modèle sur une image de ${pictures} : Polis n’a pas pu vérifier ces mots ou ces chiffres. Ouvrez la page pour comparer.`)] : []),
    ];
  }

  let shut: (() => void) | null = null;
  /** One page of a joined file, over everything. */
  function view(f: ChatFile, page: number): void {
    shut?.();
    let now = Math.min(Math.max(1, page), f.pages.length);
    let drawn = 0;
    const body = el('div', { class: 'cf-page', tabindex: 0 });
    const at = el('span', { class: 'mono', role: 'status' });
    const go = (d: number) => { now = Math.min(Math.max(1, now + d), f.pages.length); void show(); };
    const back = el('button', { class: 'btn', type: 'button', 'aria-label': 'Précédente', onclick: () => go(-1) }, icon('left'));
    const on = el('button', { class: 'btn', type: 'button', 'aria-label': 'Suivante', onclick: () => go(1) }, icon('right'));
    // A page can hold words that do not show on it: this is all the assistant gets as text.
    let both = false;
    const read = f.type === 'pdf' ? el('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => { both = !both; read!.setAttribute('aria-pressed', String(both)); body.classList.toggle('both', both); } }, 'Texte lu par l’assistant') : null;
    const box = el('dialog', { class: 'cf-view', 'aria-label': `Document joint : ${f.name}` },
      el('header', {}, el('div', {}, el('strong', {}, f.name), el('span', {}, 'Document joint par vous, pas une source officielle')), read, back, at, on,
        el('button', { class: 'btn', type: 'button', onclick: () => box.close() }, 'Fermer')), body);
    const show = async () => {
      const mine = ++drawn;
      at.textContent = `${ofUnit(f)} ${now} / ${f.pages.length}`;
      back.disabled = now === 1;
      on.disabled = now === f.pages.length;
      if ((document.activeElement as HTMLButtonElement | null)?.disabled) body.focus(); // else the keys go nowhere
      const words = () => el('pre', {}, f.pages[now - 1] || 'Aucun texte.');
      if (!f.picture) return body.replaceChildren(words());
      body.replaceChildren(el('p', { class: 'srcline' }, 'Ouverture de la page…'));
      try {
        const p = await f.picture(now, Math.min(2400, Math.round(Math.max(innerWidth, innerHeight) * devicePixelRatio)));
        if (mine !== drawn) return;
        body.replaceChildren(el('img', { src: `data:${p.media};base64,${p.data}`, alt: `${f.name}, page ${now}` }),
          ...(read ? [el('section', { class: 'cf-read', 'aria-label': 'Texte lu par l’assistant' }, el('pre', {}, f.pages[now - 1] || 'Aucun texte dans cette page : l’assistant ne peut la lire que comme une image.'))] : []));
        body.scrollTop = 0;
      } catch {
        if (mine === drawn) body.replaceChildren(el('p', { class: 'srcline' }, 'La page ne s’affiche pas ; voici son texte.'), words());
      }
    };
    // The workshop and the maps listen to every key of the page.
    box.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
    });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    const from = document.activeElement as HTMLElement | null;
    box.addEventListener('close', () => { shut = null; box.remove(); from?.focus(); });
    shut = () => box.close();
    document.body.append(box);
    void show();
    box.showModal();
    body.focus();
  }

  // --- drop and paste -----------------------------------------------------------

  // Stopped here: the page opens a dropped .polis, the workshop takes models and scans.
  const holds = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  for (const type of ['dragenter', 'dragover'] as const) {
    o.root.addEventListener(type, (e) => {
      if (!holds(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer!.dropEffect = 'copy';
      veil.hidden = false;
    });
  }
  o.root.addEventListener('dragleave', (e) => { if (!(e.relatedTarget instanceof Node) || !o.root.contains(e.relatedTarget)) veil.hidden = true; });
  o.root.addEventListener('drop', (e) => {
    veil.hidden = true;
    if (!holds(e)) return;
    e.preventDefault();
    e.stopPropagation();
    add([...(e.dataTransfer?.files ?? [])]);
  });
  o.root.addEventListener('paste', (e) => {
    const d = e.clipboardData;
    // Alone in the clipboard, in an empty bar: a path to open. Inside a sentence it stays text.
    if (e.target instanceof HTMLTextAreaElement && !e.target.value.trim() && d && !d.files.length && takePath(d.getData('text/plain'))) return e.preventDefault();
    // Text copied from Word or a sheet comes with a picture of itself: the person wants the text.
    if (!d?.files.length || d.types.includes('text/plain')) return;
    e.preventDefault();
    const hour = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
    add([...d.files].map((f) => (/^image\.\w+$/.test(f.name) ? new File([f], `Image collée ${hour}.${f.name.split('.').pop()}`, { type: f.type }) : f)));
  });
  return {
    button, tray, prepare, sentList, withRefs, notices, takePath, sameFolder, moved,
    folder: access,
    /** For the card that asks: what is agreed is this one, even if another is linked meanwhile. */
    folderNow: () => ({ id: folder?.id ?? '', name: folder?.name ?? '' }),
    /** Asked once per folder and per service, before a name or a page of it leaves for the internet. */
    folderAgreed: (c: Choice) => !folder?.files.length || !c.cloud || mayLeave.has(`${folder.id} ${c.to}`),
    agreeFolder: (c: Choice, id: string) => { mayLeave.add(`${id} ${c.to}`); },
    /** One line under the answer being written: which file the model opened. */
    openedLine(f: ChatFile): HTMLElement {
      if (!fresh.includes(f)) fresh.push(f);
      return el('p', { class: 'chat-step' }, 'Fichier ouvert dans le dossier : ', el('button', { class: 'cf-open', type: 'button', onclick: () => view(f, 1) }, f.name), ` (PJ${f.n})`);
    },
    count: () => files().length,
    /** The model has a document in front of it: said beside what it asks to change. */
    inUse: () => o.conversation().files.length + sending.length > 0,
    /** Why a question cannot leave yet. */
    waits: () => (reading() ? 'Un fichier est encore en lecture. Attendez, ou retirez-le.' : null),
    refresh: () => void refresh(),
    /** From the click on « Envoyer » to the departure: nothing added, nothing taken out. */
    lock(on: boolean): void {
      locked = button.disabled = on;
      draw();
    },
    /** What would leave now (files/last.ts). */
    leaving: () => [...files(), ...o.conversation().files],
    /** The question leaves with them: only these leave the tray. */
    take(joined: Joined): void {
      sending = joined.files;
      rows = notSent(rows, joined.files);
      void refresh();
    },
    /** It did not leave, or was not answered: they wait again, for « Réessayer ». */
    giveBack(joined: Joined): void {
      sending = [];
      const kept = o.conversation().files;
      rows = [...joined.files.filter((f) => !f.gone && !kept.includes(f)).map((file): Row => ({ key: next++, name: file.name, size: file.size, state: 'ready', doing: '', file, stop: new AbortController() })), ...rows];
      void refresh();
    },
    /** The conversation is over. Files not sent yet stay in the tray. */
    forget(old: Conversation): void {
      shut?.();
      for (const f of [...old.files, ...sending, ...fresh]) if (!rows.some((r) => r.file === f)) f.close?.();
      sending = fresh = [];
      opened = new Map();
      if (!rows.length) number = 1;
    },
    /** Another project: what waits in the tray was meant for the one before. */
    empty(): void {
      for (const r of rows) { r.stop.abort(); r.file?.close?.(); }
      rows = [];
      number = 1;
      locked = button.disabled = false;
      setFolder(null, null);
      void refresh();
      void look();
    },
  };
}
export type Attach = ReturnType<typeof createAttach>;
