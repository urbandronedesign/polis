/**
 * Typing a rule with its proof, in the towns where Polis gives no figure. Two steps: fill in, and Polis checks the words
 * against the page; then read it once more and confirm. What is typed has a look of its own (MASTER §5) and always says so.
 */

import type { ParcelDossier } from '../plu/fetch';
import { RULE_CATALOG } from '../plu/catalog';
import type { Reading } from '../plu/readings';
import type { RuleKey } from '../plu/rules';
import { AT_TABLE } from '../plu/rules';
import { cannotType, hasException, SCANNED, TYPED, typedLabel, UNITS, type Checked, type Field, type Tick, type TypedFields, type TypedState } from '../plu/typed';
import { workKey } from '../project/pointer';
import { deliberate } from './deliberate';
import { el } from './dom';
import { fmtRuleValue } from './render';

export interface TypedHandlers {
  onCheckTyped(f: TypedFields): Promise<Checked>;
  /** Null when it is kept, else what went wrong. */
  onSaveTyped(f: TypedFields, atTable: boolean, ticked: string[]): Promise<string | null>;
  onConfirmTyped(key: RuleKey, atTable: boolean, ticked: string[]): void;
  onRemoveTyped(key: RuleKey): void;
}

const BLANK: TypedFields = { key: '', value: '', unit: '', article: '', page: '', quote: '' };
/** What is being typed, kept while the panel is redrawn. */
let form: { parcel: string; f: TypedFields; checked?: Checked } | null = null;
/** Boxes ticked and not confirmed yet, kept while the panel is redrawn. */
const ticked = new Set<string>();
/** The project the form and the ticks belong to: never shown to the next student on the same parcel. */
let owner = '';
let redraw: (focus?: string) => void = () => {};

const cite = (article: string, page: string | number, url?: string): HTMLElement => el('span', { class: 'cite' }, `art. ${article} · p. ${page} du PDF`,
  ...(url ? [' · ', el('a', { href: /\.pdf$/i.test(url) ? `${url}#page=${page}` : url, target: '_blank' }, 'document')] : []));

const said = (f: TypedFields): string => (f.unit === 'texte' ? f.value : f.unit === 'R+' ? `R+${f.value}` : f.unit === 'coefficient' ? `${f.value} (coefficient)` : `${f.value} ${f.unit}`);

