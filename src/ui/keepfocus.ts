/** Draws a box again and gives the focus back to the same control. A control that is gone never passes its focus to its neighbour. */

const name = (n: HTMLElement): string => n.id || n.getAttribute('aria-label') || (n.closest('label') ?? n).textContent || '';

export function keepFocus(box: HTMLElement, redraw: () => void): void {
  const was = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  if (!was || was === box) return redraw();
  const wanted = name(was);
  const alike = (): HTMLElement[] => [...box.querySelectorAll<HTMLElement>('button, summary, select, input, textarea')].filter((n) => n.tagName === was.tagName && name(n) === wanted);
  const before = alike();
  const at = before.indexOf(was);
  const caret = was instanceof HTMLTextAreaElement ? [was.selectionStart, was.selectionEnd] as const : null;
  redraw();
  if (box.contains(document.activeElement)) return;
  const after = alike();
  const again = after.length === before.length ? after[at] : undefined;
  if (again) again.focus({ preventScroll: true });
  // One « Supprimer » less: a second Entrée must not erase the next one.
  else { box.tabIndex = -1; box.focus({ preventScroll: true }); }
  if (caret && again instanceof HTMLTextAreaElement) again.setSelectionRange(caret[0], caret[1]);
}
