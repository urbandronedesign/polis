/**
 * Brief intake form + agent-review panel (Milestone D). One panel: the studio
 * enters the programme/goal, runs the review, and sees red-flags + questions +
 * the rough capacity check, with a button to export the feasibility config.
 */

import { el } from './dom';
import type { Brief, BriefUse } from '../brief/brief';
import type { BriefReview, RedFlag } from '../agent/review';
import { SHOW_CAPACITY } from '../config';
import type { RoughVerdict } from '../brief/capacity';

export interface BriefHandlers {
  onChange(patch: Partial<Brief>): void;
  onAnalyze(): void;
  onExportConfig(): void;
  onBack(): void;
}

const USE_LABELS: Record<BriefUse, string> = {
  residential_sale: 'Logement (vente)',
  residential_rent: 'Logement (locatif)',
  office: 'Bureau',
  retail: 'Commerce',
  mixed: 'Mixte',
};

const VERDICT_LABEL: Record<RoughVerdict, string> = {
  fits: 'Tient',
  tight: 'Serré',
  infeasible: 'Infaisable',
  indeterminate: 'Indéterminé',
};

/** Label tied to its field; the unit keeps its case (m², not M²). */
function labelled(label: string, input: HTMLElement, unit = ''): HTMLElement {
  input.id = `brief-${label.toLowerCase().replace(/[^a-zà-ÿ]+/g, '-')}`;
  return el('div', { class: 'field' },
    el('label', { for: input.id }, label, unit && el('span', { class: 'unit' }, ` (${unit})`)), input);
}

function numField(label: string, value: number | null, unit: string, on: (v: number | null) => void): HTMLElement {
  const input = el('input', {
    class: 'inp',
    type: 'number',
    value: value ?? '',
    oninput: (e) => {
      const raw = (e.target as HTMLInputElement).value;
      on(raw === '' ? null : Number(raw));
    },
  });
  return labelled(label, input, unit);
}

function textField(label: string, value: string, rows: number, on: (v: string) => void): HTMLElement {
  const ta = el('textarea', {
    class: 'inp',
    rows,
    style: 'resize:vertical',
    oninput: (e) => on((e.target as HTMLTextAreaElement).value),
  }) as HTMLTextAreaElement;
  ta.value = value;
  return labelled(label, ta);
}

function useField(value: BriefUse, on: (v: BriefUse) => void): HTMLElement {
  const sel = el('select', {
    class: 'inp',
    onchange: (e) => on((e.target as HTMLSelectElement).value as BriefUse),
  }) as HTMLSelectElement;
  for (const [k, lbl] of Object.entries(USE_LABELS)) {
    const opt = el('option', { value: k }, lbl) as HTMLOptionElement;
    if (k === value) opt.selected = true;
    sel.append(opt);
  }
  return labelled('Destination', sel);
}

function flagCard(f: RedFlag): HTMLElement {
  return el('div', { class: `flag ${f.severity}` },
    el('div', { class: 'ftitle' }, f.title),
    el('div', { class: 'fdetail' }, f.detail));
}

function renderReview(review: BriefReview): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  const cap = review.capacity;
  box.append(el('h3', { class: 'eyebrow' }, 'Revue du brief (indicative)'));
  if (cap) box.append(
    el('div', { style: 'display:flex;align-items:center;gap:10px;margin-bottom:8px' },
      el('span', { class: `verdict-badge ${cap.verdict}` }, VERDICT_LABEL[cap.verdict]),
      el('span', { class: 'mono', style: 'font-size:12px;color:var(--muted)' },
        cap.sdpMaxM2 != null ? `enveloppe ~${cap.sdpMaxM2} m²${cap.programFit != null ? ` · fit ${cap.programFit}` : ''}` : 'capacité non calculable')),
  );

  else box.append(el('p', { class: 'srcline' }, 'Capacité constructible non évaluée : à étudier par l’architecte.'));

  if (review.flags.length) {
    for (const f of review.flags) box.append(flagCard(f));
  } else {
    box.append(el('p', { class: 'muted' }, 'Aucun signal d’alerte détecté.'));
  }

  if (review.questions.length) {
    box.append(el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Questions à poser'));
    const ul = el('ul', { class: 'qlist' });
    for (const q of review.questions) ul.append(el('li', {}, q));
    box.append(ul);
  }

  if (review.narrative) {
    box.append(
      el('p', { class: 'eyebrow', style: 'margin-top:14px' }, 'Synthèse (agent local)'),
      el('div', { class: 'narrative' }, review.narrative),
    );
  }
  return box;
}

