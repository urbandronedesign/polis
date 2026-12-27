/**
 * Assistant panel, beside the map and the workshop. Model text is only ever written as
 * text nodes; sources come from the tool results, never from the model's words.
 */

import { getSettings } from '../config';
import { REFUSED, refusals, type Checked } from '../chat/guard';
import { LlmError, streamChat } from '../chat/llm';
import { MAX_ROUNDS, newConversation, runTurn, type TurnResult } from '../chat/loop';
import { connectPolis, type ToolHost } from '../chat/mcp';
import { createTools, type AppContext, type ChatSource, type Proposal } from '../chat/tools';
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
  'raw-tools': 'Le serveur renvoie les appels d’outils sans les interpréter. Réglez l’analyse des outils sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser).',
};

// --- panel -------------------------------------------------------------------

export interface ChatPanel { open(): void }

export function createChat(root: HTMLElement, app: Omit<AppContext, 'approve'>, onClose: () => void): ChatPanel {
  let conversation = newConversation();
  let running: AbortController | null = null;
  let host: Promise<ToolHost> | null = null;

  const log = el('div', { class: 'chat-log', tabindex: 0, role: 'group', 'aria-label': 'Conversation' });
  const live = el('p', { class: 'sr-only', role: 'status' });
  const state = el('p', { class: 'chat-state srcline' });
  const input = el('textarea', { id: 'chat-input', class: 'inp', rows: 3, maxlength: 4000 });
  const send = el('button', { class: 'btn primary', type: 'submit' }, 'Envoyer');
  const stop = el('button', { class: 'btn', type: 'button', hidden: true, onclick: () => running?.abort() }, 'Arrêter');
  const fresh = el('button', { class: 'btn', type: 'button', onclick: () => reset() }, 'Nouvelle conversation');
  const form = el('form', { class: 'chat-form', onsubmit: (e) => { e.preventDefault(); void ask(input.value); } },
    el('label', { for: 'chat-input', class: 'eyebrow' }, 'Votre question'), input,
    el('div', { class: 'actions' }, send, stop, fresh),
    el('p', { class: 'chat-legal' }, 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel. Vous seul retenez une règle, dans le dossier.'));

  root.append(
    el('header', { class: 'chat-head' },
      el('h2', { id: 'chat-title' }, 'Assistant'),
      el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages'),
      el('button', { class: 'btn', type: 'button', onclick: () => onClose() }, 'Fermer')),
    state, log, form, live);

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  // Ctrl+Z in this panel is for its text field; the workshop listens on the whole document.
  root.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) e.stopPropagation();
    if (e.key === 'Escape') onClose();
  });

  const configured = () => {
    const s = getSettings();
    return !!s.chatUrl.trim() && !!s.chatModel.trim();
  };

  function showState(): void {
    const s = getSettings();
    clear(state);
    if (configured()) {
      state.append('Modèle ', el('span', { class: 'mono' }, s.chatModelName || s.chatModel), ' · ', el('span', { class: 'mono' }, s.chatUrl));
    } else {
      state.append(el('strong', {}, 'Serveur non réglé. '), 'Indiquez l’adresse et le modèle de votre serveur LLM local. ',
        el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Régler le serveur'));
    }
    send.disabled = !configured() || !!running;
    for (const b of log.querySelectorAll<HTMLButtonElement>('.chat-example')) b.disabled = send.disabled;
  }

  function reset(): void {
    running?.abort();
    conversation = newConversation();
    clear(log);
    log.append(el('div', { class: 'chat-empty' },
      el('p', { class: 'muted' }, 'Posez une question sur la parcelle ouverte. L’assistant lit les données de Polis et montre ses sources.'),
      ...EXAMPLES.map((q) => el('button', { class: 'btn chat-example', type: 'button', onclick: () => void ask(q) }, q))));
    showState();
    input.focus();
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

  /** The click every action waits for. Refused when the answer is stopped. */
  function approve(p: Proposal, signal: AbortSignal): Promise<boolean> {
    return new Promise((resolve) => {
      const settle = (ok: boolean) => {
        signal.removeEventListener('abort', cancel);
        const hadFocus = card.contains(document.activeElement);
        card.replaceChildren(el('p', { class: 'chat-step' }, `${ok ? '✓ Autorisé' : '– Refusé'} : ${p.title}. ${p.details.join(' ; ')}`));
        if (hadFocus) input.focus();
        resolve(ok);
      };
      const cancel = () => settle(false);
      const card = el('div', { class: 'chat-ask', role: 'group', 'aria-label': `Autorisation : ${p.title}` },
        el('p', { class: 'eyebrow' }, 'À autoriser'),
        el('strong', {}, p.title),
        el('ul', {}, ...p.details.map((d) => el('li', {}, d))),
        el('div', { class: 'actions' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => settle(true) }, 'Autoriser'),
          el('button', { class: 'btn', type: 'button', onclick: () => settle(false) }, 'Refuser')));
      if (signal.aborted) return resolve(false);
      signal.addEventListener('abort', cancel);
      log.append(card);
      follow(true);
      live.textContent = `Autorisation demandée : ${p.title}. ${p.details.join('. ')}`;
    });
  }

  /** Stay at the bottom, unless the reader has scrolled up. */
  function follow(force = false): void {
    if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 120) log.scrollTop = log.scrollHeight;
  }

  async function ask(raw: string): Promise<void> {
    const question = raw.trim();
    if (!question || running || !configured()) return;
    const control = running = new AbortController();
    const mine = conversation;
    log.querySelector('.chat-empty')?.remove();
    input.value = '';
    send.disabled = true;
    stop.hidden = false;
    live.textContent = 'Question envoyée.';

    log.append(el('p', { class: 'chat-q' }, el('span', { class: 'sr-only' }, 'Vous : '), question));
    const steps = el('div', {});
    const text = el('div', {});
    const busy = el('p', { class: 'chat-step' }, 'Le modèle se prépare…');
    const answer = el('article', { class: 'chat-a', 'aria-label': 'Réponse de l’assistant', 'aria-busy': 'true' }, steps, text, busy);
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
      answer.append(...nodes);
      if (running === control) running = null;
      if (mine !== conversation) return; // a new conversation was started
      stop.hidden = true;
      showState();
      follow();
    };

    try {
      host ??= connectPolis(createTools({ ...app, approve }));
      const r = await runTurn({
        conversation: mine, question, llm: streamChat, host: await host, signal: control.signal,
        parcelId: () => app.dossier()?.parcel.id ?? null,
        situation,
        events: {
          progress({ checked, thinking }) {
            now(thinking ? 'Le modèle réfléchit' : 'Le modèle écrit');
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => { text.replaceChildren(renderAnswer(checked)); follow(); });
          },
          toolStart(title, action) {
            step = el('p', { class: 'chat-step' }, `Outil : ${title}`);
            steps.append(step);
            now(action ? 'En attente de votre autorisation' : 'Lecture des données de Polis');
          },
          toolEnd(failed) {
            step?.append(failed ? ' – sans résultat' : ' ✓');
            now('Le modèle lit le résultat');
          },
        },
      });
      cancelAnimationFrame(frame);
      const body = renderAnswer(r.checked);
      const note = r.nothingDone ? 'Rien n’a été changé dans Polis.' : END[r.end] ?? (body.childElementCount ? '' : 'Le modèle n’a rien répondu. Reformulez la question.');
      // An approval card may have been added below: keep the answer after it.
      text.replaceChildren();
      if (answer !== log.lastElementChild && mine === conversation) log.append(answer);
      end(...(body.childElementCount ? [body] : []), ...(note ? [el('p', { class: 'chat-note' }, note)] : []), ...renderSources(r),
        ...(body.childElementCount ? [el('p', { class: 'chat-by' }, 'Texte écrit par le modèle, à vérifier. Les extraits viennent de Polis.')] : []));
      if (mine === conversation) live.textContent = `${note} Réponse : ${body.textContent}`;
    } catch (e) {
      const known = e instanceof LlmError ? e : new LlmError('server', (e as Error).message);
      if (!(e instanceof LlmError)) host = null;
      text.replaceChildren();
      end(el('div', { class: 'vw-alert' },
        el('p', {}, known.message),
        known.kind === 'no-tools' ? el('p', {}, 'Sans outils, le modèle ne voit aucune donnée de Polis et ne peut que deviner. Choisissez un modèle qui gère les outils, ou activez-les sur le serveur (avec vLLM : --enable-auto-tool-choice et --tool-call-parser ; avec llama.cpp : --jinja).') : null,
        el('div', { class: 'actions' },
          el('button', { class: 'btn', type: 'button', onclick: () => void ask(question) }, 'Réessayer'),
          ['config', 'unreachable', 'auth', 'model', 'no-tools'].includes(known.kind) ? el('button', { class: 'btn', type: 'button', onclick: () => openSettings('chat') }, 'Réglages') : null)));
      if (mine === conversation) live.textContent = `Erreur : ${known.message}`;
    }
  }

  window.addEventListener('polis:settings', showState);
  reset();
  return { open: () => { showState(); input.focus(); } };
}
