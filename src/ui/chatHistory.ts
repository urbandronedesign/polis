/**
 * The conversations kept in the library of this computer: saving after each answer, and the list to find one again,
 * rename it or erase it. What is kept is decided in src/chat/history.ts, where it goes in server/library/chats.ts.
 */

import { MAX_TITLE, newId, newTalk, readTalk, type ListedTalk, type SavedTurn, type Talk } from '../chat/history';
import { keep } from '../data/keep';
import { library, Refused } from '../library/client';
import { deliberate } from './deliberate';
import { el } from './dom';

const KEEP = 'polis.chatKeep';
const SHOWN = 100;

/** The conversation on screen, and where it is kept. */
export interface Kept { id: string; rev: number; talk: Talk; erased: boolean; last: Promise<void> }
export interface Place { project: string | null; parcel: string }
export interface HistoryHost {
  /** What is open now. */
  place(): Place;
  menu(...content: Node[]): void;
  open(t: Talk): void;
  /** The conversation on screen was erased. */
  left(): void;
  say(text: string): void;
}

export const whenSaid = (at: string, now = new Date()): string => {
  const d = new Date(at);
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86_400_000);
  const hour = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return days === 0 ? `aujourd’hui, ${hour}` : days === 1 ? `hier, ${hour}` : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
};
const questions = (n: number) => `${n} ${n > 1 ? 'questions' : 'question'}`;

