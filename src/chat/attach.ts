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
import { ACCEPT, FORMATS, LIMITS, plainName, Refused } from './files/kinds';
import { ofUnit, type Ability, type ChatFile } from './files/model';
import { partsOf, planFiles, type Plan } from './files/plan';
import { abilityOf, filesGo, learnSees, providerOf, testAgain, wasTested, type Choice } from './providers';

const PATHS = {
  clip: 'M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.9-8.9a3.7 3.7 0 0 1 5.2 5.2l-8.9 8.9a1.8 1.8 0 0 1-2.6-2.6l8-8',
  close: 'M6 6l12 12M18 6L6 18', doc: 'M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6', left: 'M15 6l-6 6 6 6', right: 'M9 6l6 6-6 6',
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

  const list = el('ul', { class: 'cf-list' });
  const where = el('p', { class: 'cf-where' });
  const tray = el('section', { class: 'cf-tray', 'aria-label': 'Fichiers à envoyer avec la question', hidden: true }, list, where,
    el('p', { class: 'cf-kept' }, 'Les fichiers restent dans cette conversation, le temps qu’elle est ouverte. Ils ne sont pas dans le fichier .polis. Un document joint n’est jamais lu comme le PLU officiel.'));
  const picker = el('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, tabindex: -1, 'aria-hidden': 'true', onchange: () => { add([...(picker.files ?? [])]); picker.value = ''; } });
  const button = el('button', { class: 'btn cf-add', type: 'button', 'aria-label': 'Joindre des fichiers', title: `Joindre des fichiers : ${FORMATS}. Vous pouvez aussi les déposer ici, ou coller une image.`, onclick: () => picker.click() }, icon('clip'));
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
      const all = [...rows.filter((r) => r.state !== 'refused'), ...o.conversation().files];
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
    tray.hidden = !rows.length;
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

  const byNumber = (n: number) => [...o.conversation().files, ...sending].find((f) => f.n === n && !f.gone);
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
    // Text copied from Word or a sheet comes with a picture of itself: the person wants the text.
    if (!d?.files.length || d.types.includes('text/plain')) return;
    e.preventDefault();
    const hour = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
    add([...d.files].map((f) => (/^image\.\w+$/.test(f.name) ? new File([f], `Image collée ${hour}.${f.name.split('.').pop()}`, { type: f.type }) : f)));
  });
  return {
    button, tray, prepare, sentList, withRefs, notices,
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
      for (const f of [...old.files, ...sending]) if (!rows.some((r) => r.file === f)) f.close?.();
      sending = [];
      if (!rows.length) number = 1;
    },
    /** Another project: what waits in the tray was meant for the one before. */
    empty(): void {
      for (const r of rows) { r.stop.abort(); r.file?.close?.(); }
      rows = [];
      number = 1;
      locked = button.disabled = false;
      void refresh();
    },
  };
}
export type Attach = ReturnType<typeof createAttach>;
