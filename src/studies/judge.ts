/**
 * What the students say of the proposal that is picked: « atout » or « réserve » for each of their own criteria, then the choice and its
 * reasons. Polis counts nothing, sorts nothing and proposes nothing here.
 */

import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import { CRITERION_MAX, MAX_CRITERIA, SAY_MAX, SAYS, TEXT_MAX, type Choice, type Criterion, type Proposal } from './part';
import { called, type Done, type Said, type Shelf } from './shelf';
import { signOf } from './suns';

const KINDS = ['atout', 'reserve'] as const;
const ASKED = [
  ['why', 'Pourquoi celle-ci ?', 'Ce qu’elle réussit, avec vos critères.'],
  ['less', 'Ce qu’elle fait moins bien', 'Et comment le corriger dans « Volume ».'],
  ['take', 'À reprendre d’une autre', 'Un passage, une cour, une hauteur…'],
] as const;
/** `copy`: only once somebody touched the box. */
type Draft = Record<(typeof ASKED)[number][0], string> & { copy?: boolean };
/** Where reasons not yet given wait: closing the workshop to read a rule must not lose them. */
export interface Drafts { read(): string | null; keep(text: string): void }
/** This day here, not in London. */
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const dayWords = (day: string): string => (day ? day.split('-').reverse().join('/') : '');

