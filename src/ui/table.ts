/**
 * Table mode: an 85-inch touch screen, two people face to face, one shared view. The interface is the regular one:
 * same places, same buttons, same words. Only three things differ: larger targets and text (src/styles/table.css),
 * the slow slide asked of every pointer (deliberate.ts), and « Demi-tour » for the person opposite.
 * Chosen by a button, never guessed, and kept for this window only.
 */

import { el } from './dom';
import { icon, tool } from './shell';
import { openWorkshopHandle } from '../volume/handle';

/**
 * Large targets while the table mode is on, whatever touch.ts decides. `release` puts back what it would have
 * said: the last value it wrote, or what the last pointer used means.
 */
export function holdTouch(root: { dataset: Record<string, string | undefined> }) {
  let wanted = root.dataset.input;
  const keep = () => {
    if (root.dataset.input === 'touch') return;
    wanted = root.dataset.input;
    root.dataset.input = 'touch';
  };
  keep();
  return {
    keep,
    used(pointerType: string): void { if (pointerType === 'touch') wanted = 'touch'; else if (pointerType === 'mouse') wanted = undefined; },
    release(): void {
      if (wanted === undefined) delete root.dataset.input;
      else root.dataset.input = wanted;
    },
  };
}

const KEPT = 'polis.tableLayout';
const TABLE = 'M3 8h18M5 8v10M19 8v10M3 8l2-3h14l2 3';
const TURN = 'M5 9a8 8 0 0 1 14-1M19 4v4h-4M19 15a8 8 0 0 1-14 1M5 20v-4h4';

export function mountTable(opts: { turnMap(): void }) {
  const root = document.documentElement;
  let touch: ReturnType<typeof holdTouch> | null = null;
  const on = () => root.hasAttribute('data-table');

  const turn = tool('Demi-tour', TURN, () => {
    if (document.getElementById('workshop')) openWorkshopHandle()?.turn?.();
    else opts.turnMap();
  }, { title: 'Tourne la carte, la maquette ou le mur des études pour la personne en face' });
  turn.hidden = true;

  /** The 2D plan does not turn. The workshop opens, closes and changes its views on its own. */
  let seen: Element | null = null;
  const views = new MutationObserver(() => sayTurn());
  function sayTurn(): void {
    const box = document.querySelector('#workshop .vw-views');
    if (box !== seen) {
      seen = box;
      views.disconnect();
      if (box) {
        views.observe(box, { attributeFilter: ['data-mode'] });
        views.observe(box.closest('.vw')!, { attributeFilter: ['data-wall'] });
      }
    }
    // Google's view and the wall of « Études » turn, whatever lies under them.
    turn.disabled = box?.getAttribute('data-mode') === 'plan' && !document.querySelector('.rv, .vw[data-wall]');
  }
  const shop = new MutationObserver(sayTurn);
  const input = new MutationObserver(() => touch?.keep());
  const used = (e: PointerEvent) => touch?.used(e.pointerType);

  function set(table: boolean): void {
    if (table === on()) return;
    root.toggleAttribute('data-table', table);
    turn.hidden = !table;
    button.setAttribute('aria-pressed', String(table));
    try { if (table) sessionStorage.setItem(KEPT, '1'); else sessionStorage.removeItem(KEPT); } catch { /* this time only */ }
    if (table) {
      touch = holdTouch(root);
      input.observe(root, { attributeFilter: ['data-input'] });
      shop.observe(document.body, { childList: true });
      window.addEventListener('pointerup', used, true);
      sayTurn();
    } else {
      for (const w of [input, shop, views]) w.disconnect();
      seen = null;
      window.removeEventListener('pointerup', used, true);
      touch?.release();
      touch = null;
    }
    window.dispatchEvent(new Event('resize'));
  }

  const button = el('button', { class: 'tb', type: 'button', 'aria-pressed': 'false', title: 'Pour la table tactile : mêmes écrans, boutons et textes plus grands', onclick: () => set(!on()) }, icon(TABLE), el('span', { class: 'lab' }, 'Table'));
  const end = document.getElementById('bar-end')!;
  end.prepend(turn); // on the left: the buttons at the right end keep their places
  end.insertBefore(button, end.lastElementChild); // before light and dark
  try { if (sessionStorage.getItem(KEPT)) set(true); } catch { /* not kept */ }

  return { on, toggle: () => set(!on()) };
}
