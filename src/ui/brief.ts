/**
 * The Brief step: the five parts listed on the left, a page over the map for parts 1 to 4, and on the right
 * the constraints from Règles with the review. A rule is shown as valid only once retained there.
 */

import { el } from './dom';
import { BRIEF_MAX, roomsTotal, type Brief, type BriefUse, type Room } from '../brief/brief';
import type { BriefReview, RedFlag } from '../agent/review';
import { SHOW_CAPACITY } from '../config';
import type { RoughVerdict } from '../brief/capacity';
import type { ParcelDossier } from '../plu/fetch';
import { onlyWhere, type PluRule } from '../plu/rules';
import { rulesOf } from '../plu/typed';
import { planText } from '../plu/planText';
import { notReadYet } from '../plu/unread';
import { fmtRuleValue } from './render';
import '../styles/brief.css';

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

function numField(id: string, label: string, value: number | null, unit: string, on: (v: number | null) => void): HTMLElement {
  const input = el('input', {
    id, class: 'inp', type: 'number', value: value ?? '',
    oninput: (e) => {
      const raw = (e.target as HTMLInputElement).value;
      on(raw === '' ? null : Number(raw));
    },
  });
  return el('div', { class: 'field' }, el('label', { for: id }, label, el('span', { class: 'unit' }, ` (${unit})`)), input);
}

function textField(id: string, name: string, placeholder: string, value: string, on: (v: string) => void): HTMLTextAreaElement {
  const ta = el('textarea', {
    id, class: 'inp', rows: 3, 'aria-label': name, placeholder, maxlength: BRIEF_MAX.text,
    oninput: (e) => on((e.target as HTMLTextAreaElement).value),
  });
  ta.value = value;
  return ta;
}

