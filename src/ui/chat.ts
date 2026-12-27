/**
 * The assistant: a bar along the bottom of every screen, one line high until it is used. Model text
 * is only ever written as text nodes; sources come from the tool results, never from the model's words.
 */

import { getSettings, type ChatProvider } from '../config';
import { acceptCall, askedBy, startBridge } from '../chat/bridge';
import { REFUSED, refusals, type Checked } from '../chat/guard';
import { LlmError } from '../chat/llm';
import { MAX_ROUNDS, mayRead, newConversation, runTurn, type TurnResult } from '../chat/loop';
import { connectPolis, type ToolHost } from '../chat/mcp';
import { agree, agreed, available, checked as check, choice, choose, describe, known, learnTools, moveOldSettings, NAMES, providerOf, refresh, toolsOf, type Choice } from '../chat/providers';
import { createTools, type AppContext, type ChatSource, type Proposal } from '../chat/tools';
import { SKILLS, type Skill } from '../skills';
import { deliberate } from './deliberate';
import { clear, el } from './dom';
import { openSettings } from './settings';

const EXAMPLES = ['Présente la parcelle et son zonage.', 'Que dit le règlement sur la hauteur ?', 'D’où vient le vent en hiver ?'];

// --- model text → DOM --------------------------------------------------------

/** Bold only; everything else of the model's markdown stays plain text. */
function inline(text: string): Node[] {
  return text.split(/(\*\*[^*\n]+\*\*)/).filter(Boolean).map((t) => (/^\*\*.+\*\*$/.test(t) ? el('strong', {}, t.slice(2, -2)) : document.createTextNode(t)));
}

export function renderAnswer(checked: Checked): HTMLElement {
  const box = el('div', { class: 'chat-text' });
  const why = refusals(checked);
  let list: HTMLElement | null = null;
  let listTag = '';
  for (const line of checked.lines) {
    const first = line[0]?.text ?? '';
    const bullet = /^\s*(?:[-–—*•]|(\d+)[.)])\s+/.exec(first);
    const head = /^\s*#{1,6}\s+/.exec(first);
    const mark = (bullet ?? head)?.[0].length ?? 0;
    const nodes = line.flatMap((p, i): Node[] => (p.refused ? [] : inline(i === 0 ? p.text.slice(mark) : p.text)));
    if (!nodes.some((x) => x.textContent!.trim())) {
      continue; // a blank or withheld line does not end a list
    }
    if (bullet) {
      const tag = bullet[1] ? 'ol' : 'ul';
      if (listTag !== tag) {
        list = el(tag, bullet[1] ? { start: bullet[1] } : {});
        listTag = tag;
        box.append(list);
      }
      list!.append(el('li', {}, ...nodes));
    } else {
      listTag = '';
      box.append(el('p', {}, ...(head ? [el('strong', {}, ...nodes)] : nodes)));
    }
  }
  // Written by Polis, word for word from the extract.
  for (const c of checked.conditions) box.append(el('p', { class: 'chat-condition' }, `L’extrait comporte une exception ou une condition : « ${c} »`));
  if (why.length) box.append(el('p', { class: 'chat-refused' }, `– Texte du modèle retiré : ${why.map((w) => REFUSED[w]).join(' ; ')}.`));
  return box;
}

function sourceCard(s: ChatSource): HTMLElement {
  const safe = s.url && /^https?:\/\//i.test(s.url) ? s.url : null;
  const cite = el('span', { class: 'cite' },
    [s.article && s.kind === 'extrait' && `art. ${s.article}`, s.page && `p. ${s.page} du PDF`, s.document].filter(Boolean).join(' · '),
    safe ? ' · ' : '', safe && el('a', { href: safe, target: '_blank', rel: 'noopener noreferrer' }, 'document'),
    !safe && s.kind === 'extrait' ? ' · lien non fourni par le GPU' : '');
  if (s.kind === 'donnee') {
    return el('p', { class: 'chat-data' }, safe ? el('a', { href: safe, target: '_blank', rel: 'noopener noreferrer' }, s.label) : s.label, s.status ? ` · ${s.status}` : '');
  }
  return el('div', { class: 'reading' },
    el('div', { class: 'chat-source-head' }, el('strong', {}, s.label, s.value ? ` : ${s.value}` : ''), el('span', { class: 'rstatus' }, s.status ?? '')),
    s.scope ? el('div', { class: 'rscope' }, s.scope) : null,
    el('blockquote', { class: 'quote' }, s.quote ?? '', cite));
}

