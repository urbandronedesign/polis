/**
 * The frame of « L'Établi » (design/ui-rework-plan.md §1): the bar with its menus, the line of actions, the panels that fold.
 * It knows places, not what is in them: main.ts gives the commands and says which step is open.
 */

import { el } from './dom';
import { setTheme, theme } from './theme';

export interface Command {
  label: string;
  run(): void;
  key?: string;
  /** Said in the menu when the command cannot run now. */
  off?(): boolean;
  on?(): boolean;
}
/** `null` draws a line between two groups. */
export type Menu = [title: string, items: () => (Command | null)[]];

export const icon = (d: string): SVGSVGElement => {
  const box = document.createElement('span');
  box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; // fixed drawings, never outside text
  return box.firstElementChild as SVGSVGElement;
};
/** A button of the bar or of the actions: a drawing and its word. */
export const tool = (label: string, d: string | null, run: (e: MouseEvent) => void, more: Record<string, string> = {}): HTMLButtonElement =>
  // The word can be hidden on a narrow screen: the button keeps its name, and says it under the mouse.
  el('button', { class: 'tb', type: 'button', ...(label ? { 'aria-label': label, title: label } : {}), ...more, onclick: (e) => run(e as MouseEvent) }, d ? icon(d) : null, el('span', { class: 'lab' }, label));

const PANELS = { list: 'Liste', details: 'Détails' } as const;
type Panel = keyof typeof PANELS;
const KEY = 'polis.panels';
/** Under these widths the panel starts folded: the view comes first. */
const NEEDS: Record<Panel, number> = { list: 1180, details: 820 };

export function mountShell(menus: Menu[]) {
  const root = document.documentElement;
  const end = document.getElementById('bar-end')!;
  const where = document.getElementById('where')!;
  const title = document.getElementById('act-title')!;

  // --- panels that fold ---
  let kept: Partial<Record<Panel, boolean>> = {};
  try { kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as typeof kept; } catch { /* as at the first opening */ }
  const isOpen = (p: Panel) => !root.hasAttribute(`data-no-${p}`);
  const buttons = {} as Record<Panel, HTMLButtonElement>;
  function fold(p: Panel, on: boolean, keep = true): void {
    root.toggleAttribute(`data-no-${p}`, !on);
    buttons[p]?.setAttribute('aria-pressed', String(on));
    if (!keep) return;
    kept[p] = on;
    try { localStorage.setItem(KEY, JSON.stringify(kept)); } catch { /* this time only */ }
  }
  for (const p of Object.keys(PANELS) as Panel[]) {
    buttons[p] = tool(PANELS[p], null, () => fold(p, !isOpen(p)), { title: `Montrer ou cacher : ${PANELS[p].toLowerCase()}` });
    fold(p, kept[p] !== false && innerWidth >= NEEDS[p], false);
  }

  // --- light and dark ---
  const sun = 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18';
  const lamp = tool('', sun, () => { setTheme(theme() === 'dark' ? 'light' : 'dark'); });
  const sayTheme = () => { const next = theme() === 'dark' ? 'Clair' : 'Sombre'; lamp.querySelector('.lab')!.textContent = next; lamp.title = `Passer en ${next.toLowerCase()}`; };
  new MutationObserver(sayTheme).observe(root, { attributeFilter: ['data-theme'] }); // also changed in « Réglages »
  sayTheme();
  end.append(buttons.list, buttons.details, lamp);

  // --- menus ---
  const bar = document.getElementById('menus')!;
  const heads = menus.map(([name, items], k) => {
    const box = el('div', { class: 'menu', role: 'menu', popover: 'auto', id: `menu-${k}`, 'aria-label': name });
    const head = el('button', { class: 'tb', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, name);
    const show = () => {
      box.replaceChildren(...items().map((c) => (c
        ? el('button', {
            type: 'button', role: c.on ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': c.on ? String(c.on()) : undefined, disabled: c.off?.() || undefined, tabindex: -1,
            onclick: () => { box.hidePopover(); c.run(); },
          }, el('span', { class: 'menu-on', 'aria-hidden': 'true' }, c.on?.() ? '✓' : ''), el('span', {}, c.label), el('kbd', {}, c.key ?? ''))
        : el('hr', {}))));
      const r = head.getBoundingClientRect();
      Object.assign(box.style, { left: `${r.left}px`, top: `${r.bottom + 2}px` });
      box.showPopover();
      box.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
    };
    let wasOpen = false;
    head.addEventListener('pointerdown', () => { wasOpen = box.matches(':popover-open'); });
    head.addEventListener('click', () => { if (!wasOpen) show(); wasOpen = false; });
    head.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && bar.querySelector('[aria-expanded="true"]') && !box.matches(':popover-open')) show(); });
    box.addEventListener('toggle', (e) => head.setAttribute('aria-expanded', String((e as ToggleEvent).newState === 'open')));
    box.addEventListener('keydown', (e) => {
      const list = [...box.querySelectorAll<HTMLElement>('button:not(:disabled)')];
      const at = list.indexOf(document.activeElement as HTMLElement);
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      const side = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) list[(at + step + list.length) % list.length]?.focus();
      else if (side) heads[(k + side + heads.length) % heads.length].show();
      else if (e.key === 'Escape') { box.hidePopover(); head.focus(); } else return;
      e.preventDefault();
      e.stopPropagation();
    });
    bar.append(head, box);
    return { show };
  });

  // --- keys: Alt + 1 to 5 for the steps ---
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-5]$/.test(e.code)) return;
    const step = [...document.querySelectorAll<HTMLButtonElement>('.rail-step')].filter((b) => b.offsetParent)[Number(e.code.slice(5)) - 1];
    if (!step || step.disabled) return;
    e.preventDefault();
    step.click();
  });

  return {
    fold, isOpen,
    title(text: string): void { title.textContent = text; },
    /** Parcel, area and zone beside the address. */
    where(parts: string[]): void { where.replaceChildren(...parts.map((p, i) => el(i ? 'span' : 'b', {}, p))); },
    /** One line under a step: what is left to do there. `due`: something is missing or waits. */
    say(step: string, text: string, due = false): void {
      const line = document.querySelector<HTMLElement>(`.rail-step[data-step="${step}"] .rail-say`);
      if (!line) return;
      line.textContent = text;
      line.classList.toggle('due', due);
    },
  };
}
export type Shell = ReturnType<typeof mountShell>;
