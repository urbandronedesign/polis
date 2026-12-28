/**
 * The assistant: a bar along the bottom of every screen, one line high until it is used. Model text
 * is only ever written as text nodes; sources come from the tool results, never from the model's words.
 */

import { getSettings, type ChatProvider } from '../config';
import { lookInRules, ruleAnswer } from '../chat/answers';
import { createAttach, type Ready } from '../chat/attach';
import type { FolderAccess } from '../chat/files/folder';
import { changedSince } from '../chat/files/last';
import type { Ability } from '../chat/files/model';
import { onClearChat } from '../chat/clear';
import { acceptCall, askedBy, startBridge } from '../chat/bridge';
import { refusals } from '../chat/guard';
import { kept, type SavedTurn, type Talk } from '../chat/history';
import { LlmError } from '../chat/llm';
import { MAX_ROUNDS, mayRead, newConversation, runTurn, weightOf, type TurnResult } from '../chat/loop';
import { connectPolis, type ToolHost } from '../chat/mcp';
import { abilityOf, agree, agreed, available, checked as check, choice, choose, describe, known, learnTools, moveOldSettings, NAMES, providerOf, refresh, TOLD, toolsOf, type Choice } from '../chat/providers';
import { draftsOnlyIf, keepsDrawing } from '../chat/leave';
import { goOn } from '../chat/reopen';
import { createTools, type AppContext, type Proposal } from '../chat/tools';
import { SKILLS, type Skill } from '../skills';
import { asked, oldTurn, renderAnswer, renderSources, ruleBlock } from './chatAnswer';
import { createHistory } from './chatHistory';
import { deliberate } from './deliberate';
import { clear, el } from './dom';
import { openSettings } from './settings';

const EXAMPLES = ['Présente la parcelle et son zonage.', 'Que dit le règlement sur la hauteur ?', 'D’où vient le vent en hiver ?'];

const END: Partial<Record<TurnResult['end'], string>> = {
  stopped: 'Réponse arrêtée.',
  cut: 'Réponse coupée : le serveur a atteint sa longueur maximale.',
  limit: `Limite de ${MAX_ROUNDS} étapes atteinte. Posez une question plus précise.`,
  budget: 'Limite de jetons de cette conversation atteinte : rien de plus n’a été demandé au modèle.',
  'raw-tools': 'Le serveur renvoie les appels d’outils sans les interpréter. Réglez l’analyse des outils sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser).',
};

// --- the bar -----------------------------------------------------------------

