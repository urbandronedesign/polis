/** « Propositions », in the list of the workshop: make, open, name, delete, bring back. */

import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import type { Model } from '../volume/model';
import { floorAreaOf, heightOf } from '../volume/model';
import { NAME_MAX } from '../volume/variants-part';
import { MAX_PROPOSALS } from './part';
import { called, originOf, withDrawn, type Card, type Done, type Shelf } from './shelf';

const n = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export interface ListOptions {
  /** Something of the project is kept but not shown. */
  note: string | null;
  compare(): void;
  /** Before another drawing takes the place of this one. */
  leaving(): void;
}
/** « Corbeille »: null when it is empty. */
export function binBox(shelf: Shelf, say: (wrong: Done, done?: string) => void, open = false): HTMLElement | null {
  const bin = shelf.bin();
  return bin.length ? el('details', { class: 'vw-bin', open }, el('summary', {}, `Corbeille (${bin.length})`),
    ...bin.map((p) => el('div', { class: 'vw-block' }, el('span', {}, called(p)), el('button', { class: 'btn', type: 'button', onclick: () => say(shelf.restore(p.id), 'De retour dans la liste.') }, 'Reprendre'))),
    el('div', { class: 'actions' }, deliberate(el('button', { class: 'btn', type: 'button' }, 'Vider la corbeille'), 'Effacer pour toujours ce qui est dans la corbeille', () => say(shelf.empty(), 'Corbeille vidée.')))) : null;
}