export function createHistory(host: HistoryHost, lib: Pick<typeof library, 'chats' | 'chat' | 'saveChat' | 'renameChat' | 'removeChats'> = library) {
  const fresh = (): Kept => ({ id: newId(), rev: 0, talk: newTalk(), erased: false, last: Promise.resolve() });
  let current = fresh();
  let failed = false;
  const wanted = () => localStorage.getItem(KEEP) !== '0';

  async function save(k: Kept): Promise<void> {
    if (k.erased || !wanted()) return;
    try {
      k.rev = (await lib.saveChat(k.id, JSON.stringify(k.talk), k.rev)).rev;
      failed = false;
    } catch (e) {
      const status = e instanceof Refused ? e.status : 0;
      if (status === 409) {
        // Another window went on with the same one: this one becomes a conversation of its own.
        Object.assign(k, { id: newId(), rev: 0 });
        return save(k);
      }
      if (status === 404) {
        k.erased = true;
        host.say('Cette conversation a été effacée ailleurs : la suite n’est plus gardée. Pour garder vos prochaines questions, commencez une nouvelle conversation.');
      } else if (!failed) {
        failed = true; // said once, not at each answer
        host.say(`Conversation non gardée dans l’historique : ${(e as Error).message}`);
      }
    }
  }

  // --- the list ---------------------------------------------------------------

  let all = false;
  let query = '';
  let asked = 0;
  const box = el('div', { class: 'ch-list' });

  const erase = async (list: ListedTalk[]) => {
    const ids = list.map((c) => c.id);
    await current.last;
    await lib.removeChats(ids);
    if (ids.includes(current.id)) {
      current.erased = true;
      host.left();
    }
    await draw();
    search.focus();
  };
  const trouble = (e: unknown) => { box.prepend(el('p', { class: 'cf-doubt', role: 'alert' }, (e as Error).message)); };
  /** In the place of what it asks about: erasing cannot be taken back. */
  function confirmErase(list: ListedTalk[], at: HTMLElement, back: HTMLElement): void {
    const what = list.length === 1 ? `Effacer « ${list[0].title} »` : `Effacer les ${list.length} conversations ${all ? 'de tous les projets' : 'de ce projet'}`;
    const no = el('button', { class: 'btn', type: 'button', onclick: () => { card.replaceWith(back); back.querySelector('button')?.focus(); } }, 'Garder');
    const card = el('div', { class: 'ch-ask', role: 'group', 'aria-label': what },
      el('p', {}, `${what} ? C’est définitif. Les copies de sécurité déjà faites ne changent pas.`),
      el('div', { class: 'actions' }, deliberate(el('button', { class: 'btn', type: 'button' }, 'Effacer'), what, () => void erase(list).catch(trouble)), no));
    at.replaceWith(card);
    no.focus();
  }
  function rename(c: ListedTalk, row: HTMLElement): void {
    const name = el('input', { class: 'inp', type: 'text', maxlength: MAX_TITLE, value: c.title, 'aria-label': 'Titre de la conversation' });
    const form = el('form', { class: 'ch-ask', onsubmit: (e) => { e.preventDefault(); if (name.value.trim()) void lib.renameChat(c.id, name.value).then(draw).then(() => search.focus()).catch(trouble); } },
      name, el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'submit' }, 'Renommer'), el('button', { class: 'btn', type: 'button', onclick: () => { form.replaceWith(row); row.querySelector('button')?.focus(); } }, 'Annuler')));
    row.replaceWith(form);
    name.focus();
    name.select();
  }
  async function open(c: ListedTalk): Promise<void> {
    // Already on screen, maybe with an answer being written.
    if (c.id === current.id) return box.closest<HTMLElement>('[popover]')?.hidePopover();
    const { text, rev } = await lib.chat(c.id);
    const talk = readTalk(text);
    if (!talk) throw new Error('Cette conversation est illisible.');
    host.open(talk); // starts a new one first: `begin`
    current = { id: c.id, rev, talk, erased: false, last: Promise.resolve() };
    box.closest<HTMLElement>('[popover]')?.hidePopover();
  }
  function line(c: ListedTalk): HTMLElement {
    const here = c.id === current.id;
    const row = el('div', { class: 'ch-row' },
      el('button', { class: 'chat-pick', type: 'button', 'aria-current': here && 'true', onclick: () => void open(c).catch(trouble) },
        el('span', { class: 'chat-pick-name' }, `${here ? '✓ ' : ''}${c.title}`),
        el('span', { class: 'chat-pick-note' }, [whenSaid(c.updatedAt), c.by, questions(c.turns), all && (c.project ?? (c.parcel ? `parcelle ${c.parcel}` : 'sans parcelle'))].filter(Boolean).join(' · '))),
      el('div', { class: 'ch-acts' },
        el('button', { class: 'ch-act', type: 'button', 'aria-label': `Renommer « ${c.title} »`, onclick: () => rename(c, row) }, 'Renommer'),
        el('button', { class: 'ch-act', type: 'button', 'aria-label': `Effacer « ${c.title} »`, onclick: () => confirmErase([c], row, row) }, 'Effacer')));
    return row;
  }
  async function draw(): Promise<void> {
    const mine = ++asked;
    const { project, parcel } = host.place();
    const list = await lib.chats({ project: project ?? undefined, parcel, all: all ? 1 : undefined, q: query.trim() || undefined });
    const elsewhere = list.length || all ? 0 : (await lib.chats({ all: 1, q: query.trim() || undefined })).length;
    if (mine !== asked) return; // a later search has answered
    const wipe = el('div', { class: 'ch-all' }, el('button', { class: 'btn', type: 'button', onclick: () => confirmErase(list, wipe, wipe) }, 'Tout effacer'));
    box.replaceChildren(
      ...list.slice(0, SHOWN).map(line),
      ...(list.length > SHOWN ? [el('p', { class: 'srcline' }, `${SHOWN} conversations sur ${list.length} : précisez la recherche.`)] : []),
      ...(list.length ? [] : [el('p', { class: 'srcline' }, query.trim() ? 'Aucune conversation ne contient ces mots.' : all ? 'Aucune conversation gardée.' : parcel ? 'Aucune conversation gardée pour ce projet.' : 'Aucune parcelle ouverte. Cochez « Tous les projets » pour retrouver une conversation.')]),
      ...(elsewhere ? [el('button', { class: 'btn', type: 'button', onclick: () => { all = every.checked = true; void draw().catch(trouble); } }, `${elsewhere} ${elsewhere > 1 ? 'conversations' : 'conversation'} dans d’autres projets : montrer`)] : []),
      // Not under a search: it would seem to erase only what was found.
      ...(list.length > 1 && !query.trim() ? [wipe] : []));
    count.textContent = list.length ? `${list.length} ${list.length > 1 ? 'conversations' : 'conversation'}` : 'Aucune conversation';
  }
  let wait = 0;
  const search = el('input', { class: 'inp', type: 'search', placeholder: 'Chercher un mot', 'aria-label': 'Chercher dans les conversations', oninput: () => {
    query = search.value;
    clearTimeout(wait);
    wait = window.setTimeout(() => void draw().catch(trouble), 200);
  } });
  const count = el('p', { class: 'sr-only', role: 'status' });
  const every = el('input', { type: 'checkbox', onchange: () => { all = every.checked; void draw().catch(trouble); } });
  /** What was asked while it was unticked is never kept, even once it is ticked again. */
  const keeps = el('input', { type: 'checkbox', onchange: () => { keep(KEEP, keeps.checked ? '1' : '0'); } });

  return {
    /** A new conversation. Kept from its first answer. */
    begin(): void { current = fresh(); },
    now: (): Kept => current,
    /**
     * `k` and `place`: the conversation and the project the question was asked in; others may be open by now. `turn` null:
     * no answer to keep, but what it cost counts.
     */
    add(k: Kept, { project, parcel }: Place, turn: SavedTurn | null, c: Pick<Talk, 'readers' | 'joined' | 'own' | 'paid'>): Promise<void> {
      const t = k.talk;
      if (turn && wanted()) t.turns.push(turn);
      t.parcel ||= parcel;
      // Begun before the parcel had a project.
      if (!t.project && project && t.parcel === parcel) t.project = project;
      Object.assign(t, { readers: [...c.readers], joined: t.joined || c.joined, own: t.own || c.own, paid: t.paid + c.paid });
      if (!t.turns.length) return Promise.resolve();
      return (k.last = k.last.then(() => save(k)));
    },
    async show(): Promise<void> {
      query = search.value = '';
      keeps.checked = wanted();
      // Without a parcel there is no project to look into. Decided again each time: « Tout effacer » follows it.
      all = every.checked = !host.place().parcel;
      box.replaceChildren(el('p', { class: 'srcline' }, 'Lecture de l’historique…'));
      host.menu(el('div', { class: 'ch' },
        search, el('label', { class: 'ai-check' }, every, 'Tous les projets'), box, count,
        el('label', { class: 'ai-check' }, keeps, 'Garder mes conversations sur cet ordinateur'),
        el('p', { class: 'srcline' }, 'Elles restent sur cet ordinateur, lisibles par toute personne qui y ouvre Polis. Elles ne sont pas dans les fichiers .polis. Les fichiers joints ne sont pas gardés.')));
      search.focus();
      await current.last;
      await draw().catch((e) => { box.replaceChildren(); trouble(e); });
    },
  };
}