export function renderBrief(
  dock: HTMLElement,
  brief: Brief,
  review: BriefReview | null,
  handlers: BriefHandlers,
  /** What the site analysis says: the brief starts from it. */
  recap: HTMLElement,
): void {
  // Site data can arrive while the brief is being typed.
  const same = dock.dataset.panel === `brief ${brief.parcelId}`;
  const typing = same && dock.contains(document.activeElement) ? document.activeElement as HTMLInputElement : null;
  const caret = typing?.tagName === 'TEXTAREA' ? typing.selectionStart : null;
  const scroll = same ? dock.scrollTop : 0;
  const open = same ? dock.querySelector<HTMLDetailsElement>('.recap')?.open ?? true : true;
  dock.dataset.panel = `brief ${brief.parcelId}`;
  dock.replaceChildren();
  dock.append(
    el('button', { class: 'backlink', onclick: () => handlers.onBack() }, '← Analyse du site'),
    el('p', { class: 'eyebrow' }, 'Brief du projet'),
    el('h2', {}, brief.parcelId),
    el('details', { class: 'rule recap', open }, el('summary', {}, el('span', {}, 'Ce que dit le site')), recap),
    useField(brief.use, (v) => handlers.onChange({ use: v })),
    numField('Surface de plancher visée', brief.targetGfaM2, 'm²', (v) => handlers.onChange({ targetGfaM2: v })),
    el('div', { class: 'field-row' },
      numField('Logement moyen', brief.avgUnitShabM2, 'm² SHAB', (v) => handlers.onChange({ avgUnitShabM2: v })),
      numField('Niveaux', brief.targetStoreys, 'R+n', (v) => handlers.onChange({ targetStoreys: v }))),
    el('div', { class: 'field-row' },
      numField('Hauteur cible', brief.targetHeightM, 'm', (v) => handlers.onChange({ targetHeightM: v })),
      numField('Charge foncière', brief.landPriceEur, '€', (v) => handlers.onChange({ landPriceEur: v }))),
    el('div', { class: 'field-row' },
      numField('Budget', brief.budgetEur, '€', (v) => handlers.onChange({ budgetEur: v })),
      numField('Calendrier', brief.timelineMonths, 'mois', (v) => handlers.onChange({ timelineMonths: v }))),
    textField('Objectifs environnementaux', brief.sustainabilityGoals, 2, (v) => handlers.onChange({ sustainabilityGoals: v })),
    textField('Objectif / intention', brief.goal, 3, (v) => handlers.onChange({ goal: v })),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', onclick: () => handlers.onAnalyze() }, 'Analyser le brief'),
      SHOW_CAPACITY && el('button', { class: 'btn', onclick: () => handlers.onExportConfig() }, 'Config faisabilité (JSON)')),
    review ? renderReview(review) : el('p', { class: 'srcline', style: 'margin-top:14px' }, 'Renseignez le brief puis lancez l’analyse.'),
    el('p', { class: 'disclaimer' }, 'Analyse indicative — non juridique.' +
      (SHOW_CAPACITY ? ' Le bilan économique complet s’obtient via le moteur polis_feasibility (config exportée).' : '')),
  );
  dock.scrollTop = scroll;
  if (typing?.id) {
    const again = document.getElementById(typing.id) as HTMLInputElement | null;
    again?.focus({ preventScroll: true });
    if (caret !== null) again?.setSelectionRange(caret, caret);
  }
}
