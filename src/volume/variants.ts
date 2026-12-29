/**
 * Two variants of the volume, A and B. The one shown is the project's drawing; the other waits in `project.variants`, so that
 * duplicating, switching, renaming and deleting are ordinary steps that « Annuler » takes back.
 */

import { keep } from '../data/keep';
import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import { refusal, type Block } from './blocks';
import type { Model, Project } from './model';
import { MAX_TEXT, NAME_MAX, readVariants, variantsSlot, type Variants } from './variants-part';

/** Words when it cannot be done, else null. */
type Done = string | null;
const did = (m: Model, patch: Partial<Project>, pick = true): Done => {
  // Worked out from what is kept: a solution only shown (terrain/offer.ts) has no part in it.
  if (!m.preview(null) || !m.edit(patch)) return m.why();
  if (pick) m.select(null); // the same number is another volume there
  return null;
};
/** Must be read again from the project file as its second drawing. */
const tooBig = (blocks: Block[]): Done => refusal(blocks) ?? (JSON.stringify(blocks).length > MAX_TEXT - 1000 ? 'Dessin trop détaillé pour garder deux variantes : simplifiez les contours.' : null);

/** The drawing becomes A, and a copy of it, B, is shown. */
export function duplicate(m: Model): Done {
  const p = m.settled;
  if (p.variants) return 'Il y a déjà deux variantes.';
  return tooBig(p.blocks) ?? did(m, { variants: { on: 1, names: ['Variante A', 'Variante B'], other: p.blocks } });
}
export function show(m: Model, i: 0 | 1): Done {
  const { variants: v, blocks, baseZ } = m.settled;
  if (!v || v.on === i) return null;
  return tooBig(blocks) ?? did(m, { blocks: v.other, baseZ: v.z ?? baseZ, variants: { ...v, on: i, other: blocks, ...(v.z === undefined ? {} : { z: baseZ }) } });
}
export function rename(m: Model, i: 0 | 1, name: string): Done {
  const v = m.settled.variants;
  const text = name.trim().slice(0, NAME_MAX).trim();
  if (!v || text === v.names[i]) return null;
  if (!text) return 'Donnez un nom.';
  if (text === v.names[1 - i]) return 'L’autre variante porte déjà ce nom.';
  return did(m, { variants: { ...v, names: i ? [v.names[0], text] : [text, v.names[1]] } }, false);
}
export function drop(m: Model, i: 0 | 1): Done {
  const v = m.settled.variants;
  if (!v) return null;
  return did(m, v.on === i ? { blocks: v.other, baseZ: v.z ?? m.project.baseZ, variants: undefined } : { variants: undefined }, v.on === i);
}
/** Volumes of A and of B. */
export const both = (p: Project): [Block[], Block[]] | null => (p.variants ? (p.variants.on ? [p.variants.other, p.blocks] : [p.blocks, p.variants.other]) : null);

// --- kept in the browser -----------------------------------------------------

/** The drawing alone, as every Polis reads it. */
export const drawingOf = ({ variants: _, plants: __, ...p }: Project): Project => p;
export function withVariants(p: Project, parcelId: string): Project {
  let v: Variants | null = null;
  try { v = readVariants(JSON.parse(localStorage.getItem(variantsSlot(parcelId)) ?? 'null')); } catch { /* damaged: left where it is */ }
  return v ? { ...drawingOf(p), variants: v } : drawingOf(p); // the trees come after (plant-tool.ts)
}
/**
 * Drawing and other variant, one straight after the other; both or neither, or a switch would lose one of them. False when the
 * browser is full. What could not be read at opening is not erased until there is something to write in its place.
 */
export function createKeeper(parcelId: string, key: string, corners: string, opened: Project): (p: Project) => boolean {
  const slot = variantsSlot(parcelId);
  let had = !!opened.variants;
  /** Already there: not written again at every movement of a volume. */
  let written: Variants | undefined;
  return (p) => {
    const before = localStorage.getItem(slot);
    if (p.variants) {
      if ((before === null || p.variants !== written) && !keep(slot, JSON.stringify(p.variants))) return false;
    } else if (had) localStorage.removeItem(slot);
    if (keep(key, JSON.stringify({ corners, project: drawingOf(p) }))) {
      had ||= !!p.variants;
      written = p.variants;
      return true;
    }
    written = undefined;
    if (before === null) localStorage.removeItem(slot); else if (localStorage.getItem(slot) !== before) keep(slot, before);
    return false;
  };
}

// --- in the panel --------------------------------------------------------------

export function variantsSection(model: Model, o: { compare(): void; /** Before another variant takes the place of this one. */ leaving(): void }) {
  const body = el('div', {});
  const said = el('p', { class: 'srcline', role: 'status' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Variantes du volume'), body, said);
  const say = (wrong: Done, done = '') => { said.textContent = wrong ?? done; };
  let drawn: Variants | undefined | null = null;
  let held = false;
  function draw(): void {
    const v = model.project.variants;
    if (drawn === v && held === model.busy()) return;
    [drawn, held] = [v, model.busy()];
    if (!v) {
      body.replaceChildren(
        el('p', { class: 'srcline' }, 'Un seul volume. Dupliquez-le pour en essayer un autre et comparer les deux.'),
        el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', disabled: held, onclick: () => { o.leaving(); say(duplicate(model), 'Variante B : une copie, que vous pouvez modifier. A est gardée.'); } }, 'Dupliquer en variante B')));
      return;
    }
    const name = el('input', { id: 'vw-variante', class: 'inp', type: 'text', maxlength: NAME_MAX, value: v.names[v.on], autocomplete: 'off', onchange: () => {
      const wrong = rename(model, v.on, name.value);
      if (wrong) name.value = v.names[v.on];
      say(wrong);
    } }) as HTMLInputElement;
    body.replaceChildren(
      el('div', { class: 'vw-blocks', role: 'group', 'aria-label': 'Variante affichée' }, ...([0, 1] as const).map((i) => el('button', {
        class: `vw-block${v.on === i ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v.on === i), disabled: held,
        onclick: () => { if (v.on !== i) { o.leaving(); say(show(model, i)); } },
      }, el('span', {}, `${'AB'[i]} · ${v.names[i]}`), el('span', { class: 'mono' }, v.on === i ? 'affichée' : 'afficher')))),
      el('div', { class: 'vw-field' }, el('label', { for: 'vw-variante' }, 'Nom'), name, el('span', { class: 'muted' }, '')),
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', type: 'button', onclick: () => { say(null); o.compare(); } }, 'Comparer'),
        deliberate(el('button', { class: 'btn', type: 'button', disabled: held }, `Supprimer ${'AB'[v.on]}`), `Supprimer « ${v.names[v.on]} » et garder l’autre`, () => say(drop(model, v.on), 'Variante supprimée. « Annuler » la remet.'))),
      el('p', { class: 'srcline' }, `Les mesures, le plan, la coupe et les exports sont ceux de la variante affichée. ${v.z === undefined ? 'Sol fini et bâtiments enlevés sont communs aux deux.' : 'Chacune a son sol fini ; les bâtiments enlevés sont communs aux deux.'} Les règles confirmées sont celles de la parcelle.`));
  }
  const unhear = model.subscribe(draw);
  draw();
  return { root, dispose: unhear };
}