export function proposalsSection(model: Model, shelf: Shelf, o: ListOptions) {
  const said = el('p', { class: 'srcline', role: 'status' });
  const cards = el('div', { class: 'vw-blocks', role: 'group', 'aria-label': 'Dessin affiché' });
  const name = el('input', { id: 'vw-proposition', class: 'inp', type: 'text', maxlength: NAME_MAX, autocomplete: 'off', onchange: () => {
    const id = shelf.open;
    if (id === null) return;
    const wrong = shelf.rename(id, name.value);
    if (wrong) name.value = shelf.card(id)?.name ?? '';
    say(wrong);
  } }) as HTMLInputElement;
  const naming = el('div', {}, el('div', { class: 'vw-field' }, el('label', { for: name.id }, 'Nom'), name, el('span', { class: 'muted' }, '')));
  const say = (wrong: Done, done = '') => { said.textContent = wrong ?? done; };
  /** Every way to another drawing goes through here. */
  const go = (f: () => Done, done = ''): void => { o.leaving(); say(f(), done); };
  const copy = el('button', { class: 'btn primary', type: 'button', title: 'Une nouvelle proposition, copie du dessin affiché', onclick: () => go(() => shelf.add('copy'), 'Une copie, que vous pouvez modifier. L’original est gardé.') }, 'Dupliquer');
  const blank = el('button', { class: 'btn', type: 'button', title: 'Une nouvelle proposition, sans volume', onclick: () => go(() => shelf.add('empty'), 'Terrain vide : dessinez un volume.') }, 'Partir de rien');
  const compare = el('button', { class: 'btn', type: 'button', onclick: () => { say(null); o.compare(); } }, 'Comparer');
  const making = el('div', { class: 'actions' }, copy, blank, compare);
  const more = el('div', {});
  const words = el('p', { class: 'srcline' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Propositions'),
    o.note ? el('p', { class: 'srcline', role: 'note' }, o.note) : null, cards, naming, making, more, said, words);

  const figures = (c: Card): string => {
    if (!c.drawn.blocks.length) return 'vide';
    const p = withDrawn(model.project, c.drawn);
    return `${n(heightOf(p), 1)} m · ${n(floorAreaOf(p))} m²`;
  };
  let drawn: unknown[] = [];
  /** A finger or a button is down here: what it presses must still be there when it lets go. */
  let down = false;
  let owed = false;
  let soon = 0;
  const press = () => { clearTimeout(soon); down = true; };
  const lift = () => { if (down) soon = window.setTimeout(() => { down = false; if (owed) draw(); }, 60); };
  root.addEventListener('pointerdown', press, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, lift, true);
  function draw(): void {
    owed = down;
    if (down) return;
    // While a volume moves, its figures are read above; here, once the hand has let go.
    if (root.closest('[hidden]')) return;
    const list = shelf.cards();
    const { open } = shelf;
    const held = model.busy();
    const bin = shelf.bin();
    const kept = shelf.judged()?.choice?.id;
    const next = [open, held, bin, kept, ...list.flatMap((c) => [c.id, c.name, c.drawn.blocks])];
    if (next.length === drawn.length && next.every((x, i) => x === drawn[i])) return;
    // The button under the finger or the keyboard stays the same one while the list does.
    const focus = document.activeElement instanceof HTMLElement && cards.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    drawn = next;
    cards.replaceChildren(...list.map((c) => el('button', {
      class: `vw-block${c.id === open ? ' on' : ''}`, type: 'button', 'data-id': String(c.id), 'aria-pressed': String(c.id === open), disabled: held,
      onclick: () => { if (c.id !== shelf.open) go(() => shelf.show(c.id)); },
    }, el('span', {}, called(c), kept !== c.id && c.from === undefined ? null : el('small', { class: 'muted' }, ` ${[kept === c.id ? 'retenue' : '', originOf(c)].filter(Boolean).join(' · ')}`)), el('span', { class: 'mono' }, figures(c)))));
    if (focus !== undefined) cards.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus({ preventScroll: true });
    const now = list.find((c) => c.id === open)!;
    naming.hidden = open === null;
    if (document.activeElement !== name || name.dataset.id !== String(open)) name.value = now.name;
    name.dataset.id = String(open);
    copy.disabled = blank.disabled = held || !!shelf.closed || list.length > MAX_PROPOSALS;
    compare.disabled = held;
    compare.hidden = list.length < 2;
    const wide = !!more.querySelector<HTMLDetailsElement>('.vw-bin')?.open;
    more.replaceChildren(
      ...(open === null ? [] : [el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn', type: 'button', disabled: held, title: '« Volume » devient une copie de cette proposition' }, 'Reprendre dans « Volume »'), `Copier « ${called(now)} » dans « Volume »`,
          () => {
            const before = shelf.bin().length;
            const wrong = (o.leaving(), shelf.toVolume(new Date().toLocaleDateString('fr-FR')));
            say(wrong, `« Volume » est maintenant une copie de « ${called(now)} ».${shelf.bin().length > before ? ' Son dessin d’avant est dans la corbeille.' : ''}`);
          }),
        deliberate(el('button', { class: 'btn', type: 'button', disabled: held }, `Supprimer ${open}`), `Mettre « ${called(now)} » à la corbeille`, () => go(() => shelf.remove(open), 'À la corbeille du projet : vous pouvez la reprendre.')))]),
      ...[binBox(shelf, say, wide) ?? []].flat());
    const lost = shelf.unread();
    words.textContent = [
      list.length < 2 ? 'Dupliquez le dessin avant de prendre une autre direction : chaque proposition garde ses volumes, ses arbres et son niveau de sol.'
        : `Ce que vous dessinez est enregistré dans « ${called(now)} ». Les mesures, le plan, la coupe et les exports sont ceux de ce dessin. Bâtiments enlevés, règles et façon de terrasser sont communs à tous.`,
      lost ? `${lost} ${lost > 1 ? 'propositions illisibles sont gardées' : 'proposition illisible est gardée'} dans le projet.` : '',
    ].filter(Boolean).join(' ');
  }
  let asked = false;
  const later = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; draw(); }); } };
  const stops = [model.subscribe(later), shelf.subscribe(later)];
  return { root, draw, dispose: () => {
    clearTimeout(soon);
    for (const f of stops) f();
    for (const t of ['pointerup', 'pointercancel']) window.removeEventListener(t, lift, true);
  } };
}
