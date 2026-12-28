/**
 * A page in the frame of « L'Établi »: Projets, Planches, the dossier, the field sheet, the synthesis.
 * It takes the place of the map, and leaves the bar, the steps and the assistant in reach.
 */

import { el } from './dom';
import { tool } from './shell';

const CROSS = 'M6 6l12 12M18 6L6 18';
/** `data-busy`: a page that must not close now. */
const pages = () => [...document.querySelectorAll<HTMLDialogElement>('dialog.page[open]')];
const known = new WeakSet<HTMLDialogElement>();
const opener = new WeakMap<HTMLDialogElement, HTMLElement>();
const BOARDS = '[data-step=maps]';

/** Closes the pages open over the map. Each keeps its last words as it closes. True when there was one. */
export function leavePages(...except: (Element | undefined)[]): boolean {
  const all = pages().filter((p) => !except.includes(p) && !p.hasAttribute('data-busy'));
  all.forEach((p) => p.close());
  cover(); // at once: what comes back into sight may be given the focus by the caller
  return all.length > 0;
}

/** What may not take the focus: what a page or the workshop hides. In the « Table » layout the list lies over both. */
export function coveredBy(page: boolean, shop: boolean, table: boolean): string[] {
  if (!page && !shop) return [];
  return ['#act', ...(table ? [] : ['#list']), '.mid', '#dock', ...(page && shop ? ['#workshop'] : [])];
}

function cover(): void {
  const open = pages();
  const under = new Set(coveredBy(!!open.length, !!document.getElementById('workshop'), document.documentElement.hasAttribute('data-table')));
  for (const place of ['#act', '#list', '.mid', '#dock', '#workshop']) {
    const box = document.querySelector<HTMLElement>(place);
    if (box) box.inert = under.has(place);
  }
  // A page under another one (the dossier over « Planches »).
  document.querySelectorAll<HTMLDialogElement>('dialog.page').forEach((p) => { p.inert = p.open && p !== open.at(-1); });
}

/** Follows the workshop as it comes and goes, and the « Table » layout. */
export function watchCover(): void {
  listen();
  new MutationObserver(cover).observe(document.body, { childList: true });
  new MutationObserver(cover).observe(document.documentElement, { attributeFilter: ['data-table'] });
}

/** The line of actions of a page: its title, its commands, and the way out. */
export const pageHead = (id: string, title: string, close: () => void, ...tools: (Node | null | false | undefined)[]): HTMLElement =>
  el('header', { class: 'act page-act', role: 'toolbar', 'aria-labelledby': id }, el('h1', { id }, title), ...tools, el('span', { class: 'vw-gap' }), tool('Fermer', CROSS, close));

const mark = () => {
  const step = pages().filter((p) => p.dataset.rail).at(-1)?.dataset.rail;
  document.querySelectorAll('.rail button').forEach((b) => b.classList.toggle('here', !!step && b.matches(step)));
  document.documentElement.toggleAttribute('data-page', !!step);
  cover();
};

let listening = false;
function listen(): void {
  if (listening) return;
  listening = true;
  // Any step of the rail takes the place of the page; its own step is already there.
  document.querySelector('.rail')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button');
    if (!b || !pages().length) return;
    if (b.classList.contains('here')) {
      e.stopImmediatePropagation();
      leavePages(pages().find((p) => p.dataset.rail && b.matches(p.dataset.rail))); // what lies over it goes
    } else leavePages();
  }, true);
  // Escape closes the page on top, wherever the focus is, but yields first to what is open over it.
  document.addEventListener('keydown', (e) => {
    const top = pages().at(-1);
    if (e.key !== 'Escape' || e.defaultPrevented || !top || top.hasAttribute('data-busy')) return;
    const within = (e.target as Element).closest?.('dialog');
    if ((within && within !== top) || document.querySelector(':popover-open, .dl-card, #search-results:not([hidden]), dialog:modal')) return;
    e.preventDefault();
    top.close();
  });
}

/** Shows `dialog` in the frame, alone. `rail`: selector of the button of the rail that leads to it, if one does. */
export function openPage(dialog: HTMLDialogElement, rail?: string): void {
  listen();
  const from = document.activeElement;
  // A page with no step of its own opens over « Planches », which is there again when it closes.
  const boards = rail || dialog.dataset.rail ? undefined : pages().find((p) => p.dataset.rail === BOARDS);
  leavePages(dialog, boards);
  if (rail) dialog.dataset.rail = rail;
  if (from instanceof HTMLElement && from !== document.body && !dialog.contains(from)) opener.set(dialog, from);
  if (!known.has(dialog)) {
    known.add(dialog);
    dialog.addEventListener('close', () => queueMicrotask(() => {
      mark();
      // Back to what opened it, unless the focus has already gone somewhere.
      const at = document.activeElement;
      const back = opener.get(dialog);
      if (!at || at === document.body || dialog.contains(at)) (back?.isConnected ? back : pages().at(-1))?.focus({ preventScroll: true });
    }));
  }
  dialog.classList.add('page');
  dialog.tabIndex = -1;
  if (!dialog.isConnected) document.body.append(dialog);
  if (!dialog.open) dialog.show();
  dialog.focus({ preventScroll: true }); // the page itself, not its first button
  mark();
}