export function createJudge(shelf: Shelf, say: (wrong: Done, done?: string) => void, store: Drafts) {
  const marks = el('div', {});
  const lines = el('div', {});
  const more = el('input', { id: 'et-critere', class: 'inp', type: 'text', maxlength: CRITERION_MAX, autocomplete: 'off', placeholder: 'La cour est calme', onkeydown: (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.preventDefault(); add(); } } }) as HTMLInputElement;
  const adding = el('div', { class: 'et-words' }, el('label', { for: more.id }, 'Nouveau critère'), more, el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => add() }, 'Ajouter')));
  const summary = el('summary', {});
  const edit = el('details', { class: 'et-criteria' }, summary, el('p', { class: 'srcline' }, `Ce qui compte pour ce site, avec vos mots. Les mêmes pour toutes les propositions, ${MAX_CRITERIA} au plus.`), lines, adding) as HTMLDetailsElement;
  const choice = el('div', {});
  const root = el('div', { class: 'et-judge' }, el('h3', {}, 'Critères'), marks, edit, el('h3', {}, 'Choix'), choice);

  let shown: Proposal | null = null;
  let held = false;
  /** Boxes whose words are kept when they are left, or when the page goes. */
  let boxes: { c: number; box: HTMLInputElement; was(): string; keep(): Done }[] = [];
  const there = (c: number) => !!shelf.judged()?.criteria?.some((x) => x.id === c);
  function flush(): void { for (const b of boxes) if (there(b.c) && b.box.value.trim() !== b.was()) { const wrong = b.keep(); if (wrong) { say(wrong); b.box.value = b.was(); } } }
  function add(): void {
    const wrong = shelf.criterion(null, more.value);
    say(wrong, 'Critère ajouté pour toutes les propositions.');
    if (!wrong) more.value = '';
    (adding.hidden ? summary : more).focus();
  }
  /** The last thing that erased words, until something else is written. */
  let undo: { was: Said; after: string } | null = null;
  const again = el('div', { class: 'actions' });
  function erase(what: string, beside: HTMLElement, act: () => Done, done: () => string): void {
    flush();
    const was = shelf.said();
    const wrong = act();
    say(wrong, wrong ? undefined : done());
    if (wrong) return;
    undo = { was, after: JSON.stringify(shelf.said()) };
    const button = el('button', { class: 'btn', type: 'button', onclick: () => {
      const no = undo && shelf.sayAgain(undo.was);
      undo = null;
      again.remove();
      say(no ?? null, 'Rétabli.');
      (beside === edit ? summary : choice.querySelector('button'))?.focus();
    } }, `Rétablir ${what}`);
    again.replaceChildren(button);
    beside.after(again);
    button.focus();
  }

  // --- criteria ---------------------------------------------------------------
  const now = (id: number) => shelf.judged()?.list.find((p) => p.id === id);
  const markOf = (id: number, c: number) => now(id)?.marks?.find((m) => m.c === c);
  const textOf = (c: number) => shelf.judged()?.criteria?.find((x) => x.id === c)?.text ?? '';
  let made = '';
  const states: (() => void)[] = [];
  function drawCriteria(p: Proposal, criteria: Criterion[]): void {
    // The same boxes and buttons as long as the list is the same: a press must end where it began.
    const next = JSON.stringify([p.id, criteria.map((c) => c.id)]);
    if (next !== made) {
      flush();
      if (shown?.id !== p.id || !made) edit.open = !criteria.length;
      made = next;
      boxes = [];
      states.length = 0;
      marks.replaceChildren(...criteria.map((c) => {
        const judge = (is?: 'atout' | 'reserve') => shelf.judge(p.id, { c: c.id, is, say: note.value });
        const buttons = KINDS.map((k) => el('button', { type: 'button', onclick: () => say(judge(markOf(p.id, c.id)?.is === k ? undefined : k)) }, SAYS[k]));
        const note = el('input', { class: 'inp', type: 'text', maxlength: SAY_MAX, autocomplete: 'off', placeholder: 'En quelques mots', onchange: () => flush() }) as HTMLInputElement;
        boxes.push({ c: c.id, box: note, was: () => markOf(p.id, c.id)?.say ?? '', keep: () => judge(markOf(p.id, c.id)?.is) });
        const title = el('b', {});
        const box = el('div', { class: 'et-crit', role: 'group' }, title, el('div', { class: 'seg-group' }, ...buttons), note);
        states.push(() => {
          const text = textOf(c.id);
          title.textContent = text;
          box.setAttribute('aria-label', text);
          note.setAttribute('aria-label', `${text} : en quelques mots`);
          const m = markOf(p.id, c.id);
          buttons.forEach((b, i) => { const on = m?.is === KINDS[i]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
          if (document.activeElement !== note) note.value = m?.say ?? '';
        });
        return box;
      }));
      lines.replaceChildren(...criteria.map((c, i) => {
        const box = el('input', { class: 'inp', type: 'text', maxlength: CRITERION_MAX, autocomplete: 'off', 'aria-label': `Critère ${i + 1}`, onchange: () => flush() }) as HTMLInputElement;
        boxes.push({ c: c.id, box, was: () => textOf(c.id), keep: () => shelf.criterion(c.id, box.value) });
        states.push(() => { if (document.activeElement !== box) box.value = textOf(c.id); });
        return el('div', { class: 'et-line-edit' }, box, el('div', { class: 'actions' }, deliberate(el('button', { class: 'btn', type: 'button', 'aria-label': `Retirer le critère ${i + 1}` }, 'Retirer'), `Retirer ce critère, et ce qui en a été dit pour toutes les propositions`, () => erase('le critère et ses avis', edit, () => shelf.dropCriterion(c.id), () => 'Critère retiré, avec ce qui en a été dit pour toutes les propositions.'))));
      }));
      summary.textContent = criteria.length ? `Modifier les critères (${criteria.length})` : 'Écrire vos critères';
      adding.hidden = criteria.length >= MAX_CRITERIA;
    }
    for (const f of states) f();
  }

  // --- the choice --------------------------------------------------------------
  /** Reasons being written, by proposal: another one may be looked at meanwhile. */
  const drafts = new Map<number, Draft>();
  try {
    for (const [id, d] of JSON.parse(store.read() ?? '[]') as [number, Partial<Draft>][]) drafts.set(id, { ...Object.fromEntries(ASKED.map(([k]) => [k, String(d[k] ?? '').slice(0, TEXT_MAX)])) as Omit<Draft, 'copy'> as Draft, ...(typeof d.copy === 'boolean' ? { copy: d.copy } : {}) });
  } catch { /* not a list: nothing was waiting */ }
  const saveDrafts = () => store.keep(JSON.stringify([...drafts].filter(([, d]) => ASKED.some(([k]) => d[k].trim()))));
  let stood = '';
  /** What follows the drawing while the words stay under the hand. */
  let follow = () => {};
  function drawChoice(p: Proposal): void {
    const chosen = shelf.judged()?.choice;
    const other = chosen && chosen.id !== p.id ? now(chosen.id) : undefined;
    const draft = drafts.get(p.id);
    const changed = chosen?.id === p.id && chosen.sign !== signOf(p);
    const state = JSON.stringify([p.id, !!draft, other?.name, ...(draft ? [chosen?.id] : [chosen, changed])]);
    if (state !== stood) {
      stood = state;
      const inHand = choice.contains(document.activeElement);
      if (draft) form(p, draft, chosen && (other ? called(other) : `la proposition ${chosen.id}`));
      else {
        rest(p, chosen, other, changed);
        if (inHand) choice.querySelector('button')?.focus();
      }
    }
    follow();
  }
  function rest(p: Proposal, chosen: Choice | undefined, other: Proposal | undefined, changed: boolean): void {
    const open = (words: Draft) => { drafts.set(p.id, words); drawChoice(p); choice.querySelector('textarea')?.focus(); };
    const blank = { why: '', less: '', take: '' };
    if (chosen?.id === p.id) {
      choice.replaceChildren(
        el('p', {}, el('b', {}, 'Proposition retenue'), chosen.day ? `, le ${dayWords(chosen.day)}.` : '.', changed ? ' Son dessin a changé depuis.' : ''),
        ...ASKED.flatMap(([k, label]) => (chosen[k] ? [el('p', {}, el('b', {}, label), el('br', {}), chosen[k]!)] : [])),
        el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => open({ ...blank, why: chosen.why, less: chosen.less ?? '', take: chosen.take ?? '' }) }, 'Modifier les raisons'),
          deliberate(el('button', { class: 'btn', type: 'button' }, 'Retirer le choix'), `Ne plus retenir « ${called(p)} ». Les raisons écrites sont effacées.`, () => erase('le choix et ses raisons', choice, () => shelf.unretain(), () => 'Plus aucune proposition n’est retenue.'))));
    } else {
      choice.replaceChildren(
        el('p', { class: 'srcline' }, chosen ? `Retenue : ${other ? called(other) : `la proposition ${chosen.id}`}.` : 'Polis donne des mesures. C’est vous qui choisissez, et qui dites pourquoi.'),
        el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => open(blank) }, chosen ? 'Retenir plutôt celle-ci…' : 'Retenir…')));
    }
    const buttons = [...choice.querySelectorAll('button')];
    follow = () => { for (const b of buttons) b.disabled = held; };
  }
  /** `before`: the one that was chosen, whose reasons are replaced. */
  function form(p: Proposal, words: Draft, before: string | undefined): void {
    const same = shelf.judged()?.choice?.id === p.id;
    const copy = el('input', { type: 'checkbox', id: 'et-copie', onchange: () => { words.copy = copy.checked; saveDrafts(); } }) as HTMLInputElement;
    const close = () => { drafts.delete(p.id); saveDrafts(); };
    const wrong = el('p', { class: 'srcline', role: 'alert' });
    const boxesOf = ASKED.map(([k, label, hint]) => {
      const box = el('textarea', { id: `et-${k}`, class: 'inp', rows: 3, maxlength: TEXT_MAX, placeholder: hint, oninput: () => { words[k] = box.value; wrong.textContent = ''; saveDrafts(); } }) as HTMLTextAreaElement;
      box.value = words[k];
      return el('div', { class: 'et-words' }, el('label', { for: box.id }, label), box);
    });
    const replaces = before && !same ? `Remplace le choix de « ${before} » et ses raisons.` : '';
    const keep = () => {
      const put = () => {
        const no = shelf.retain(p.id, words, copy.checked, today());
        wrong.textContent = no ?? '';
        if (!no) close();
        return no;
      };
      if (!words.why.trim()) { put(); choice.querySelector('textarea')?.focus(); return; }
      const [bin, copied] = [shelf.bin().length, copy.checked];
      const done = () => `« ${called(p)} » est retenue.${copied ? ` « Volume » en est maintenant une copie.${shelf.bin().length > bin ? ' Son dessin d’avant est dans la corbeille.' : ''}` : ''}`;
      if (before) erase('les raisons d’avant', choice, put, done);
      else if (!put()) say(null, done());
      const q = now(p.id);
      if (q) drawChoice(q);
    };
    const hint = el('p', { class: 'srcline' });
    const yes = deliberate(el('button', { class: 'btn primary', type: 'button' }, 'Retenir'), `Retenir « ${called(p)} ». ${replaces}`.trim(), keep);
    choice.replaceChildren(...(replaces ? [el('p', { class: 'srcline' }, replaces)] : []), ...boxesOf,
      el('label', { class: 'rv-check' }, copy, 'Copier dans « Volume », pour la développer'), hint, wrong,
      el('div', { class: 'actions' }, yes, el('button', { class: 'btn', type: 'button', onclick: () => { close(); const q = now(p.id); if (q) drawChoice(q); choice.querySelector('button')?.focus(); } }, 'Annuler')));
    follow = () => {
      const free = shelf.volumeFree();
      copy.checked = words.copy ?? (free && !same);
      hint.textContent = free ? 'L’étude reste comme elle a été jugée.' : '« Volume » a déjà un autre dessin. Si vous cochez, il ira dans la corbeille du projet.';
      yes.disabled = held;
    };
  }

  return {
    root, flush,
    /** `busy`: somebody holds a volume. */
    draw(p: Proposal, busy: boolean): void {
      if (shown?.id !== p.id) flush();
      held = busy;
      drawCriteria(p, shelf.judged()?.criteria ?? []);
      shown = p;
      drawChoice(p);
      if (undo && JSON.stringify(shelf.said()) !== undo.after) { undo = null; again.remove(); }
    },
  };
}
