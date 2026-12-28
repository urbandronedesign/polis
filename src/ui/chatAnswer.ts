/**
 * One answer of the assistant, as it is shown: just written, or opened again from the history. Model text is only ever
 * written as text nodes; sources come from the tool results, never from the model's words.
 */

import { type RuleAnswer } from '../chat/answers';
import { REFUSED, refusals, type Checked } from '../chat/guard';
import type { SavedTurn } from '../chat/history';
import type { ChatSource } from '../chat/tools';
import { el } from './dom';

// --- model text → DOM --------------------------------------------------------

/** Bold only; everything else of the model's markdown stays plain text. `refs`: the references to joined files. */
function inline(text: string, refs: Refs): Node[] {
  return text.split(/(\*\*[^*\n]+\*\*)/).filter(Boolean).flatMap((t) => (/^\*\*.+\*\*$/.test(t) ? [el('strong', {}, ...refs(t.slice(2, -2)))] : refs(t)));
}
type Refs = (text: string) => Node[];

export function renderAnswer(checked: Checked, refs: Refs = (t) => [document.createTextNode(t)], notices: HTMLElement[] = []): HTMLElement {
  const box = el('div', { class: 'chat-text' });
  const why = refusals(checked);
  let list: HTMLElement | null = null;
  let listTag = '';
  for (const line of checked.lines) {
    const first = line[0]?.text ?? '';
    const bullet = /^\s*(?:[-–—*•]|(\d+)[.)])\s+/.exec(first);
    const head = /^\s*#{1,6}\s+/.exec(first);
    const mark = (bullet ?? head)?.[0].length ?? 0;
    const nodes = line.flatMap((p, i): Node[] => (p.refused ? [] : p.official ? [document.createTextNode(i === 0 ? p.text.slice(mark) : p.text)] : inline(i === 0 ? p.text.slice(mark) : p.text, refs)));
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
  box.append(...notices);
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

/** Written by Polis: what the règlement says on what was asked, or that nothing read says it. */
export function ruleBlock(a: RuleAnswer): HTMLElement {
  const others = (s: ChatSource) => (s.conditions ?? []).filter((c) => !s.quote?.includes(c));
  return el('section', { class: 'chat-rule', 'aria-label': 'Règle lue par Polis' },
    ...(a.extracts.length ? [el('p', { class: 'eyebrow' }, 'Lu par Polis dans les documents officiels, mot pour mot')] : []),
    ...a.extracts.flatMap((s) => [sourceCard(s), ...others(s).map((c) => el('p', { class: 'chat-condition' }, `Exception ou condition : « ${c} »`))]),
    ...(a.missing.length ? [el('p', { class: 'chat-missing' }, el('strong', {}, 'Non déterminé'), ` : aucun extrait lu pour cette question ne parle de ces sujets : ${a.missing.join(', ')}.`)] : []));
}

export function renderSources(r: { checked: Checked; sources: ChatSource[] }, shown: ChatSource[]): HTMLElement[] {
  const cited = unique(r.checked.cited).filter((s) => !shown.some((c) => same(c, s)));
  const rest = unique(r.sources).filter((s) => !shown.some((c) => same(c, s)) && !cited.some((c) => same(c, s)));
  const extracts = rest.filter((s) => s.kind !== 'donnee');
  const data = rest.filter((s) => s.kind === 'donnee');
  const fold = (title: string, list: ChatSource[], open: boolean) =>
    el('details', { class: 'rule chat-sources', open }, el('summary', {}, el('span', {}, `${title} (${list.length})`)), ...list.map(sourceCard));
  return [
    ...(cited.length ? [fold('Extraits qui portent ces chiffres ou articles', cited, true)] : []),
    ...(extracts.length ? [fold(cited.length || shown.length ? 'Autres extraits lus' : 'Extraits lus', extracts, !cited.length && !shown.length && extracts.length < 4)] : []),
    ...(data.length ? [el('div', { class: 'chat-origin' }, el('p', { class: 'eyebrow' }, 'Données utilisées'), ...data.map(sourceCard))] : []),
  ];
}

/** The person's question. */
export const asked = (question: string, method: string): HTMLElement =>
  el('p', { class: 'chat-q' }, el('span', { class: 'sr-only' }, 'Vous : '), method && question !== method ? (question ? `${method} : ${question}` : method) : question);

/** An answer of another day. Nothing in it can be clicked except the links of its sources: its files are gone. */
export function oldTurn(t: SavedTurn): HTMLElement[] {
  const body = renderAnswer(t.checked);
  const when = new Date(t.at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
  return [
    asked(t.question, t.method),
    ...(t.files.length ? [el('p', { class: 'chat-step' }, `Fichiers joints alors : ${t.files.join(', ')}. Polis ne les a pas gardés.`)] : []),
    el('article', { class: 'chat-a', 'aria-label': `Réponse du ${when}` },
      el('div', { class: 'chat-main' },
        ...t.steps.map((s) => el('p', { class: 'chat-step' }, `Outil : ${s}`)),
        t.rule ? ruleBlock(t.rule) : null, body.childElementCount ? body : null,
        ...t.notes.map((n) => el('p', { class: 'chat-note' }, n)),
        el('p', { class: 'chat-by' }, `Texte écrit par ${t.by || 'un modèle'} le ${when}, à vérifier. Les extraits viennent de Polis, lus ce jour-là.`)),
      el('div', { class: 'chat-aside' }, ...renderSources(t, t.rule?.extracts ?? []))),
  ];
}