function useField(value: Brief['use'], on: (v: Brief['use']) => void): HTMLElement {
  const sel = el('select', { id: 'brief-use', class: 'inp', onchange: (e) => on((e.target as HTMLSelectElement).value as Brief['use']) }, el('option', { value: '' }, 'À choisir'));
  for (const [k, lbl] of Object.entries(USE_LABELS)) {
    const opt = el('option', { value: k }, lbl);
    if (k === value) opt.selected = true;
    sel.append(opt);
  }
  return el('div', { class: 'field' }, el('label', { for: 'brief-use' }, 'Destination'), sel);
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

interface Constraint {
  mark: '✓' | '✎' | '?' | '—';
  label: string;
  status: string;
}

/** The same words as the Règles step: a figure only once retained (or typed with its proof), otherwise what there is to read. */
export function constraintOf(r: PluRule, plan: string | null = null, unread = false): Constraint {
  const line = (mark: Constraint['mark'], status: string): Constraint => ({ mark, label: r.label, status });
  if (r.typed && r.confirmed) return line('✎', `${fmtRuleValue(r)} · saisie par une personne`);
  if (r.review) return line('?', 'à revoir');
  if (r.confirmed && r.provenance === 'confirmed' && r.value !== null) {
    return line('✓', `${fmtRuleValue(r)}${onlyWhere(r) ? ', sous condition' : ''}${r.special ? ' (cas particulier)' : ''}${r.atTable ? ' · à la table' : ''}`);
  }
  const readings = r.readings ?? [];
  // What the plan writes is told in its own words: the student checks it there.
  if (plan) return line('?', plan);
  if (!readings.length) return r.provenance === 'confirmed' ? line('?', 'à confirmer') : unread ? line('?', 'pas encore lu') : line('—', 'non déterminé');
  const own = readings.filter((x) => !x.otherSector && !x.detail);
  const has = (k: string) => own.some((x) => x.kind === k);
  const values = own.filter((x) => x.kind === 'value').length;
  return line('?', [
    has('non_reglemente') && 'non réglementé',
    has('plan') && 'plan',
    has('formula') && 'formule',
    has('renvoi') && 'disp. générales',
    values && `${values} valeur${values > 1 ? 's' : ''}`,
    has('a_lire') && 'à lire',
  ].filter(Boolean).join(' · ') || (readings.some((x) => !x.otherSector) ? 'à lire' : 'autres secteurs'));
}

const s = (n: number) => (n > 1 ? 's' : '');
const m2 = (v: number) => `${v.toLocaleString('fr-FR')} m²`;

/** The lines of the site analysis shown first; the others are folded. */
const FIRST = ['Protections', 'Soleil', 'Accès', 'Risques'];

function split(recap: HTMLElement): { first: HTMLElement; rest: HTMLElement; found: number; missing: number } {
  const pairs = [...recap.querySelectorAll('dt')].map((dt) => [dt, dt.nextElementSibling as HTMLElement] as const);
  const shown = FIRST.flatMap((label) => pairs.filter(([dt]) => dt.textContent === label));
  const rest = pairs.filter((p) => !shown.includes(p));
  return {
    found: shown.filter(([, dd]) => !dd.matches('.missing, .loading')).length,
    missing: shown.filter(([, dd]) => dd.matches('.missing')).length,
    first: el('dl', { class: 'synth' }, ...shown.flat()),
    rest: el('dl', { class: 'synth' }, ...rest.flat()),
  };
}

const PARTS = ['Enjeux et observations', 'Intention', 'Usage et usagers', 'Surfaces', 'Contraintes'];

/** The page over the map and the list of the parts, made once. */
function places(): { page: HTMLElement; list: HTMLElement } {
  let page = document.getElementById('brief-page');
  if (!page) {
    page = el('section', { id: 'brief-page', 'aria-label': 'Brief du projet', hidden: true });
    document.querySelector('.mid')!.append(page);
  }
  let list = document.getElementById('brief-list');
  if (!list) {
    list = el('div', { id: 'brief-list', class: 'list-scroll', hidden: true });
    document.getElementById('list')!.append(list);
  }
  return { page, list };
}

export function showBrief(on: boolean): void {
  if (!on && !document.getElementById('brief-page')) return;
  const { page, list } = places();
  page.hidden = list.hidden = !on;
  document.documentElement.toggleAttribute('data-brief', on);
}

export function renderBrief(
  dock: HTMLElement,
  brief: Brief,
  dossier: ParcelDossier,
  review: BriefReview | null,
  handlers: BriefHandlers,
  /** What the site analysis says: the brief starts from it. */
  recap: HTMLElement,
): void {
  const { page, list } = places();
  // Site data can arrive while the brief is being typed.
  const same = page.dataset.parcel === brief.parcelId;
  const held = document.activeElement as HTMLInputElement | null;
  const typing = same && held && (page.contains(held) || dock.contains(held) || list.contains(held)) ? held : null;
  const caret = typing?.tagName === 'TEXTAREA' || typing?.type === 'text' ? [typing.selectionStart, typing.selectionEnd] : null;
  const scroll = same ? page.scrollTop : 0;
  const dockScroll = same && dock.dataset.panel === `brief ${brief.parcelId}` ? dock.scrollTop : 0;
  const opened = (name: string) => same && !!page.querySelector<HTMLDetailsElement>(`details.${name}`)?.open;
  const current = (same && list.querySelector<HTMLElement>('[aria-current]')?.dataset.part) || '';
  page.dataset.parcel = brief.parcelId;
  dock.dataset.panel = `brief ${brief.parcelId}`;

  /** Nothing was read yet: « non déterminé » would say something about the text itself. */
  const unread = notReadYet(dossier);
  const rules = dossier.tierA.isRnu || dossier.tierA.documentType === 'CC' ? [] : rulesOf(dossier).filter((r) => r.tier === 'B').map((r) => constraintOf(r, planText(dossier.tierA.planRules, r.key), unread));
  const kept = rules.filter((r) => r.mark === '✓' || r.mark === '✎').length;
  const toRead = rules.filter((r) => r.mark === '?').length;
  const unknown = rules.filter((r) => r.mark === '—').length;
  const site = split(recap);

  let now = brief;
  const change = (patch: Partial<Brief>): void => {
    now = { ...now, ...patch };
    handlers.onChange(patch);
    sayParts();
  };

  // --- left: the five parts ---
  const lines: HTMLElement[] = [];
  const cards: HTMLElement[] = [];
  const statuses = (): string[] => {
    const rooms = now.rooms ?? [];
    const total = roomsTotal(rooms);
    return [
      [`${site.found} repris du site`, site.missing && `${site.missing} manque${s(site.missing)}`, now.seen?.trim() && 'vos notes'].filter(Boolean).join(', '),
      now.goal.trim() ? 'écrit' : 'à écrire',
      now.users?.trim() ? 'écrit' : 'à écrire',
      rooms.length ? `${rooms.length} ligne${s(rooms.length)}${total === null ? '' : ` · ${m2(total)}`}` : 'à écrire',
      unread ? 'règlement à récupérer' : [kept && `${kept} retenue${s(kept)}`, toRead && `${toRead} à lire`, unknown && `${unknown} non déterminée${s(unknown)}`].filter(Boolean).join(', ') || 'aucune règle à lire',
    ];
  };
  const sayParts = (): void => {
    statuses().forEach((text, i) => { lines[i].querySelector('small')!.textContent = text; });
  };
  PARTS.forEach((name, i) => lines.push(el('button', {
    class: 'it', type: 'button', id: `brief-part-${i + 1}`, 'data-part': i + 1, 'aria-current': current === String(i + 1) ? 'true' : undefined,
    onclick: () => {
      lines.forEach((l, j) => (i === j ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current')));
      if (cards[i]) page.scrollTop = cards[i].offsetTop - 12;
      else {
        if (document.documentElement.hasAttribute('data-no-details')) document.querySelector<HTMLElement>('#bar-end [title$="détails"]')?.click();
        dock.scrollTop = 0;
      }
    },
  }, el('span', { class: 'n' }, String(i + 1)), el('span', {}, name), el('small', {}))));

  // --- middle: the four cards ---
  const card = (title: string, ...inside: (Node | string)[]): void => {
    const n = cards.length + 1;
    cards.push(el('section', { class: 'bf-card', 'aria-labelledby': `brief-h${n}` },
      el('h2', { id: `brief-h${n}` }, el('span', { class: 'n' }, String(n)), title), ...inside));
  };
  card('Enjeux et observations',
    site.first,
    el('details', { class: 'bf-fold recap', open: opened('recap') }, el('summary', { id: 'brief-recap' }, 'Tout ce que dit le site'), site.rest),
    el('div', { class: 'bf-from' }, el('span', {}, 'Repris de l’étape Site. Ajoutez ce que vous avez vu sur place :'),
      el('button', { class: 'btn', type: 'button', id: 'brief-back', onclick: () => handlers.onBack() }, 'Voir le site')),
    textField('brief-seen', 'Ce que vous avez vu, entendu, mesuré', 'Ce que vous avez vu, entendu, mesuré', now.seen ?? '', (v) => change({ seen: v })));
  card('Intention',
    textField('brief-goal', 'Intention', 'En deux phrases : que doit changer ce projet, ici ?', now.goal, (v) => change({ goal: v })));
  card('Usage et usagers',
    textField('brief-users', 'Usage et usagers', 'Pour qui, à quelles heures, avec quels besoins ?', now.users ?? '', (v) => change({ users: v })),
    useField(now.use, (v) => change({ use: v })));

  const rows = el('div', { class: 'bf-rows' });
  const total = el('p', { class: 'bf-total', role: 'status' });
  const sayTotal = (): void => {
    const t = roomsTotal(now.rooms);
    total.textContent = t === null ? 'Total : à écrire' : `Total : ${m2(t)}`;
  };
  const setRoom = (i: number, patch: Partial<Room>): void => {
    change({ rooms: (now.rooms ?? []).map((r, j) => (j === i ? { ...r, ...patch } : r)) });
    sayTotal();
  };
  const add = el('button', {
    class: 'btn', type: 'button', id: 'brief-add',
    onclick: () => {
      const rooms = now.rooms ?? [];
      if (rooms.length >= BRIEF_MAX.rooms) return;
      change({ rooms: [...rooms, { name: '', areaM2: null, note: '' }] });
      drawRows();
      document.getElementById(`brief-room-${rooms.length}-name`)?.focus();
    },
  }, 'Ajouter une ligne');
  const drawRows = (): void => {
    const rooms = now.rooms ?? [];
    rows.replaceChildren(
      ...(rooms.length ? [el('div', { class: 'bf-row bf-head', 'aria-hidden': 'true' }, el('span', {}, 'Pièce ou usage'), el('span', {}, 'Surface, m²'), el('span', {}, 'Remarque'), el('span', {}))] : []),
      ...rooms.map((r, i) => {
        const text = (key: 'name' | 'note', label: string) => el('input', {
          id: `brief-room-${i}-${key}`, class: 'inp', type: 'text', value: r[key], maxlength: BRIEF_MAX[key], 'aria-label': `${label}, ligne ${i + 1}`,
          oninput: (e) => setRoom(i, { [key]: (e.target as HTMLInputElement).value }),
        });
        return el('div', { class: 'bf-row' },
          text('name', 'Pièce ou usage'),
          el('input', {
            id: `brief-room-${i}-area`, class: 'inp mono', type: 'number', min: 0, max: BRIEF_MAX.areaM2, value: r.areaM2 ?? '', 'aria-label': `Surface en m², ligne ${i + 1}`,
            oninput: (e) => {
              const raw = (e.target as HTMLInputElement).value;
              const v = Number(raw);
              setRoom(i, { areaM2: raw !== '' && v >= 0 && v <= BRIEF_MAX.areaM2 ? v : null });
            },
          }),
          text('note', 'Remarque'),
          el('button', {
            class: 'btn', type: 'button', 'aria-label': `Retirer la ligne ${i + 1}`,
            onclick: () => {
              change({ rooms: (now.rooms ?? []).filter((_, j) => j !== i) });
              drawRows();
              add.focus();
            },
          }, '✕'));
      }));
    sayTotal();
  };
  drawRows();
  card('Surfaces, par pièce ou par usage',
    rows,
    el('div', { class: 'bf-from' }, add, total),
    el('p', { class: 'srcline' }, 'Surfaces utiles : ce n’est pas la surface de plancher.'),
    el('details', { class: 'bf-fold other', open: opened('other') }, el('summary', { id: 'brief-other' }, 'Autres chiffres'),
      el('div', { class: 'bf-grid' },
        numField('brief-gfa', 'Surface de plancher visée', now.targetGfaM2, 'm²', (v) => change({ targetGfaM2: v })),
        numField('brief-unit', 'Logement moyen', now.avgUnitShabM2, 'm² SHAB', (v) => change({ avgUnitShabM2: v })),
        numField('brief-storeys', 'Nombre de niveaux', now.targetStoreys, 'rez-de-chaussée compris', (v) => change({ targetStoreys: v })),
        numField('brief-height', 'Hauteur cible', now.targetHeightM, 'm', (v) => change({ targetHeightM: v })),
        numField('brief-land', 'Charge foncière', now.landPriceEur, '€', (v) => change({ landPriceEur: v })),
        numField('brief-budget', 'Budget', now.budgetEur, '€', (v) => change({ budgetEur: v })),
        numField('brief-months', 'Calendrier', now.timelineMonths, 'mois', (v) => change({ timelineMonths: v }))),
      el('div', { class: 'field' }, el('label', { for: 'brief-env' }, 'Objectifs environnementaux'),
        textField('brief-env', 'Objectifs environnementaux', '', now.sustainabilityGoals, (v) => change({ sustainabilityGoals: v })))));

  list.replaceChildren(el('h2', {}, 'Brief'), ...lines);
  sayParts();
  page.replaceChildren(...cards);

  // --- right: the constraints, then the review ---
  dock.replaceChildren(
    el('h2', {}, '5. Contraintes, depuis Règles'),
    el('p', { class: 'srcline' }, kept ? `${kept} retenue${s(kept)}` : unread ? 'Le règlement n’est pas encore récupéré : passez d’abord par Règles.' : 'Rien n’est retenu pour l’instant'),
    rules.length
      ? el('ul', { class: 'bf-rules' }, ...(dossier.planFacts ?? []).filter((p) => !rules.some((r) => r.status.includes(p.value))).map((p) => ({ mark: '?', label: p.label, status: `${p.value} · à vérifier au plan` })).concat(rules).map((r) => el('li', {},
          el('span', { class: 'bf-mark' }, r.mark), el('span', {}, r.label), el('small', {}, r.status))))
      : el('p', { class: 'muted' }, 'Aucun règlement à lire ici.'),
    el('p', { class: 'srcline' }, 'Le « ? » reste tant que la règle n’est pas retenue dans Règles.'),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', type: 'button', id: 'brief-review', onclick: () => handlers.onAnalyze() }, 'Relire le brief'),
      ...(SHOW_CAPACITY ? [el('button', { class: 'btn', type: 'button', id: 'brief-config', onclick: () => handlers.onExportConfig() }, 'Config faisabilité (JSON)')] : [])),
    ...(review ? [renderReview(review)] : []),
    el('p', { class: 'disclaimer' }, 'Aide à la décision, pas un avis juridique.' +
      (SHOW_CAPACITY ? ' Le bilan économique complet s’obtient via le moteur polis_feasibility (config exportée).' : '')),
  );

  showBrief(true);
  page.scrollTop = scroll;
  dock.scrollTop = dockScroll;
  if (typing?.id) {
    const again = document.getElementById(typing.id) as HTMLInputElement | null;
    again?.focus({ preventScroll: true });
    if (caret) again?.setSelectionRange(caret[0], caret[1]);
  }
}
