/**
 * A number pad for the workshop's fields when they are touched: no keyboard on the table. One for the whole screen,
 * beside the field; the field itself is still what is read, so a keyboard types in it as before.
 */

import { el } from '../ui/dom';
import { usesFingers } from '../ui/touch';

const NUMERIC = 'input[type=number], input[data-pad]';

/** `data-pad` on a text field gives its keys beyond the digits, e.g. « × ; R+ ». */
export function createPad(root: HTMLElement): () => void {
  let field: HTMLInputElement | null = null;
  /** What was there: the first key replaces it, as typing over a selected text does. */
  let fresh = true;
  let text = '';
  const said = el('output', { class: 'pad-said mono' });
  const name = el('span', { class: 'muted' });
  const keys = el('div', { class: 'gz-pad' });
  const pad = el('div', { class: 'pad', role: 'group', 'aria-label': 'Pavé numérique', hidden: true }, el('div', { class: 'pad-top' }, name, said), keys,
    el('div', { class: 'gz-end' }, key('Effacer', () => { write(fresh ? '' : text.slice(0, -1)); }), key('Fermer', shut), key('OK', done, 'primary')));
  document.body.append(pad); // over the chat bar, which is over the workshop

  function key(label: string, f: () => void, more = ''): HTMLButtonElement {
    const b = el('button', { class: `btn ${more}`, type: 'button', onclick: f }, label) as HTMLButtonElement;
    return b;
  }
  function write(next: string): void {
    [text, fresh] = [next, false];
    said.textContent = text || ' ';
  }
  const add = (t: string) => () => write((fresh ? '' : text) + t);
  function sign(): void {
    const [, before, was, rest] = /^(.*;\s*)?([-+−]?)(.*)$/.exec(fresh ? '' : text)!;
    write(`${before ?? ''}${was ? '' : '-'}${rest}`);
  }
  function open(f: HTMLInputElement): void {
    if (field === f) return;
    shut();
    field = f;
    f.setAttribute('inputmode', 'none'); // not two keyboards at once
    const label = f.labels?.[0]?.textContent?.replace(f.value, '').trim() || f.getAttribute('aria-label') || '';
    name.textContent = label;
    write(f.value.replace('.', ','));
    fresh = true;
    const minus = f.type !== 'number' || !f.min || Number(f.min) < 0;
    keys.replaceChildren(...['7', '8', '9', '4', '5', '6', '1', '2', '3', ',', '0'].map((k) => key(k, add(k))), ...(minus ? [key('−', sign)] : []),
      ...(f.dataset.pad ?? '').split(' ').filter(Boolean).map((k) => key(k, add(k))));
    pad.hidden = false;
    lay();
  }
  /** Beside the field, never over it. */
  function lay(): void {
    if (!field) return;
    const [a, w, h] = [field.getBoundingClientRect(), pad.offsetWidth, pad.offsetHeight];
    const left = a.left - w - 12 > 8 ? a.left - w - 12 : Math.min(innerWidth - w - 8, a.right + 12);
    const beside = left + w <= a.left || left >= a.right;
    const top = beside ? a.top - 40 : a.bottom + h + 8 < innerHeight ? a.bottom + 8 : a.top - h - 8;
    pad.style.left = `${Math.max(8, left)}px`;
    pad.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top))}px`;
  }
  function shut(): void {
    if (!field) return;
    field.removeAttribute('inputmode');
    field = null;
    pad.hidden = true;
  }
  function done(): void {
    const f = field;
    if (!f) return;
    if (!fresh) {
      f.value = f.type === 'number' ? text.replace(',', '.') : text;
      f.dispatchEvent(new Event('input', { bubbles: true }));
      f.dispatchEvent(new Event('change', { bubbles: true }));
    }
    shut();
    // The same as Entrée, for the fields that wait for it.
    if (f.isConnected) f.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    f.blur();
  }
  const focused = (e: Event) => {
    const t = e.target as HTMLElement;
    if (pad.contains(t)) return;
    if (usesFingers() && root.contains(t) && t.matches(NUMERIC) && !t.closest('.gz')) open(t as HTMLInputElement);
    else shut();
  };
  // Touched again after « Fermer »: the focus has not moved.
  const pressed = (e: Event) => { const t = e.target as HTMLElement; if (t.matches?.(NUMERIC)) focused(e); else if (!pad.contains(t)) shut(); };
  /** Typed on a real keyboard meanwhile: the pad follows. */
  const typed = (e: Event) => { if (e.isTrusted && e.target === field && field) write(field.value); };
  // A press on a key leaves the focus, and the text selected, in the field.
  pad.addEventListener('pointerdown', (e) => e.preventDefault());
  pad.addEventListener('mousedown', (e) => e.preventDefault());
  document.addEventListener('focusin', focused);
  document.addEventListener('click', pressed);
  document.addEventListener('input', typed);
  return () => {
    document.removeEventListener('focusin', focused);
    document.removeEventListener('click', pressed);
    document.removeEventListener('input', typed);
    pad.remove();
  };
}
