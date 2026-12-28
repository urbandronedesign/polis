/**
 * The frame by the keyboard: F6 and Maj+F6 go from region to region, Alt+T to the tools of the step,
 * the arrows from tool to tool inside a toolbar.
 */

import { el } from './dom';

/** The region after `at` (-1: the focus is in none), round and round. */
export const nextRegion = (count: number, at: number, back: boolean): number =>
  at < 0 ? (back ? count - 1 : 0) : (at + (back ? count - 1 : 1)) % count;

/** Where an arrow key leads in a toolbar of `count` tools, or null when the key is not for it. */
export function alongTools(key: string, at: number, count: number): number | null {
  if (at < 0 || !count) return null;
  if (key === 'ArrowRight') return (at + 1) % count;
  if (key === 'ArrowLeft') return (at + count - 1) % count;
  return key === 'Home' ? 0 : key === 'End' ? count - 1 : null;
}

/** In the order of the turn: bar, rail, list, view, details, assistant. The workshop and the pages bring their own. */
const REGIONS = ['.bar', '.rail', '#list, .vw-list', '.mid, .vw-views, dialog.page', '#dock, .vw-panel', '#chat'];
const FOCUSABLE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';

const seen = (x: HTMLElement) => x.checkVisibility({ visibilityProperty: true }) && !x.closest('[inert]');
const usable = (box: ParentNode, what = FOCUSABLE) => [...box.querySelectorAll<HTMLElement>(what)].filter((x) => !x.matches(':disabled') && seen(x));
/** The place of each region that is on the screen now; of two pages, the one on top. */
const regions = (): HTMLElement[] => REGIONS.map((s) => [...document.querySelectorAll<HTMLElement>(s)].filter(seen).at(-1)).filter((x) => !!x);

function enter(box: HTMLElement): void {
  const first = usable(box)[0];
  if (first) return first.focus();
  if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
  box.focus();
}

export function mountKeys(): void {
  // On the window and first: the assistant, the workshop and the Google view listen to the keys too.
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || document.querySelector('dialog:modal')) return;
    const target = e.target as HTMLElement;
    let to: HTMLElement | undefined;
    if (e.key === 'F6' && !e.altKey) {
      const all = regions();
      const box = all[nextRegion(all.length, all.findIndex((r) => r.contains(target)), e.shiftKey)];
      if (box) enter(box);
    } else if (e.altKey && e.code === 'KeyT') {
      // Of the page on top, else of the workshop, else of the map.
      const bar = [...document.querySelectorAll<HTMLElement>('dialog.page .act, .vw-bar, #act')].filter(seen);
      const tools = bar.find((b) => b.closest('dialog')) ?? bar[0];
      if (!tools) return;
      to = usable(tools)[0];
      to?.focus();
    } else {
      const bar = target.closest?.<HTMLElement>('[role=toolbar]');
      if (!bar || e.altKey || e.shiftKey || !target.matches('button, a[href]')) return; // fields, radios and the 3D keep their arrows
      const all = usable(bar, 'button, a[href]');
      const at = alongTools(e.key, all.indexOf(target), all.length);
      if (at === null) return;
      all[at].focus();
    }
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true });
}

/** « Aide »: the list of shortcuts. */
export function showKeys(): void {
  const keys: [string, string][] = [['F1', 'ouvrir ou fermer le guide'], ['Ctrl + K', 'chercher une adresse'], ['Ctrl + J', 'ouvrir l’assistant'], ['Ctrl + S', 'enregistrer le projet'], ['Ctrl + O', 'ouvrir un fichier .polis'], ['Alt + 1 à 5', 'aller à une étape'], ['F6, Maj + F6', 'passer d’une zone de l’écran à la suivante, ou à la précédente'], ['Alt + T', 'aller aux outils de l’étape'], ['Flèches gauche et droite', 'passer d’un outil au suivant'], ['Ctrl + Z, Ctrl + Y', 'annuler, rétablir dans l’atelier'], ['Échap', 'annuler ce qui est en cours']];
  const box = el('dialog', { class: 'modal', 'aria-labelledby': 'keys-title' }, el('h2', { id: 'keys-title' }, 'Raccourcis du clavier'),
    ...keys.map(([k, v]) => el('div', { class: 'kv' }, el('span', { class: 'v' }, k), el('span', {}, v))),
    el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => box.close() }, 'Fermer')));
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}
