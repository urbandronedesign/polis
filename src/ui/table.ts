/**
 * The « Table » layout: an 85-inch touch screen lying flat, two people face to face, one shared view.
 * Chosen by a button, never guessed, and kept for this window only. Places are set by src/styles/table.css
 * (`data-table` on <html>); this file adds the two edges and undoes all of it on « Quitter ».
 */

import { el } from './dom';
import { icon, tool, type Shell } from './shell';
import { setTheme, theme } from './theme';
import { openWorkshopHandle } from '../volume/handle';

export type Edge = 'near' | 'far';
export interface PanelState { side: Edge; open: boolean }

/** « Panneau ici »: brings the panel to this edge; touched again there, hides it. */
export const pressPanel = (s: PanelState, edge: Edge): PanelState => ({ side: edge, open: !(s.open && s.side === edge) });

/**
 * Large targets while the table layout is on, whatever touch.ts decides. `release` puts back what it would have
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
const DRAW = {
  table: 'M3 8h18M5 8v10M19 8v10M3 8l2-3h14l2 3',
  turn: 'M5 9a8 8 0 0 1 14-1M19 4v4h-4M19 15a8 8 0 0 1-14 1M5 20v-4h4',
  panel: 'M6 4h12v16H6zM6 9h12',
  layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5',
  light: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  quit: 'M14 6l-6 6 6 6',
  cut: 'M3 12h18M7 8v8M17 8v8',
  undo: 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3',
};

export function mountTable(shell: Shell, opts: { turnMap(): void; address(): string }) {
  const root = document.documentElement;
  let panel: PanelState = { side: 'near', open: true };
  let before: { list: boolean; details: boolean } | null = null;
  let touch: ReturnType<typeof holdTouch> | null = null;
  const on = () => root.hasAttribute('data-table');

  // --- the two edges ---
  const address = el('p', { class: 'tb-where' });
  const sayWhere = () => {
    const parts = [...document.getElementById('where')!.children].map((c) => c.textContent ?? '');
    const found = parts.length ? opts.address() : '';
    const [first, ...rest] = found ? [found, ...parts] : parts;
    address.replaceChildren(...(first ? [el('b', {}, first), el('span', {}, rest.join(' · '))] : []));
  };
  const panelButtons = (['near', 'far'] as const).map((edge) => tool('Panneau ici', DRAW.panel, () => setPanel(pressPanel(panel, edge)), { 'data-edge': edge }));
  const lamps = [0, 1].map(() => tool('', DRAW.light, () => setTheme(theme() === 'dark' ? 'light' : 'dark')));
  const sayTheme = () => lamps.forEach((b) => { b.querySelector('.lab')!.textContent = theme() === 'dark' ? 'Clair' : 'Sombre'; });
  const turn = tool('Tourner la vue', DRAW.turn, () => {
    const w = document.getElementById('workshop');
    if (w) openWorkshopHandle()?.turn?.();
    else opts.turnMap();
  });
  /** The workshop, unless a page lies over it. */
  const shown = () => (document.getElementById('workshop')?.inert ? null : openWorkshopHandle());
  const cut = tool('Coupe', DRAW.cut, () => shown()?.cut?.());
  const undo = tool('Annuler', DRAW.undo, () => shown()?.model.undo());
  const far = el('div', { class: 'tb-far', role: 'toolbar', 'aria-label': 'Côté d’en face' }, turn, panelButtons[1], cut, undo, lamps[1], el('span', { class: 'tb-gap' }), address);
  const layers = tool('Couches', DRAW.layers, () => { shell.fold('list', !shell.isOpen('list'), false); say(); });
  const near = el('div', { class: 'tb-near', role: 'toolbar', 'aria-label': 'Table' }, layers, panelButtons[0], lamps[0], tool('Quitter', DRAW.quit, () => leave()));

  function say(): void {
    layers.setAttribute('aria-pressed', String(shell.isOpen('list')));
    panelButtons.forEach((b) => b.setAttribute('aria-pressed', String(panel.open && b.dataset.edge === panel.side)));
  }
  function setPanel(next: PanelState): void {
    panel = next;
    root.dataset.panel = next.side;
    shell.fold('details', next.open, false);
    say();
    window.dispatchEvent(new Event('resize')); // an open slide card follows its button
  }

  /** What depends on the workshop: it opens, closes and changes its views on its own. */
  let seen: Element | null = null;
  const views = new MutationObserver(() => sayVolume());
  function sayVolume(): void {
    const box = document.querySelector('#workshop .vw-views');
    if (box !== seen) {
      seen = box;
      views.disconnect();
      if (box) views.observe(box, { attributeFilter: ['data-mode'] });
    }
    cut.hidden = undo.hidden = !box;
    turn.hidden = box?.getAttribute('data-mode') === 'plan';
  }
  const watchers = [
    new MutationObserver(sayWhere),
    new MutationObserver(sayTheme),
    new MutationObserver(sayVolume),
    new MutationObserver(() => touch?.keep()),
  ];
  /** The row of steps is as wide as its words: the actions begin where it ends. */
  const rail = document.querySelector<HTMLElement>('.rail')!;
  const steps = new ResizeObserver(() => root.style.setProperty('--steps', `${rail.offsetWidth}px`));
  const used = (e: PointerEvent) => touch?.used(e.pointerType);
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as Element).closest?.('input, textarea, select')) return;
    if (document.querySelector('dialog[open], :popover-open, .dl-card, .fd:not([hidden]), .chat.open')) return;
    leave();
  };

  function enter(): void {
    if (on()) return;
    before = { list: shell.isOpen('list'), details: shell.isOpen('details') };
    root.setAttribute('data-table', '');
    try { sessionStorage.setItem(KEPT, '1'); } catch { /* this time only */ }
    document.body.append(far, near);
    touch = holdTouch(root);
    watchers[0].observe(document.getElementById('where')!, { childList: true, subtree: true });
    watchers[1].observe(root, { attributeFilter: ['data-theme'] });
    watchers[2].observe(document.body, { childList: true });
    watchers[3].observe(root, { attributeFilter: ['data-input'] });
    steps.observe(rail);
    window.addEventListener('pointerup', used, true);
    window.addEventListener('keydown', escape);
    shell.fold('list', false, false);
    sayWhere();
    sayTheme();
    sayVolume();
    setPanel({ side: 'near', open: true });
  }

  function leave(): void {
    if (!on()) return;
    watchers.forEach((w) => w.disconnect());
    views.disconnect();
    seen = null;
    steps.disconnect();
    window.removeEventListener('pointerup', used, true);
    window.removeEventListener('keydown', escape);
    far.remove();
    near.remove();
    root.removeAttribute('data-table');
    delete root.dataset.panel;
    root.style.removeProperty('--steps');
    touch?.release();
    touch = null;
    if (before) {
      shell.fold('list', before.list, false);
      shell.fold('details', before.details, false);
    }
    try { sessionStorage.removeItem(KEPT); } catch { /* nothing kept */ }
    window.dispatchEvent(new Event('resize'));
  }

  const button = el('button', { class: 'tb', type: 'button', title: 'Disposition pour la table tactile, deux personnes face à face', onclick: () => enter() }, icon(DRAW.table), el('span', { class: 'lab' }, 'Table'));
  const end = document.getElementById('bar-end')!;
  end.insertBefore(button, end.lastElementChild); // before light and dark
  try { if (sessionStorage.getItem(KEPT)) enter(); } catch { /* not kept */ }

  return { on, toggle: () => (on() ? leave() : enter()) };
}