const same = (a: ChatSource, b: ChatSource) => a.quote === b.quote && a.label === b.label && a.url === b.url && a.article === b.article;
const unique = (list: ChatSource[]) => list.filter((s, i) => list.findIndex((x) => same(x, s)) === i);

function renderSources(r: TurnResult): HTMLElement[] {
  const cited = unique(r.checked.cited);
  const rest = unique(r.sources).filter((s) => !cited.some((c) => same(c, s)));
  const extracts = rest.filter((s) => s.kind !== 'donnee');
  const data = rest.filter((s) => s.kind === 'donnee');
  const fold = (title: string, list: ChatSource[], open: boolean) =>
    el('details', { class: 'rule chat-sources', open }, el('summary', {}, el('span', {}, `${title} (${list.length})`)), ...list.map(sourceCard));
  return [
    ...(cited.length ? [fold('Extraits qui portent ces chiffres ou articles', cited, true)] : []),
    ...(extracts.length ? [fold(cited.length ? 'Autres extraits lus' : 'Extraits lus', extracts, !cited.length && extracts.length < 4)] : []),
    ...(data.length ? [el('div', { class: 'chat-origin' }, el('p', { class: 'eyebrow' }, 'Données utilisées'), ...data.map(sourceCard))] : []),
  ];
}

const END: Partial<Record<TurnResult['end'], string>> = {
  stopped: 'Réponse arrêtée.',
  cut: 'Réponse coupée : le serveur a atteint sa longueur maximale.',
  limit: `Limite de ${MAX_ROUNDS} étapes atteinte. Posez une question plus précise.`,
  budget: 'Limite de jetons de cette conversation atteinte : rien de plus n’a été demandé au modèle.',
  'raw-tools': 'Le serveur renvoie les appels d’outils sans les interpréter. Réglez l’analyse des outils sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser).',
};

// --- the bar -----------------------------------------------------------------

/** Height of the closed bar, as in chat-dock.css. */
const CLOSED = 52;
const HEIGHT = 'polis.chatHeight';
const clampHeight = (h: number) => Math.round(Math.max(200, Math.min(h, innerHeight * 0.7, innerHeight - 240)));
const icon = (d: string) => {
  const box = el('span', { class: 'chat-icon', 'aria-hidden': 'true' });
  box.innerHTML = `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`; // fixed drawings below, never outside text
  return box;
};
/** Before « Autoriser » works: a click meant for something else must not land on it. */
const READ_MS = 700;
const n = (v: number) => v.toLocaleString('fr-FR');

export interface ChatDock { open(): void }