/** Height of the closed bar, as in chat-dock.css. */
const CLOSED = 72;
const HEIGHT = 'polis.chatHeight';
/** With the touch keyboard open, what is left above it. */
const clampHeight = (h: number) => {
  const free = innerHeight - (parseFloat(document.documentElement.style.getPropertyValue('--kb')) || 0);
  return Math.round(Math.max(200, Math.min(h, free * 0.7, free - 240)));
};
const icon = (d: string) => {
  const box = el('span', { class: 'chat-icon', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; // fixed drawings below, never outside text
  return box;
};
/** Before « Autoriser » works: a click meant for something else must not land on it. */
const READ_MS = 700;
const n = (v: number) => v.toLocaleString('fr-FR');

export interface ChatDock { open(): void }

/** `project`: number of the project open here, once it was chosen in this window. */
export function createChat(root: HTMLElement, app: Omit<AppContext, 'approve' | 'changed'> & { project?(): string | null }): ChatDock {
  let conversation = newConversation();
  let running: AbortController | null = null;
  /** From « Envoyer » until the question leaves: model and files cannot change. */
  let preparing = false;
  /** What the bar says now: the question goes there, or the person is asked again. */
  let shown: Choice | null = null;
  let host: Promise<ToolHost> | null = null;
  let expanded = false;
  /** Tokens of this conversation sent to, and received from, a paid service. */
  let used = 0;
  let allowed = getSettings().chatLimit;

  const log = el('div', { class: 'chat-log', tabindex: 0, role: 'group', 'aria-label': 'Conversation' });
  const live = el('p', { class: 'sr-only', role: 'status' });
  const input = el('textarea', { id: 'chat-input', class: 'inp', rows: 1, maxlength: 4000, 'aria-label': 'Votre question à l’assistant', 'aria-keyshortcuts': 'Control+J' });
  const send = el('button', { class: 'btn primary', type: 'submit' }, 'Envoyer');
  const stop = el('button', { class: 'btn', type: 'button', hidden: true, onclick: () => running?.abort() }, 'Arrêter');
  const model = el('button', { class: 'chat-model', type: 'button', 'aria-haspopup': 'dialog', onclick: () => void pickModel() });
  const toggle = el('button', { class: 'btn chat-toggle', type: 'button', 'aria-controls': 'chat-panel', onclick: () => { expand(!expanded); if (expanded) input.focus(); } }, icon('M6 15l6-6 6 6'));
  const tokens = el('span', { class: 'chat-tokens mono' });
  const outside = el('span', { class: 'chat-outside', hidden: true });
  const methods = el('button', { class: 'btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => pickMethod() }, 'Méthodes');
  const past = el('button', { class: 'btn', type: 'button', 'aria-haspopup': 'dialog', onclick: () => void history.show() }, 'Historique');
  const openHere = () => ({ project: app.project?.() ?? null, parcel: app.dossier()?.parcel.id ?? '' });
  const history = createHistory({
    place: openHere,
    menu: (...content) => openMenu(past, 'Historique des conversations', ...content),
    open: (t) => reopen(t), left: () => reset(),
    say: (t) => { live.textContent = t; log.append(el('p', { class: 'chat-note' }, t)); follow(); },
  });
  const attach = createAttach({
    root, choice: () => shown, conversation: () => conversation, weight: async () => weightOf(conversation, await tools()), open: () => { if (!expanded) expand(true); },
    say: (t) => { live.textContent = t; }, card: (node) => { log.querySelector('.chat-consent')?.remove(); log.append(node); follow(true); node.querySelector('button')!.focus({ preventScroll: true }); node.scrollIntoView({ block: 'nearest' }); }, pickModel: () => void pickModel(),
    menu: (from, label, ...content) => openMenu(from, label, ...content), shut: () => { if (menu.matches(':popover-open')) menu.hidePopover(); }, place: openHere, lab: () => !!known()?.lab,
  });
  const form = el('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); void ask(input.value); } }, model, attach.button, input, send, stop, toggle);
  const handle = el('div', { class: 'chat-handle', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': 'Hauteur de l’assistant', 'aria-controls': 'chat-panel', 'aria-valuemin': 200 });
  const panel = el('div', { id: 'chat-panel', class: 'chat-panel', hidden: true },
    handle,
    el('header', { class: 'chat-head' },
      el('h2', {}, 'Assistant'),
      el('p', { class: 'chat-legal' }, 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel : vous seul la retenez, dans l’étape Règles.'),
      outside, tokens, methods, past,
      el('button', { class: 'btn', type: 'button', onclick: () => { reset(); input.focus(); } }, 'Nouvelle conversation'),
      el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages')),
    log, attach.tray);
  const menu = el('div', { class: 'chat-menu', popover: 'auto', role: 'dialog' });
  root.append(panel, form, el('p', { class: 'chat-foot' }, 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel : vous seul la retenez, dans l’étape Règles.'), menu, live);

  // --- size and place ---------------------------------------------------------

  let height = clampHeight(Number(localStorage.getItem(HEIGHT)) || innerHeight * 0.42);
  /** The other screens end where the bar starts: they read this height (chat-dock.css). */
  function place(): void {
    height = clampHeight(height);
    document.documentElement.style.setProperty('--chat-h', `calc(${expanded ? height : CLOSED}px + var(--kb, 0px))`); // --kb: the touch keyboard (touch.ts)
    handle.setAttribute('aria-valuemax', String(clampHeight(Infinity)));
    handle.setAttribute('aria-valuenow', String(height));
    handle.setAttribute('aria-valuetext', `${height} pixels`);
  }
  function expand(on: boolean): void {
    if (!on && (panel.contains(document.activeElement) || menu.contains(document.activeElement))) input.focus();
    if (!on && menu.matches(':popover-open')) menu.hidePopover();
    expanded = on;
    panel.hidden = !on;
    root.classList.toggle('open', on);
    toggle.setAttribute('aria-expanded', String(on));
    const label = on ? 'Réduire l’assistant (Échap)' : 'Ouvrir l’assistant (Ctrl+J)';
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    place();
    if (on) void attach.sameFolder();
    if (on) follow(true);
  }
  const keep = () => { try { localStorage.setItem(HEIGHT, String(height)); } catch { /* this time only */ } };
  handle.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.preventDefault();
    handle.focus();
    handle.setPointerCapture(e.pointerId);
    let frame = 0;
    const from = e.clientY + height;
    const move = (m: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { height = from - m.clientY; place(); });
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => { handle.removeEventListener('pointermove', move); keep(); }, { once: true });
  });
  window.addEventListener('resize', place);

  /** On the window and first: the workshop and the Google view listen to every key of the page. */
  window.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') {
      if (document.querySelector('.modal-backdrop')) return;
      e.preventDefault();
      e.stopPropagation();
      if (expanded && root.contains(document.activeElement)) expand(false);
      else {
        expand(true);
        input.focus();
      }
      return;
    }
    if (!(e.target instanceof Node) || !root.contains(e.target)) return;
    if (ctrl && /^[kso]$/i.test(e.key)) return; // search, save, open: the same everywhere
    e.stopPropagation(); // Ctrl+Z here is for the text field, not for the drawing
    if (menu.contains(e.target)) {
      const all = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
      const at = all.indexOf(e.target as HTMLButtonElement);
      const typing = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
      const to = typing && (e.key === 'Home' || e.key === 'End') ? null : e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
      if (to !== null) {
        e.preventDefault();
        all[(to + all.length) % all.length]?.focus();
      }
    } else if (e.target === handle) {
      const step = { ArrowUp: 24, ArrowDown: -24, PageUp: 120, PageDown: -120, Home: -Infinity, End: Infinity }[e.key];
      if (step !== undefined) {
        e.preventDefault();
        height = clampHeight(height + step);
        place();
        keep();
      }
    } else if (e.target === input && e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
    if (e.key === 'Escape' && !menu.matches(':popover-open')) {
      e.preventDefault();
      if (expanded) expand(false);
      else input.blur();
    }
  }, { capture: true });

  /** Stay at the bottom, unless the reader has scrolled up. */
  function follow(force = false): void {
    if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 120) log.scrollTop = log.scrollHeight;
  }

  // --- who answers ------------------------------------------------------------

  function showState(): void {
    const c = choice();
    const moved = c?.to !== shown?.to || c?.model !== shown?.model;
    shown = c;
    past.hidden = !!known()?.lab; // shared in the lab: nothing is kept
    if (moved) attach.refresh();
    model.disabled = preparing;
    stop.textContent = preparing ? 'Annuler' : 'Arrêter';
    clear(model);
    model.append(...(c ? [el('strong', {}, c.name), el('span', {}, c.goes)] : [el('strong', {}, 'Choisir un modèle'), el('span', {}, 'local, école ou internet')]), icon('M6 15l6-6 6 6'));
    model.classList.toggle('net', !!c?.cloud);
    model.setAttribute('aria-label', c ? `Modèle : ${c.name}, ${c.goes}. Changer` : 'Choisir un modèle');
    model.title = c ? `${c.name} · ${c.goes}` : '';
    input.placeholder = c ? 'Une question sur la parcelle, les règles, le site… (Ctrl J)' : 'Choisissez d’abord un modèle, à gauche';
    tokens.textContent = c?.cloud || used ? `${n(used)} / ${n(allowed)} jetons payants` : '';
    tokens.title = 'Jetons lus et écrits dans cette conversation par un service payant. La limite se règle dans les Réglages.';
    send.disabled = !!running;
    for (const b of log.querySelectorAll<HTMLButtonElement>('.chat-example')) b.disabled = !!running;
  }

  /** A menu above one of the bar's buttons. */
  function openMenu(from: HTMLElement, label: string, ...content: (Node | null)[]): void {
    menu.replaceChildren(...content.filter((x): x is Node => !!x));
    menu.setAttribute('aria-label', label);
    if (!menu.matches(':popover-open')) menu.showPopover();
    const r = from.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    const above = r.top > 260;
    menu.style.bottom = above ? `${innerHeight - r.top + 6}px` : 'auto';
    menu.style.top = above ? 'auto' : `${r.bottom + 6}px`;
    menu.style.maxHeight = `${(above ? r.top : innerHeight - r.bottom) - 16}px`;
    (menu.querySelector<HTMLElement>('[aria-current]') ?? menu.querySelector('button'))?.focus();
  }

  async function pickModel(): Promise<void> {
    if (preparing) return;
    await refresh().catch(() => {});
    showState();
    if (preparing) return;
    const now = choice();
    const group = (p: ChatProvider) => {
      const list = el('div', {}, el('p', { class: 'srcline' }, 'Recherche des modèles…'));
      const about = describe(p, '', '', false);
      void providerOf(p).models(AbortSignal.timeout(15_000)).then((models) => {
        list.replaceChildren(...(models.length ? models : []).map((m) => {
          const d = describe(p, m.id, m.name, m.remote);
          const can = toolsOf(p, m);
          const on = now?.provider === p && now.model === m.id;
          return el('button', { class: 'chat-pick', type: 'button', 'aria-current': on && 'true', onclick: () => { choose(p, m); menu.hidePopover(); input.focus(); } },
            el('span', { class: 'chat-pick-name' }, `${on ? '✓ ' : ''}${m.name}`),
            el('span', { class: 'chat-pick-note' }, [d.where !== about.where && d.goes, can === false ? 'sans outils : ne voit pas le projet' : can ? 'lit le projet' : 'outils non vérifiés'].filter(Boolean).join(' · ')));
        }));
        if (!models.length) list.append(el('p', { class: 'srcline' }, p === 'ollama' ? 'Ollama marche, sans aucun modèle installé.' : 'Aucun modèle sur ce serveur.'));
      }).catch((e: Error) => {
        list.replaceChildren(el('p', { class: 'srcline' }, p === 'ollama' ? 'Ollama ne répond pas : il n’est pas installé, ou pas démarré.' : e instanceof LlmError ? e.message : 'Pas de réponse en 15 secondes.'));
      });
      return el('section', {}, el('h3', {}, NAMES[p], el('span', {}, ` · ${about.goes}${about.cloud ? ', payant à l’usage' : ''}`)), list);
    };
    openMenu(model, 'Choisir le modèle',
      ...available().map(group),
      el('button', { class: 'btn', type: 'button', onclick: () => { menu.hidePopover(); openSettings('chat'); } }, known()?.lab ? 'Réglages de l’assistant' : 'Ajouter Claude, un serveur, un service…'));
  }

  // --- the conversation -------------------------------------------------------

  const skillButton = (k: Skill, cls: string) => el('button', { class: cls, type: 'button', title: k.description, onclick: () => {
    if (menu.matches(':popover-open')) menu.hidePopover();
    void ask(input.value.trim() || k.title, k);
  } }, k.title);

  function pickMethod(): void {
    openMenu(methods, 'Méthodes', el('p', { class: 'srcline' }, 'Un déroulé préparé pour l’assistant. Ce que vous avez écrit dans la barre le précise.'), ...SKILLS.map((k) => skillButton(k, 'chat-pick')));
  }

  function reset(): void {
    running?.abort();
    attach.forget(conversation);
    conversation = newConversation();
    history.begin();
    used = 0;
    allowed = getSettings().chatLimit;
    clear(log);
    log.append(el('div', { class: 'chat-empty' },
      el('p', { class: 'muted' }, 'Posez une question sur la parcelle ouverte. L’assistant lit les données de Polis et montre ses sources.'),
      el('div', { class: 'chat-row' }, ...EXAMPLES.map((q) => el('button', { class: 'btn chat-example', type: 'button', onclick: () => void ask(q) }, q))),
      el('p', { class: 'muted' }, 'Ou suivez une méthode :'),
      el('div', { class: 'chat-row' }, ...SKILLS.map((k) => skillButton(k, 'btn chat-example')))));
    showState();
  }

  /** A conversation of another day: shown as it was, and it can go on. */
  function reopen(t: Talk): void {
    reset();
    clear(log);
    conversation = goOn(t);
    used = t.paid;
    const here = app.dossier()?.parcel.id ?? '';
    const day = new Date(t.turns.at(-1)!.at).toLocaleDateString('fr-FR', { dateStyle: 'long' });
    const head = el('div', { class: 'chat-old', tabindex: -1 },
      el('strong', {}, `Conversation du ${day}${t.parcel ? `, parcelle ${t.parcel}` : ''}`),
      el('p', {}, 'Les extraits et les chiffres ci-dessous ont été lus ce jour-là : ils ont pu changer. Si vous continuez, l’assistant relit les règles et les données.'),
      t.parcel && here !== t.parcel ? el('p', { class: 'cf-doubt' }, here ? `La parcelle ouverte maintenant est ${here} : vos prochaines questions porteront sur elle.` : 'Aucune parcelle n’est ouverte maintenant.') : null);
    log.append(head, ...t.turns.flatMap(oldTurn), el('p', { class: 'chat-old-end' }, 'Fin de ce qui a été gardé'));
    showState();
    if (!expanded) expand(true);
    log.scrollTop = 0;
    head.focus({ preventScroll: true });
    live.textContent = `Conversation du ${day} ouverte, ${t.turns.length} ${t.turns.length > 1 ? 'questions' : 'question'}.`;
  }

  function situation(): string {
    const d = app.dossier();
    const w = app.workshop();
    const read = d?.rules.reduce((k, r) => k + (r.readings?.length ?? 0), 0) ?? 0;
    return [
      d && (read ? `Règlement lu par Polis : ${read} extraits disponibles.` : 'Règlement pas encore lu par Polis.'),
      w ? `Atelier volume ouvert, ${w.model.project.blocks.length === 1 ? `bâtiment de ${w.model.project.blocks[0].levels} niveaux` : `${w.model.project.blocks.length} volumes dessinés`}.` : 'Atelier volume fermé.',
    ].filter(Boolean).join(' ');
  }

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
        !who && (conversation.joined || attach.inUse()) ? el('p', { class: 'cf-doubt' }, p.asks ?? 'Un document est joint. Avez-vous demandé ce changement ?') : null,
        who ? el('p', { class: 'srcline' }, `Ce programme se présente sous le nom « ${who} ». Polis ne peut pas le vérifier : autorisez seulement si vous venez de le demander.`) : null,
        el('div', { class: 'actions' }, yes, no), wait);
      if (signal.aborted) return resolve(false);
      signal.addEventListener('abort', cancel);
      log.append(card);
      if (!expanded) expand(true);
      follow(true);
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
    follow();
  }

  /** Before the first question that leaves for the internet, once per service. */
  function askAgreement(c: Choice, files: boolean, moved: boolean, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Accord avant l’envoi sur internet' },
      el('p', { class: 'eyebrow' }, moved ? 'La destination a changé. Rien n’est encore parti là' : 'Avant le premier envoi'),
      el('strong', {}, `${c.name} répond sur internet, chez ${c.who}.`),
      el('ul', {},
        el('li', {}, 'Vos questions et ce que l’assistant lit partent chez ce service : parcelle, adresse, données du site, brief, dessin, extraits du règlement.'),
        el('li', {}, 'Vos notes de terrain et votre synthèse ne partent que si vous l’acceptez, à la première lecture.'),
        files ? el('li', {}, 'Les fichiers joints partent aussi : leur texte, leurs images, et les pages que l’assistant demandera ensuite. Ne joignez pas un document confidentiel.') : null,
        el('li', {}, 'N’y mettez pas de nom ni de donnée personnelle, par exemple dans le brief.'),
        el('li', {}, `Chaque question est payante, sur votre compte ${c.who}. Polis compte les jetons et s’arrête à ${n(allowed)} par conversation.`),
        c.provider === 'anthropic' ? el('li', {}, 'Anthropic garde les échanges un certain temps (30 jours pour certains modèles) : voir ses conditions.') : null),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Envoyer les questions sur internet, à ${c.name}`, () => { agree(c, files); card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); void pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    follow(true);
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
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); void pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    follow(true);
    live.textContent = `La destination a changé : ${c.name}, ${c.goes}. Rien n’est encore parti là.`;
    card.querySelector('button')!.focus();
  }

  /** The names of a linked folder, then the pages the model opens, would leave for the internet: asked once per folder. */
  function askFolder(c: Choice, go: () => void): void {
    const { id, name } = attach.folderNow();
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Accord pour le dossier lié' },
      el('p', { class: 'eyebrow' }, 'Dossier lié. Rien n’est encore parti'),
      el('strong', {}, `Laisser ${c.name} lire le dossier « ${name} » ?`),
      el('ul', {},
        el('li', {}, `Partent chez ${c.who}, sur internet : les noms des fichiers et des sous-dossiers, puis les pages des fichiers que l’assistant ouvre.`),
        el('li', {}, 'Ne partent pas : l’emplacement du dossier sur cet ordinateur, et les fichiers qu’il n’ouvre pas.'),
        el('li', {}, 'Vérifiez qu’il ne contient rien de confidentiel : « Voir la liste », sous la conversation.')),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Laisser ${c.name} lire le dossier lié`, () => { attach.agreeFolder(c, id); card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); void pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    follow(true);
    card.querySelector('button')!.focus();
  }

  /** Asks the person what must be decided before `c` receives anything; true when nothing is left to decide. */
  function mayGo(c: Choice, files: boolean, moved: boolean, question: string, skill?: Skill): boolean {
    if (!agreed(c, files)) askAgreement(c, files, moved, () => void ask(question, skill));
    else if (!mayRead(conversation, c.to)) askHistory(c, question, skill);
    else if (moved) askMoved(c, files, () => void ask(question, skill));
    else return true;
    return false;
  }
  /** The server answered that its address is another one than the bar said. */
  async function moved(question: string, skill?: Skill): Promise<void> {
    await refresh().catch(() => {});
    showState();
    const c = choice();
    if (!c) return void pickModel();
    mayGo(c, attach.leaving().length > 0, true, question, skill);
  }

  /** Another model, elsewhere: what was said before does not follow by itself. */
  function askHistory(c: Choice, question: string, skill?: Skill): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Changement de modèle' },
      el('p', { class: 'eyebrow' }, 'Vous avez changé de modèle'),
      el('strong', {}, `Envoyer aussi ce qui précède à ${c.name} (${c.goes}) ?`),
      el('p', {}, `Vos questions et les réponses de cette conversation n’ont pas encore été envoyées là.${conversation.files.length ? ` Il pourra aussi lire les fichiers joints : ${conversation.files.map((f) => f.name).join(', ')}.` : ''}`),
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => { reset(); void ask(question, skill); } }, 'Nouvelle conversation'),
        deliberate(el('button', { class: 'btn', type: 'button' }, 'Envoyer aussi l’historique'), `Envoyer aussi la conversation à ${c.name}`, () => { card.remove(); conversation.readers.push(c.to); void ask(question, skill); })));
    log.append(card);
    follow(true);
    card.querySelector('button')!.focus();
  }

  const failure = (e: unknown, c: Choice, question: string, skill?: Skill): HTMLElement => {
    const known = e instanceof LlmError ? e : new LlmError('server', (e as Error).message);
    live.textContent = `Erreur : ${known.message}`;
    return el('div', { class: 'vw-alert' },
      el('p', {}, known.message),
      known.kind === 'no-tools' ? el('p', {}, c.provider === 'ollama'
        ? 'Sans outils, le modèle ne voit aucune donnée de Polis et ne peut que deviner. Choisissez un modèle marqué « lit le projet ».'
        : 'Sans outils, le modèle ne voit aucune donnée de Polis et ne peut que deviner. Choisissez un autre modèle, ou activez les outils sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser ; avec llama.cpp : --jinja).') : null,
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => void ask(question, skill) }, 'Réessayer'),
        ['model', 'no-tools', 'no-images', 'credit', 'busy'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => void pickModel() }, 'Changer de modèle') : null,
        ['config', 'unreachable', 'auth'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages') : null));
  };

  const tools = () => (host ??= connectPolis(createTools({ ...app, document: draftsOnlyIf(() => !conversation.joined, app.document), approve: (p, signal) => approve(null, p, signal), changed }), keepsDrawing(app.workshop, (p, signal) => approve(null, p, signal))));

  /**
   * Everything that comes before a question leaves. Null when it does not: stopped, or the person has something
   * to decide, and a card says what.
   */
  async function before(seen: Choice, question: string, skill: Skill | undefined, blindOk: boolean, signal: AbortSignal): Promise<{ c: Choice; ready: Ready | null; folder?: FolderAccess; ability?: Ability } | null> {
    const talk = conversation;
    const leaving = attach.leaving();
    const stopped = new Promise<never>((_, no) => signal.addEventListener('abort', () => no(signal.reason), { once: true }));
    stopped.catch(() => {});
    const [c] = await Promise.race([Promise.all([check(seen), attach.sameFolder()]), stopped]);
    if (talk !== conversation) return null;
    showState();
    const withFiles = leaving.length > 0;
    const folder = attach.folder();
    if (!mayGo(c, withFiles || !!folder, c.to !== seen.to, question, skill)) return null;
    if (!attach.folderAgreed(c)) {
      askFolder(c, () => void ask(question, skill, blindOk));
      return null;
    }
    // Past the limit nothing leaves: the files wait in the tray.
    if (!withFiles || (c.cloud && used >= allowed)) {
      const ability = folder && await Promise.race([abilityOf(c, signal), stopped]).catch((e: unknown) => { if (signal.aborted) throw e; return undefined; });
      return talk === conversation ? { c, ready: null, folder, ability } : null;
    }
    // Reading takes time: another window may have changed the model, a button of the conversation the files.
    const different = () => {
      const now = choice();
      return changedSince({ to: c.to, model: c.model, files: leaving, talk }, { to: now?.to ?? '', model: now?.model ?? '', files: attach.leaving(), talk: conversation });
    };
    const ready = await Promise.race([attach.prepare(c, signal, blindOk, () => !different(), (blind) => void ask(question, skill, blind)), stopped]);
    const other = different();
    if (!other) return ready && { c, ready, folder, ability: ready.ability };
    if (other === 'where') {
      showState();
      const now = choice();
      if (now) mayGo(now, withFiles, true, question, skill);
    } else if (other === 'files') {
      const say = 'Les fichiers ont changé pendant la préparation. Rien n’est parti. Relisez la liste, puis envoyez de nouveau.';
      log.append(el('p', { class: 'chat-note' }, say));
      live.textContent = say;
      follow(true);
    }
    return null;
  }

  /** `blindOk`: the person agreed to send without what the model cannot see. */
  async function ask(raw: string, skill?: Skill, blindOk = false): Promise<void> {
    if (!running && attach.takePath(raw)) return void (input.value = '');
    const question = raw.trim() || (attach.count() ? 'Résume les documents joints.' : '');
    if (!question || running) return;
    if (!expanded) expand(true);
    const seen = shown;
    if (!seen) return void pickModel();
    const wait = attach.waits();
    if (wait) return void (live.textContent = attach.tray.querySelector('.cf-where')!.textContent = wait);
    const control = running = new AbortController();
    const mine = conversation;
    const saving = history.now();
    preparing = true;
    attach.lock(true);
    if (menu.matches(':popover-open')) menu.hidePopover();
    stop.hidden = false;
    send.hidden = true;
    live.textContent = attach.count() ? 'Préparation des fichiers.' : '';
    showState();
    const go = await before(seen, question, skill, blindOk, control.signal).catch((e: unknown) => {
      if (control.signal.aborted) {
        if (mine === conversation) live.textContent = 'Envoi annulé. Rien n’est parti.';
      } else if (e instanceof LlmError && e.kind === 'moved') void moved(question, skill);
      else { log.append(failure(e, seen, question, skill)); follow(true); }
      return null;
    });
    preparing = false;
    attach.lock(false);
    if (!go || control.signal.aborted) {
      if (running === control) running = null;
      const hadFocus = document.activeElement === stop;
      stop.hidden = true;
      send.hidden = false;
      if (hadFocus) input.focus();
      return showState();
    }
    const { c, ready, folder, ability } = go;
    if (ready) attach.take(ready.joined);
    log.querySelector('.chat-empty')?.remove();
    input.value = '';
    stop.hidden = false;
    send.hidden = true;
    showState();
    live.textContent = 'Question envoyée.';

    log.append(asked(question, skill?.title ?? ''));
    const at = new Date().toISOString();
    /** Where it was asked: another project may be open when the answer ends. */
    const home = openHere();
    const did: string[] = [];
    const read: string[] = [];
    let paid = 0;
    /** No answer to keep; its tokens still count when the conversation is opened again. */
    const cost = () => { if (paid && !known()?.lab) void history.add(saving, home, null, { readers: mine.readers, joined: mine.joined, own: mine.ownText.length > 0, paid }); };
    if (ready) log.append(attach.sentList(ready) ?? '');
    const steps = el('div', {});
    const text = el('div', {});
    const busy = el('p', { class: 'chat-step' }, 'Le modèle se prépare…');
    const main = el('div', { class: 'chat-main' }, steps, text, busy);
    const aside = el('div', { class: 'chat-aside' });
    const answer = el('article', { class: 'chat-a', 'aria-label': 'Réponse de l’assistant', 'aria-busy': 'true' }, main, aside);
    log.append(answer);
    follow(true);

    const started = Date.now();
    let doing = 'Le modèle se prépare';
    const tick = window.setInterval(() => { busy.textContent = `${doing}… ${Math.round((Date.now() - started) / 1000)} s`; }, 1000);
    const now = (what: string) => {
      if (what === doing) return;
      doing = what;
      busy.textContent = `${what}…`;
    };
    let frame = 0;
    let step: HTMLElement | null = null;
    const end = (...nodes: Node[]) => {
      window.clearInterval(tick);
      cancelAnimationFrame(frame);
      busy.remove();
      answer.removeAttribute('aria-busy');
      main.append(...nodes);
      if (running === control) running = null;
      if (mine !== conversation && running) return; // a new conversation was started
      const hadFocus = document.activeElement === stop;
      stop.hidden = true;
      send.hidden = false;
      if (hadFocus) input.focus();
      showState();
      follow();
    };

    try {
      const r = await runTurn({
        conversation: mine, question, method: skill?.body, llm: providerOf(c.provider, c.address).chat(c.model), rereader: providerOf(c.provider, c.address).chat(c.model, true), to: c.to, host: await tools(), joined: ready?.joined, folder, ability, signal: control.signal,
        parcelId: () => app.dossier()?.parcel.id ?? null,
        situation,
        mayAsk: () => !c.cloud || used < allowed,
        maySend: (title, what, signal) => approve(null, { title, details: [what[0].toUpperCase() + what.slice(1)], asks: 'Un document est joint. Avez-vous demandé cette recherche ?' }, signal),
        events: {
          progress({ checked, thinking }) {
            now(thinking ? 'Le modèle réfléchit' : 'Le modèle écrit');
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => { text.replaceChildren(renderAnswer(checked, attach.withRefs)); follow(); });
          },
          rereading() { now('Relecture des phrases sur les règles'); },
          toolStart(title, action, sentOut) {
            learnTools(c.provider, c.model, true);
            did.push(title);
            step = el('p', { class: 'chat-step' }, `Outil : ${title}${sentOut ? ` (${sentOut})` : ''}`);
            steps.append(step);
            now(action ? 'En attente de votre autorisation' : 'Lecture des données de Polis');
          },
          toolEnd(failed) {
            step?.append(failed ? ' – sans résultat' : ' ✓');
            now('Le modèle lit le résultat');
          },
          fileOpened(f) {
            if (read.includes(f.name)) return;
            read.push(f.name);
            steps.append(attach.openedLine(f));
          },
          used(u) {
            if (c.cloud) paid += u.input + u.output;
            if (!c.cloud || mine !== conversation) return;
            used += u.input + u.output;
            showState();
          },
        },
      });
      cancelAnimationFrame(frame);
      const notices = attach.notices(r.checked);
      const body = renderAnswer(r.checked, attach.withRefs, notices);
      const note = r.end === 'budget' ? END.budget! : r.doneBeforeStop ? 'Réponse arrêtée, mais le changement demandé était déjà fait.' : r.nothingDone ? 'Rien n’a été changé dans Polis.' : END[r.end] ?? (body.childElementCount ? '' : 'Le modèle n’a rien répondu. Reformulez la question.');
      text.replaceChildren();
      // An approval card may have been added below: keep the answer after it.
      if (answer !== log.lastElementChild && mine === conversation) log.append(answer);
      const more = r.end === 'budget' ? el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => { allowed += getSettings().chatLimit; more!.remove(); void ask(question, skill); } }, `Continuer : ${n(getSettings().chatLimit)} jetons de plus`)) : null;
      const rule = ruleAnswer(question, [...r.checked.cited, ...r.sources]);
      const where = lookInRules(refusals(r.checked), rule) && app.show
        ? el('div', { class: 'actions' }, el('button', { class: 'btn chat-where', type: 'button', onclick: () => app.show?.('rules') }, 'Ouvrir l’étape Règles')) : null;
      aside.append(...renderSources(r, rule?.extracts ?? []));
      const unread = r.unread && body.childElementCount ? 'La seconde relecture n’a pas abouti : une règle inventée a pu rester. Ne retenez aucune règle sans son extrait.' : '';
      end(...(rule ? [ruleBlock(rule)] : []), ...(body.childElementCount ? [body] : []), ...(note ? [el('p', { class: 'chat-note' }, note)] : []), ...(unread ? [el('p', { class: 'chat-note' }, unread)] : []), ...(more ? [more] : []), ...(where ? [where] : []),
        ...(body.childElementCount ? [el('p', { class: 'chat-by' }, `Texte écrit par ${c.name}, à vérifier. Les extraits viennent de Polis. Le filtre des phrases sur le PLU n’est pas encore validé.`)] : []));
      if (mine === conversation) live.textContent = `${note} Réponse : ${body.textContent}`;
      // As shown, after both checks.
      if (r.end === 'budget') cost();
      else if (!known()?.lab) {
        const turn: SavedTurn = {
          at, parcel: home.parcel, question: skill && question === skill.title ? '' : question, method: skill?.title ?? '', files: [...(ready?.joined.files.map((f) => f.name) ?? []), ...read], by: c.name, steps: did,
          checked: { ...r.checked, cited: kept(r.checked.cited), files: [] }, sources: kept(r.sources), rule: rule && { extracts: kept(rule.extracts), missing: rule.missing }, notes: [...notices.map((x) => x.textContent ?? ''), note, unread].filter(Boolean),
        };
        void history.add(saving, home, turn, { readers: mine.readers, joined: mine.joined, own: mine.ownText.length > 0, paid });
      }
    } catch (e) {
      cost();
      if (e instanceof LlmError && e.kind === 'no-tools') learnTools(c.provider, c.model, false);
      if (ready && mine === conversation) attach.giveBack(ready.joined);
      text.replaceChildren();
      const elsewhere = e instanceof LlmError && e.kind === 'moved' && mine === conversation;
      end(elsewhere ? el('p', { class: 'chat-note' }, (e as LlmError).message) : failure(e, c, question, skill));
      if (elsewhere) await moved(question, skill);
    }
  }

  // --- Claude, from its own program ---------------------------------------------

  /** Reads are one quiet line, in place; only a change opens the bar and asks. */
  let line: { key: string; count: number; node: HTMLElement } | null = null;
  void connectPolis(createTools({ ...app, document: draftsOnlyIf(() => false, app.document), approve: (p, signal) => approve(askedBy(signal) || 'sans nom', p, signal, () => acceptCall(signal)), changed }), keepsDrawing(app.workshop, (p, signal) => approve(askedBy(signal) || 'sans nom', p, signal, () => acceptCall(signal)))).then((tools) => startBridge(tools, {
    state(s) {
      const on = !!s?.clients.length;
      outside.hidden = !s?.on;
      outside.textContent = on ? `● ${s!.clients.join(', ')} : connecté` : '○ Claude : en attente';
      window.dispatchEvent(new CustomEvent('polis:mcp-state', { detail: s }));
    },
    call(title, client, done) {
      const key = `${client} : ${title}`;
      if (done === 'running') {
        log.querySelector('.chat-empty')?.remove();
        if (line?.key !== key || line.node !== log.lastElementChild) {
          line = { key, count: 0, node: el('p', { class: 'chat-step' }) };
          log.append(line.node);
        }
        line.count++;
      }
      if (line?.key === key) line.node.textContent = `${key}${line.count > 1 ? ` (${line.count} fois)` : ''}${done === 'running' ? '…' : done === 'ok' ? ' ✓' : ' – refusé ou sans résultat'}`;
      follow();
    },
  }));

  onClearChat(() => { attach.empty(); input.value = ''; reset(); });
  window.addEventListener('polis:settings', () => { allowed = Math.max(allowed, getSettings().chatLimit); showState(); });
  // Another tab changed the address or the model: the bar says it before the next question.
  window.addEventListener('storage', (e) => { if (e.key === null || e.key === TOLD || e.key === 'polis.settings') void refresh().catch(() => {}).then(showState); });
  window.addEventListener('polis:place', () => attach.moved());
  void refresh().then(moveOldSettings).catch(() => {}).then(showState);
  reset();
  expand(false);
  return { open: () => { expand(true); input.focus(); } };
}
