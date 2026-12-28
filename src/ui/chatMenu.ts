/** The menu that opens above the assistant's buttons, and the list of models it can hold. */

import type { ChatProvider } from '../config';
import { LlmError } from '../chat/llm';
import { available, choose, describe, NAMES, providerOf, toolsOf, type Choice } from '../chat/providers';
import { el } from './dom';

export function createMenu() {
  const menu = el('div', { class: 'chat-menu', popover: 'auto', role: 'dialog' });
  /** A menu above one of the bar's buttons. */
  function openMenu(from: HTMLElement, label: string, ...content: (Node | null)[]): void {
    menu.replaceChildren(...content.filter((x): x is Node => !!x));
    menu.setAttribute('aria-label', label);
    if (!menu.matches(':popover-open')) menu.showPopover();
    const r = from.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8))}px`;
    const above = r.top > 260;
    menu.style.bottom = above ? `${innerHeight - r.top + 6}px` : 'auto';
    menu.style.top = above ? 'auto' : `${r.bottom + 6}px`;
    menu.style.maxHeight = `${(above ? r.top : innerHeight - r.bottom) - 16}px`;
    (menu.querySelector<HTMLElement>('[aria-current]') ?? menu.querySelector('button'))?.focus();
  }
  const isOpen = () => menu.matches(':popover-open');
  const close = () => { if (isOpen()) menu.hidePopover(); };
  /** Arrow keys from one line to the next; the caller has checked that the key was typed in the menu. */
  function arrows(e: KeyboardEvent): void {
    const all = [...menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    const at = all.indexOf(e.target as HTMLButtonElement);
    const typing = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
    const to = typing && (e.key === 'Home' || e.key === 'End') ? null : e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    all[(to + all.length) % all.length]?.focus();
  }
  return { node: menu, open: openMenu, close, isOpen, arrows };
}

/** One section per service the person has set up, each filled when it answers. */
export function modelSections(now: Choice | null, picked: () => void): HTMLElement[] {
  const group = (p: ChatProvider) => {
    const list = el('div', {}, el('p', { class: 'srcline' }, 'Recherche des modèles…'));
    const about = describe(p, '', '', false);
    void providerOf(p).models(AbortSignal.timeout(15_000)).then((models) => {
      list.replaceChildren(...(models.length ? models : []).map((m) => {
        const d = describe(p, m.id, m.name, m.remote);
        const can = toolsOf(p, m);
        const on = now?.provider === p && now.model === m.id;
        return el('button', { class: 'chat-pick', type: 'button', 'aria-current': on && 'true', onclick: () => { choose(p, m); picked(); } },
          el('span', { class: 'chat-pick-name' }, `${on ? '✓ ' : ''}${m.name}`),
          el('span', { class: 'chat-pick-note' }, [d.where !== about.where && d.goes, can === false ? 'sans outils : ne voit pas le projet' : can ? 'lit le projet' : 'outils non vérifiés'].filter(Boolean).join(' · ')));
      }));
      if (!models.length) list.append(el('p', { class: 'srcline' }, p === 'ollama' ? 'Ollama marche, sans aucun modèle installé.' : 'Aucun modèle sur ce serveur.'));
    }).catch((e: Error) => {
      list.replaceChildren(el('p', { class: 'srcline' }, p === 'ollama' ? 'Ollama ne répond pas : il n’est pas installé, ou pas démarré.' : e instanceof LlmError ? e.message : 'Pas de réponse en 15 secondes.'));
    });
    return el('section', {}, el('h3', {}, NAMES[p], el('span', {}, ` · ${about.goes}${about.cloud ? ', payant à l’usage' : ''}`)), list);
  };
  return available().map(group);
}