export function renderTyped(d: ParcelDossier, handlers: TypedHandlers): HTMLElement | null {
  const key = workKey(d.parcel.id);
  if (key !== owner) {
    owner = key;
    form = null;
    ticked.clear();
  }
  const closed = cannotType(d);
  if (closed && !d.typed?.length) return null;
  if (form && form.parcel !== d.parcel.id) form = null;
  const box = el('section', { style: 'margin-top:18px', tabindex: -1, 'data-typed': '' });
  redraw = (focus) => {
    box.replaceChildren(
      el('h3', { class: 'eyebrow' }, 'Règles saisies par une personne'),
      ...(closed ? [] : [el('p', { class: 'srcline' }, 'Vous avez lu une règle dans le règlement ? Saisissez-la avec sa preuve : article, page et citation exacte. Elle vaut pour cette parcelle seulement.')]),
      ...(d.typed ?? []).map((t) => card(d, t, handlers, !closed)),
      ...(closed ? [] : form ? [form.checked ? review(d, handlers) : fields(d, handlers)]
        : [el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', 'data-typed-new': '', onclick: () => start(d, BLANK, '#typed-key') }, 'Saisir une règle'))]),
    );
    if (focus) {
      const at = focus === 'box' ? box : box.querySelector<HTMLElement>(focus);
      at?.focus({ preventScroll: true });
      at?.scrollIntoView({ block: 'center' });
    }
  };
  redraw();
  return box;
}

function start(d: ParcelDossier, f: TypedFields, focus: string): void {
  form = { parcel: d.parcel.id, f: { ...f } };
  errors = {};
  ticked.clear();
  redraw(focus);
}

/** Under an extract "À lire": its article, page and words go to the form. Never a value: the person reads it. */
export function typeFrom(d: ParcelDossier, key: RuleKey, label: string, r: Reading): HTMLElement | null {
  if (cannotType(d) || r.kind !== 'a_lire') return null;
  return el('button', { class: 'btn', type: 'button', 'aria-label': `Saisir une règle depuis cet extrait : ${label}, art. ${r.article}${r.page ? `, p. ${r.page}` : ''}`, onclick: () => {
    if (form && Object.entries(form.f).some(([k, v]) => k !== 'key' && k !== 'unit' && v.trim()) && !confirm('Une saisie est en cours. La remplacer par cet extrait ?')) return;
    start(d, { ...BLANK, key, unit: UNITS[key][0], article: r.article, page: String(r.page ?? ''), quote: r.quote }, '#typed-value');
  } }, 'Saisir une règle depuis cet extrait');
}

function card(d: ParcelDossier, t: TypedState, handlers: TypedHandlers, editable: boolean): HTMLElement {
  const { entry, rule } = t;
  const used = !!rule && entry.confirmed;
  const name = typedLabel(entry);
  const confirmIt = rule && !entry.confirmed ? el('button', { class: 'btn primary', type: 'button', 'aria-label': `Confirmer la règle saisie : ${name}` }, 'Confirmer') : null;
  return el('div', { class: 'typed-card' },
    el('strong', {}, name),
    el('div', { class: `prov ${used ? 'typed' : 'pending'}` },
      el('div', { class: 'plabel' }, used ? `✎ ${TYPED}` : `? ${TYPED} · ${t.scan ? 'à vérifier avec l’enseignant' : 'à vérifier'}`),
      el('div', { class: 'pval' }, rule ? fmtRuleValue(rule) : said(entry)),
      used && entry.atTable && el('div', { class: 'srcline' }, `Règle ${AT_TABLE}. À relire avec l’enseignant.`)),
    !rule && el('p', { class: 'missing' }, t.scan ? SCANNED : `Non utilisée. ${t.why ?? ''}`),
    rule && !entry.confirmed && el('p', { class: 'missing' }, 'Non utilisée. Cette règle n’est pas confirmée sur cet ordinateur : relisez la citation, puis confirmez-la.'),
    ...(used ? [...t.ticks.map((x) => caution(x.said, 'Coché — ')), ...t.notes.map((n) => caution(n))] : t.notes.map((n) => caution(n))),
    el('blockquote', { class: 'quote' }, entry.quote, cite(entry.article, entry.page, entry.documentId === d.tierA.gpuDocId ? d.tierA.citation.url : undefined)),
    confirmIt && boxes(t.ticks, confirmIt),
    el('div', { class: 'actions' },
      confirmIt && deliberate(confirmIt, `${name} : ${fmtRuleValue(rule!)}`, (finger) => { if (!confirmIt.disabled) handlers.onConfirmTyped(entry.key, finger, t.ticks.map((x) => x.said)); }),
      editable && el('button', { class: 'btn', type: 'button', 'aria-label': `Modifier la règle saisie : ${name}`, onclick: () => start(d, { key: entry.key, value: entry.value, unit: entry.unit, article: entry.article, page: entry.page, quote: entry.quote }, '#typed-value') }, 'Modifier'),
      deliberate(el('button', { class: 'btn', type: 'button', 'aria-label': `Supprimer la règle saisie : ${name}` }, 'Supprimer'), `Supprimer la règle saisie : ${name}`, () => handlers.onRemoveTyped(entry.key))));
}

const caution = (n: string, head = 'À vérifier — '): HTMLElement => el('p', { class: 'planref' }, el('strong', {}, head), n);

/** What Polis saw and cannot judge: one box each. The button waits for them all. */
function boxes(ticks: Tick[], button: HTMLButtonElement): HTMLElement | null {
  const sync = () => { button.disabled = ticks.some((t) => !ticked.has(t.said)); };
  sync();
  if (!ticks.length) return null;
  return el('fieldset', { class: 'typed-ticks' },
    el('legend', {}, `À vérifier avant de confirmer (${ticks.length})`),
    ...ticks.map((t) => {
      if (t.choices) { // the column of a table: only the parcel's own opens the button
        const wrong = el('span', { class: 'field-error', role: 'status' });
        const pick = el('select', { class: 'inp', onchange: () => {
          const right = !!pick.value && pick.value === t.answer;
          if (right) ticked.add(t.said); else ticked.delete(t.said);
          wrong.textContent = right || !pick.value ? '' : `Ce nombre est celui de ${pick.value} : il ne vaut pas pour votre parcelle.`;
          sync();
        } }, el('option', { value: '' }, 'Choisir…'), ...t.choices.map((c) => el('option', { value: c }, c)));
        if (ticked.has(t.said)) pick.value = t.answer ?? '';
        return el('label', {}, el('span', {}, el('span', { class: 'said' }, t.said), ' ', t.text, ' ', pick, wrong));
      }
      const box = el('input', { type: 'checkbox', onchange: () => { if (box.checked) ticked.add(t.said); else ticked.delete(t.said); sync(); } });
      box.checked = ticked.has(t.said);
      return el('label', {}, box, el('span', {}, el('span', { class: 'said' }, t.said), ' ', t.text));
    }));
}

let errors: Checked['errors'] = {};

function fields(d: ParcelDossier, handlers: TypedHandlers): HTMLElement {
  const { f } = form!;
  /** Label, field, help, error: the error is read with its field. */
  const field = (name: Field, label: string, input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, help = ''): HTMLElement => {
    const id = `typed-${name}`;
    input.id = id;
    input.value = f[name];
    const bad = errors[name];
    const error = el('p', { class: 'field-error', id: `${id}-error`, hidden: !bad }, bad ?? '');
    input.setAttribute('aria-describedby', `${help ? `${id}-help ` : ''}${id}-error`);
    input.setAttribute('aria-required', 'true');
    if (bad) input.setAttribute('aria-invalid', 'true');
    input.addEventListener('input', () => {
      f[name] = input.value;
      delete errors[name];
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    });
    return el('div', { class: 'field' }, el('label', { for: id }, label), help ? el('p', { class: 'field-help', id: `${id}-help` }, help) : null, input, error);
  };
  const options = (list: [string, string][]) => list.map(([value, text]) => el('option', { value }, text));
  const units = f.key ? UNITS[f.key as RuleKey] : [];
  const key = el('select', { class: 'inp', onchange: () => {
    f.key = key.value;
    f.unit = key.value ? UNITS[key.value as RuleKey][0] : '';
    delete errors.key;
    delete errors.unit;
    redraw('#typed-key');
  } }, ...options([['', 'Choisir…'], ...RULE_CATALOG.map((s): [string, string] => [s.key, s.label])]));
  const words = units[0] === 'texte';
  const value = words ? el('textarea', { class: 'inp', rows: 2, maxlength: 300 }) : el('input', { class: 'inp', type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: 20 });
  const submit = el('button', { class: 'btn primary', type: 'submit' }, 'Contrôler la preuve');
  const say = el('p', { class: 'srcline', role: 'status' }, Object.keys(errors).length ? 'Règle non enregistrée : corrigez les champs signalés.' : '');
  return el('form', { class: 'typed-form', novalidate: true, 'aria-label': 'Saisir une règle', onsubmit: (e) => {
    e.preventDefault();
    const mine = form;
    submit.disabled = true;
    submit.textContent = 'Contrôle…';
    void handlers.onCheckTyped(f).then((checked) => {
      if (form !== mine || !mine) return;
      errors = checked.errors;
      const [first] = (['key', 'value', 'unit', 'article', 'page', 'quote'] as const).filter((k) => errors[k]);
      if (!first) mine.checked = checked;
      redraw(first ? `#typed-${first}` : '.typed-review');
    });
  } },
    el('p', { class: 'srcline' }, 'Tous les champs sont obligatoires.'),
    field('key', 'Règle', key),
    el('div', { class: 'typed-two' },
      field('value', words ? 'Valeur, avec les mots du règlement' : 'Valeur', value, f.key === 'destinations_autorisees' ? 'Séparez les destinations par une virgule.' : f.key === 'hauteur_max_m' ? 'À l’égout ou au faîtage ? Gardez dans la citation les mots qui le disent.' : ''),
      field('unit', 'Unité', el('select', { class: 'inp' }, ...options(units.length ? units.map((u) => [u, u]) : [['', '—']])))),
    el('div', { class: 'typed-two' },
      field('article', 'Article', el('input', { class: 'inp', type: 'text', maxlength: 60, autocomplete: 'off' })),
      field('page', 'Page du PDF', el('input', { class: 'inp', type: 'text', inputmode: 'numeric', maxlength: 5, autocomplete: 'off' }), 'Le numéro donné par le lecteur PDF, pas celui imprimé sur la feuille.')),
    field('quote', 'Citation exacte', el('textarea', { class: 'inp', rows: 6 }), 'Recopiez la phrase entière, en un seul morceau, avec ses exceptions. Gardez seulement ce qui porte sur cette règle.'),
    say,
    el('div', { class: 'actions' }, submit, el('button', { class: 'btn', type: 'button', onclick: () => { form = null; errors = {}; redraw('[data-typed-new]'); } }, 'Annuler')),
    d.tierA.citation.url ? el('p', { class: 'srcline' }, el('a', { href: d.tierA.citation.url, target: '_blank' }, 'Ouvrir le document')) : null);
}

/** Read once more, whole, before it counts. */
function review(d: ParcelDossier, handlers: TypedHandlers): HTMLElement {
  const { f, checked } = form!;
  const name = typedLabel(f);
  const back = (message = '') => { form!.checked = undefined; errors = message ? { quote: message } : {}; redraw('#typed-value'); };
  const say = el('p', { class: 'srcline', role: 'status' }, checked!.scan ? '' : `Ces mots sont à la page ${f.page.trim()} du PDF. Polis ne comprend pas le texte et peut laisser passer une erreur. Vérifiez vous-même : le sujet, le secteur, les exceptions et l’article.`);
  const ok = el('button', { class: 'btn primary', type: 'button' }, checked!.scan ? 'Garder comme note' : 'Confirmer cette règle');
  return el('div', { class: 'typed-form typed-review', tabindex: -1, role: 'group', 'aria-label': 'Relire la règle avant de l’enregistrer' },
    el('strong', {}, name),
    el('div', { class: 'prov pending' }, el('div', { class: 'plabel' }, `? ${TYPED} · ${checked!.scan ? 'à vérifier avec l’enseignant' : 'à confirmer'}`), el('div', { class: 'pval' }, said(f))),
    checked!.scan ? el('p', { class: 'missing' }, SCANNED) : null,
    ...checked!.notes.map((n) => caution(n)),
    el('blockquote', { class: 'quote' }, f.quote.trim(), cite(f.article.trim(), f.page.trim(), d.tierA.citation.url)),
    d.typed?.some((t) => t.entry.key === f.key) ? el('p', { class: 'srcline' }, 'Elle remplace la règle déjà saisie sur ce sujet.') : null,
    say,
    boxes(checked!.ticks, ok),
    el('div', { class: 'actions' },
      deliberate(ok, `${name} : ${said(f)}`, (finger) => {
        const mine = form;
        if (ok.disabled) return;
        void handlers.onSaveTyped(f, finger, checked!.ticks.map((t) => t.said)).then((wrong) => {
          if (form !== mine) return;
          if (wrong) return back(wrong);
          form = null;
          errors = {};
          ticked.clear();
          redraw('box');
        });
      }),
      el('button', { class: 'btn', type: 'button', onclick: () => back() }, 'Corriger')));
}

// --- long articles ---------------------------------------------------------------

const SHOWN = 420;
/** The first lines of a long article, and the rest one touch away. What is hidden is said when it can change the rule. */
export function folded(text: string, id: string): (Node | string)[] {
  if (text.length < SHOWN * 1.4) return [text];
  const line = text.lastIndexOf('\n', SHOWN);
  const at = line > SHOWN / 2 ? line : Math.max(text.lastIndexOf(' ', SHOWN), SHOWN / 2);
  const rest = text.slice(at);
  return [text.slice(0, at), el('details', { class: 'more', 'data-fold': id },
    el('summary', {}, el('span', { class: 'more-open' }, 'Lire la suite'), el('span', { class: 'more-close' }, 'Replier'),
      hasException(rest) ? el('strong', { class: 'more-warn' }, 'La suite contient une exception ou une condition.') : null), rest)];
}
