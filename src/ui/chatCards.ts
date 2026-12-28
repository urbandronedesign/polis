/**
 * The cards of the assistant's conversation that wait for a click: what a model wants to change, what would leave
 * for the internet, what went wrong. They decide nothing: src/ui/chat.ts says what follows each answer.
 */

import { LlmError } from '../chat/llm';
import { agree, type Choice } from '../chat/providers';
import type { Proposal } from '../chat/tools';
import { deliberate } from './deliberate';
import { el } from './dom';
import { openSettings } from './settings';

/** Before « Autoriser » works: a click meant for something else must not land on it. */
const READ_MS = 700;
const n = (v: number) => v.toLocaleString('fr-FR');

export interface CardsHost {
  log: HTMLElement;
  /** Read aloud by screen readers. */
  live: HTMLElement;
  input: HTMLElement;
  follow(force?: boolean): void;
  /** Opens the panel if it is closed. */
  open(): void;
  pickModel(): void;
  /** A document is part of the conversation: it may have asked for the change, not the person. */
  joined(): boolean;
}

export function createCards(o: CardsHost) {
  const { log, live, input } = o;

  /** One card at a time: a second one appearing under the pointer could be accepted by mistake. */
  let cards: Promise<unknown> = Promise.resolve();
  /**
   * The click every action waits for. Refused when the answer is stopped. `accept` has the last word on a click:
   * for Claude, the local server may have said meanwhile that nobody answered.
   */
  function approve(who: string | null, p: Proposal & { asks?: string }, signal: AbortSignal, accept: () => Promise<boolean> = async () => true): Promise<boolean> {
    const mine = cards.then(() => new Promise<boolean>((resolve) => {
      let over = false;
      const settle = (ok: boolean, why: string) => {
        if (over) return;
        over = true;
        signal.removeEventListener('abort', cancel);
        const hadFocus = card.contains(document.activeElement);
        card.replaceChildren(el('p', { class: 'chat-step' }, `${why} : ${p.title}. ${p.details.join(' ; ')}`));
        if (hadFocus) input.focus();
        live.textContent = why;
        resolve(ok);
      };
      const cancel = () => settle(false, p.asks ? '– Demande annulée. Rien n’a été envoyé' : '– Demande annulée, ou restée sans réponse. Rien n’a été changé');
      const yes = deliberate(el('button', { class: 'btn primary', type: 'button', disabled: true }, 'Autoriser'), p.title, () => {
        const busy = p.blocked?.() ?? null;
        wait.textContent = busy ?? '';
        if (busy) return;
        yes.disabled = no.disabled = true;
        void accept().then((ok) => settle(ok, ok ? '✓ Autorisé' : '– Trop tard, rien n’a été changé'), cancel);
      });
      const wait = el('p', { class: 'srcline', role: 'status' });
      const no = el('button', { class: 'btn', type: 'button', onclick: () => settle(false, '– Refusé') }, 'Refuser');
      const card = el('div', { class: 'chat-ask', role: 'group', 'aria-label': `Autorisation : ${p.title}` },
        el('p', { class: 'eyebrow' }, who ? 'Demandé par un programme extérieur' : 'À autoriser'),
        el('strong', {}, p.title),
        el('ul', {}, ...p.details.map((d) => el('li', {}, d))),
        !who && (o.joined()) ? el('p', { class: 'cf-doubt' }, p.asks ?? 'Un document est joint. Avez-vous demandé ce changement ?') : null,
        who ? el('p', { class: 'srcline' }, `Ce programme se présente sous le nom « ${who} ». Polis ne peut pas le vérifier : autorisez seulement si vous venez de le demander.`) : null,
        el('div', { class: 'actions' }, yes, no), wait);
      if (signal.aborted) return resolve(false);
      signal.addEventListener('abort', cancel);
      log.append(card);
      o.open();
      o.follow(true);
      live.textContent = `${who ? `${who} demande une autorisation` : 'Autorisation demandée'} : ${p.title}. ${p.details.join('. ')}`;
      window.setTimeout(() => { if (!over) yes.disabled = false; }, READ_MS);
    }));
    cards = mine.catch(() => {});
    return mine;
  }

  /** After a change made by a model: one click takes it back. */
  function changed(what: string[], undo: () => boolean): void {
    const back = el('button', { class: 'btn', type: 'button', onclick: () => {
      const ok = undo();
      card.replaceChildren(el('p', { class: 'chat-step' }, ok ? `↶ Modification annulée : ${what.join(' ; ')}` : 'Le dessin a changé depuis : utilisez « Annuler » dans l’atelier.'));
      live.textContent = ok ? 'Modification annulée.' : 'Annulation impossible ici.';
      input.focus();
    } }, 'Annuler cette modification');
    const card = el('div', { class: 'chat-done' }, el('p', {}, `✓ Modifié : ${what.join(' ; ')}`), back);
    log.append(card);
    o.follow();
  }

  /** Before the first question that leaves for the internet, once per service. */
  function askAgreement(c: Choice, files: boolean, moved: boolean, limit: number, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Accord avant l’envoi sur internet' },
      el('p', { class: 'eyebrow' }, moved ? 'La destination a changé. Rien n’est encore parti là' : 'Avant le premier envoi'),
      el('strong', {}, `${c.name} répond sur internet, chez ${c.who}.`),
      el('ul', {},
        el('li', {}, 'Vos questions et ce que l’assistant lit partent chez ce service : parcelle, adresse, données du site, brief, dessin, extraits du règlement.'),
        el('li', {}, 'Vos notes de terrain et votre synthèse ne partent que si vous l’acceptez, à la première lecture.'),
        files ? el('li', {}, 'Les fichiers joints partent aussi : leur texte, leurs images, et les pages que l’assistant demandera ensuite. Ne joignez pas un document confidentiel.') : null,
        el('li', {}, 'N’y mettez pas de nom ni de donnée personnelle, par exemple dans le brief.'),
        el('li', {}, `Chaque question est payante, sur votre compte ${c.who}. Polis compte les jetons et s’arrête à ${n(limit)} par conversation.`),
        c.provider === 'anthropic' ? el('li', {}, 'Anthropic garde les échanges un certain temps (30 jours pour certains modèles) : voir ses conditions.') : null),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Envoyer les questions sur internet, à ${c.name}`, () => { agree(c, files); card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); o.pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    o.follow(true);
    card.querySelector('button')!.focus();
  }

  /** The address was changed in another window, or the model while the files were read. */
  function askMoved(c: Choice, files: boolean, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'La destination a changé' },
      el('p', { class: 'eyebrow' }, 'La destination a changé. Rien n’est encore parti là'),
      el('strong', {}, `Envoyer maintenant à ${c.name} (${c.goes}) ?`),
      c.address ? el('p', {}, `Nouvelle adresse : ${c.address}`) : null,
      files ? el('p', {}, 'Les fichiers joints partiraient aussi là.') : null,
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'Envoyer là'), `Envoyer à ${c.name}, ${c.goes}`, () => { card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); o.pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    o.follow(true);
    live.textContent = `La destination a changé : ${c.name}, ${c.goes}. Rien n’est encore parti là.`;
    card.querySelector('button')!.focus();
  }

  /** The names of a linked folder, then the pages the model opens, would leave for the internet: asked once per folder. */
  function askFolder(c: Choice, name: string, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Accord pour le dossier lié' },
      el('p', { class: 'eyebrow' }, 'Dossier lié. Rien n’est encore parti'),
      el('strong', {}, `Laisser ${c.name} lire le dossier « ${name} » ?`),
      el('ul', {},
        el('li', {}, `Partent chez ${c.who}, sur internet : les noms des fichiers et des sous-dossiers, puis les pages des fichiers que l’assistant ouvre.`),
        el('li', {}, 'Ne partent pas : l’emplacement du dossier sur cet ordinateur, et les fichiers qu’il n’ouvre pas.'),
        el('li', {}, 'Vérifiez qu’il ne contient rien de confidentiel : « Voir la liste », sous la conversation.')),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Laisser ${c.name} lire le dossier lié`, () => { card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); o.pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    o.follow(true);
    card.querySelector('button')!.focus();
  }

  /** Another model, elsewhere: what was said before does not follow by itself. */
  function askHistory(c: Choice, files: string[], fresh: () => void, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Changement de modèle' },
      el('p', { class: 'eyebrow' }, 'Vous avez changé de modèle'),
      el('strong', {}, `Envoyer aussi ce qui précède à ${c.name} (${c.goes}) ?`),
      el('p', {}, `Vos questions et les réponses de cette conversation n’ont pas encore été envoyées là.${files.length ? ` Il pourra aussi lire les fichiers joints : ${files.join(', ')}.` : ''}`),
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: fresh }, 'Nouvelle conversation'),
        deliberate(el('button', { class: 'btn', type: 'button' }, 'Envoyer aussi l’historique'), `Envoyer aussi la conversation à ${c.name}`, () => { card.remove(); go(); })));
    log.append(card);
    o.follow(true);
    card.querySelector('button')!.focus();
  }

  const failure = (e: unknown, c: Choice, again: () => void): HTMLElement => {
    const known = e instanceof LlmError ? e : new LlmError('server', (e as Error).message);
    live.textContent = `Erreur : ${known.message}`;
    return el('div', { class: 'vw-alert' },
      el('p', {}, known.message),
      known.kind === 'no-tools' ? el('p', {}, c.provider === 'ollama'
        ? 'Sans outils, le modèle ne voit aucune donnée de Polis et ne peut que deviner. Choisissez un modèle marqué « lit le projet ».'
        : 'Sans outils, le modèle ne voit aucune donnée de Polis et ne peut que deviner. Choisissez un autre modèle, ou activez les outils sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser ; avec llama.cpp : --jinja).') : null,
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: again }, 'Réessayer'),
        ['model', 'no-tools', 'no-images', 'credit', 'busy'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => o.pickModel() }, 'Changer de modèle') : null,
        ['config', 'unreachable', 'auth'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages') : null));
  };

  return { approve, changed, askAgreement, askMoved, askFolder, askHistory, failure };
}
