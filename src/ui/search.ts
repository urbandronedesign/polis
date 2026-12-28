/** The address search of the top bar: a list while typing, arrow keys and Enter to choose, Ctrl+K from anywhere. */

import { geocode } from '../data/geocode';
import { el } from './dom';

export function mountSearch(form: HTMLFormElement, input: HTMLInputElement, results: HTMLElement, chosen: (hit: { label: string; lon: number; lat: number }) => void): void {
  let searchTimer: number | undefined;
  /** Enter came before the results of what is typed: open the first one when they arrive. */
  let enterWaits = false;
  input.addEventListener('keydown', (e) => {
    const list = [...results.querySelectorAll<HTMLElement>('li:not(.note)')];
    if (e.key === 'Enter' && !list.length) enterWaits = true;
    if (e.key === 'Escape' && !results.hidden) { e.preventDefault(); results.hidden = true; }
    if (results.hidden || !list.length) return;
    const at = list.findIndex((x) => x.ariaSelected === 'true');
    if (e.key === 'Enter') {
      e.preventDefault();
      list[Math.max(at, 0)].click();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length : at) - 1;
      list.forEach((x, k) => { x.ariaSelected = String(k === next); });
    }
  });

  input.addEventListener('input', () => {
    window.clearTimeout(searchTimer);
    const q = input.value;
    // The list of the previous words must not be opened by mistake.
    results.replaceChildren();
    results.hidden = true;
    enterWaits = false;
    searchTimer = window.setTimeout(async () => {
      if (q.trim().length < 3) {
        results.hidden = true;
        return;
      }
      try {
        const hits = await geocode(q);
        if (input.value !== q) return; // a slow answer to older words
        results.replaceChildren();
        for (const h of hits) {
          const li = document.createElement('li');
          li.textContent = h.label;
          li.addEventListener('click', () => {
            input.value = h.label;
            results.hidden = true;
            chosen({ label: h.label, lon: h.lon, lat: h.lat });
          });
          results.append(li);
        }
        results.hidden = hits.length === 0;
        if (!hits.length) sayNoResult('Aucune adresse trouvée', 'status');
        if (enterWaits) (results.firstElementChild as HTMLElement | null)?.click();
        enterWaits = false;
      } catch {
        if (input.value === q) sayNoResult('Pas de connexion : la recherche d’adresse a besoin d’internet', 'alert');
      }
    }, 250);
  });

  /** A line of the list that says why there is nothing to choose. */
  function sayNoResult(text: string, role: 'status' | 'alert'): void {
    const said = el('span', { role });
    results.replaceChildren(el('li', { class: 'note' }, said));
    results.hidden = false;
    requestAnimationFrame(() => { said.textContent = text; }); // written once it is there, so that it is announced
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
}