export function createChat(root: HTMLElement, app: Omit<AppContext, 'approve' | 'changed'>): ChatDock {
  let conversation = newConversation();
  let running: AbortController | null = null;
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
  const form = el('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); void ask(input.value); } }, model, input, send, stop, toggle);
  const handle = el('div', { class: 'chat-handle', role: 'separator', tabindex: 0, 'aria-orientation': 'horizontal', 'aria-label': 'Hauteur de l’assistant', 'aria-controls': 'chat-panel', 'aria-valuemin': 200 });
  const panel = el('div', { id: 'chat-panel', class: 'chat-panel', hidden: true },
    handle,
    el('header', { class: 'chat-head' },
      el('h2', {}, 'Assistant'),
      el('p', { class: 'chat-legal' }, 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel : vous seul la retenez, dans l’étape Règles.'),
      outside, tokens, methods,
      el('button', { class: 'btn', type: 'button', onclick: () => { reset(); input.focus(); } }, 'Nouvelle conversation'),
      el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages')),
    log);
  const menu = el('div', { class: 'chat-menu', popover: 'auto', role: 'dialog' });
  root.append(panel, form, menu, live);

  // --- size and place ---------------------------------------------------------

  let height = clampHeight(Number(localStorage.getItem(HEIGHT)) || innerHeight * 0.42);
  /** The other screens end where the bar starts: they read this height (chat-dock.css). */
  function place(): void {
    height = clampHeight(height);
    document.documentElement.style.setProperty('--chat-h', `${expanded ? height : CLOSED}px`);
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
      const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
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
      e.preventDefault(); // else the maps window would close
      if (expanded) expand(false);
      else input.blur();
    }
  }, { capture: true });

  // The maps window is above everything else and blocks what is under it: the bar moves into it, then back.
  const follows = new MutationObserver(() => {
    const at = document.querySelector<HTMLElement>('dialog.cm[open]') ?? document.body;
    if (root.parentElement === at) return;
    const top = log.scrollTop;
    const focused = root.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    at.append(root);
    log.scrollTop = top;
    focused?.focus();
  });
  follows.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });

  /** Stay at the bottom, unless the reader has scrolled up. */
  function follow(force = false): void {
    if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 120) log.scrollTop = log.scrollHeight;
  }

  // --- who answers ------------------------------------------------------------

  function showState(): void {
    const c = choice();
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
    await refresh().catch(() => {});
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
    conversation = newConversation();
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
  function approve(who: string | null, p: Proposal, signal: AbortSignal, accept: () => Promise<boolean> = async () => true): Promise<boolean> {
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
      const cancel = () => settle(false, '– Demande annulée, ou restée sans réponse. Rien n’a été changé');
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
  function askAgreement(c: Choice, go: () => void): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Accord avant l’envoi sur internet' },
      el('p', { class: 'eyebrow' }, 'Avant le premier envoi'),
      el('strong', {}, `${c.name} répond sur internet, chez ${c.who}.`),
      el('ul', {},
        el('li', {}, 'Vos questions et ce que l’assistant lit partent chez ce service : parcelle, adresse, données du site, brief, dessin, extraits du règlement.'),
        el('li', {}, 'N’y mettez pas de nom ni de donnée personnelle, par exemple dans le brief.'),
        el('li', {}, `Chaque question est payante, sur votre compte ${c.who}. Polis compte les jetons et s’arrête à ${n(allowed)} par conversation.`),
        c.provider === 'anthropic' ? el('li', {}, 'Anthropic garde les échanges un certain temps (30 jours pour certains modèles) : voir ses conditions.') : null),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn primary', type: 'button' }, 'J’accepte, envoyer'), `Envoyer les questions sur internet, à ${c.name}`, () => { agree(c); card.remove(); go(); }),
        el('button', { class: 'btn', type: 'button', onclick: () => { card.remove(); void pickModel(); } }, 'Choisir un autre modèle')));
    log.append(card);
    follow(true);
    card.querySelector('button')!.focus();
  }

  /** Another model, elsewhere: what was said before does not follow by itself. */
  function askHistory(c: Choice, question: string, skill?: Skill): void {
    log.querySelector('.chat-consent')?.remove();
    const card = el('div', { class: 'chat-ask chat-consent', role: 'group', 'aria-label': 'Changement de modèle' },
      el('p', { class: 'eyebrow' }, 'Vous avez changé de modèle'),
      el('strong', {}, `Envoyer aussi ce qui précède à ${c.name} (${c.goes}) ?`),
      el('p', {}, 'Vos questions et les réponses de cette conversation n’ont pas encore été envoyées là.'),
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
        ['model', 'no-tools', 'credit', 'busy'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => void pickModel() }, 'Changer de modèle') : null,
        ['config', 'unreachable', 'auth'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages') : null));
  };

  let checking = false;
  async function ask(raw: string, skill?: Skill): Promise<void> {
    const question = raw.trim();
    if (!question || running || checking) return;
    if (!expanded) expand(true);
    const chosen = choice();
    if (!chosen) return void pickModel();
    checking = true;
    const c = await check(chosen).catch((e: unknown) => {
      log.append(failure(e, chosen, question, skill));
      follow(true);
      return null;
    });
    checking = false;
    if (!c) return;
    if (!agreed(c)) return askAgreement(c, () => void ask(question, skill));
    if (!mayRead(conversation, c.to)) return askHistory(c, question, skill);
    const control = running = new AbortController();
    const mine = conversation;
    log.querySelector('.chat-empty')?.remove();
    input.value = '';
    stop.hidden = false;
    send.hidden = true;
    showState();
    live.textContent = 'Question envoyée.';

    log.append(el('p', { class: 'chat-q' }, el('span', { class: 'sr-only' }, 'Vous : '), skill ? `${skill.title}${question === skill.title ? '' : ` : ${question}`}` : question));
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
      host ??= connectPolis(createTools({ ...app, approve: (p, signal) => approve(null, p, signal), changed }));
      const r = await runTurn({
        conversation: mine, question, method: skill?.body, llm: providerOf(c.provider).chat(c.model), to: c.to, host: await host, signal: control.signal,
        parcelId: () => app.dossier()?.parcel.id ?? null,
        situation,
        mayAsk: () => !c.cloud || used < allowed,
        events: {
          progress({ checked, thinking }) {
            now(thinking ? 'Le modèle réfléchit' : 'Le modèle écrit');
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => { text.replaceChildren(renderAnswer(checked)); follow(); });
          },
          toolStart(title, action, sentOut) {
            learnTools(c.provider, c.model, true);
            step = el('p', { class: 'chat-step' }, `Outil : ${title}${sentOut ? ` (${sentOut})` : ''}`);
            steps.append(step);
            now(action ? 'En attente de votre autorisation' : 'Lecture des données de Polis');
          },
          toolEnd(failed) {
            step?.append(failed ? ' – sans résultat' : ' ✓');
            now('Le modèle lit le résultat');
          },
          used(u) {
            if (!c.cloud || mine !== conversation) return;
            used += u.input + u.output;
            showState();
          },
        },
      });
      cancelAnimationFrame(frame);
      const body = renderAnswer(r.checked);
      const note = r.end === 'budget' ? END.budget! : r.doneBeforeStop ? 'Réponse arrêtée, mais le changement demandé était déjà fait.' : r.nothingDone ? 'Rien n’a été changé dans Polis.' : END[r.end] ?? (body.childElementCount ? '' : 'Le modèle n’a rien répondu. Reformulez la question.');
      text.replaceChildren();
      // An approval card may have been added below: keep the answer after it.
      if (answer !== log.lastElementChild && mine === conversation) log.append(answer);
      const more = r.end === 'budget' ? el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => { allowed += getSettings().chatLimit; more!.remove(); void ask(question, skill); } }, `Continuer : ${n(getSettings().chatLimit)} jetons de plus`)) : null;
      aside.append(...renderSources(r));
      end(...(body.childElementCount ? [body] : []), ...(note ? [el('p', { class: 'chat-note' }, note)] : []), ...(more ? [more] : []),
        ...(body.childElementCount ? [el('p', { class: 'chat-by' }, `Texte écrit par ${c.name}, à vérifier. Les extraits viennent de Polis.`)] : []));
      if (mine === conversation) live.textContent = `${note} Réponse : ${body.textContent}`;
    } catch (e) {
      if (e instanceof LlmError && e.kind === 'no-tools') learnTools(c.provider, c.model, false);
      text.replaceChildren();
      end(failure(e, c, question, skill));
    }
  }

  // --- Claude, from its own program ---------------------------------------------

  /** Reads are one quiet line, in place; only a change opens the bar and asks. */
  let line: { key: string; count: number; node: HTMLElement } | null = null;
  void connectPolis(createTools({ ...app, approve: (p, signal) => approve(askedBy(signal) || 'sans nom', p, signal, () => acceptCall(signal)), changed })).then((tools) => startBridge(tools, {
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

  window.addEventListener('polis:settings', () => { allowed = Math.max(allowed, getSettings().chatLimit); showState(); });
  void refresh().then(moveOldSettings).catch(() => {}).then(showState);
  reset();
  expand(false);
  return { open: () => { expand(true); input.focus(); } };
}
