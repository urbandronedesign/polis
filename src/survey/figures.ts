/**
 * « Prévoir d'abord »: while it is on, the Site step hides what Polis knows (survey.css), so that a prediction is one.
 * Only if the student asks. For this window and this parcel; reloading the page keeps it.
 */

const key = (parcelId: string) => `polis.prevoir.${parcelId}`;
const here = new Set<string>();

export function figuresHidden(parcelId: string): boolean {
  try { return sessionStorage.getItem(key(parcelId)) === '1'; } catch { return here.has(parcelId); }
}
export function hideFigures(parcelId: string, hide: boolean): void {
  if (hide) here.add(parcelId); else here.delete(parcelId);
  try { if (hide) sessionStorage.setItem(key(parcelId), '1'); else sessionStorage.removeItem(key(parcelId)); } catch { /* kept in memory */ }
}
/** Marks the page. Null: no parcel, nothing hidden. */
export function applyFigures(parcelId: string | null): void {
  if (parcelId && figuresHidden(parcelId)) document.documentElement.dataset.chiffres = 'caches';
  else delete document.documentElement.dataset.chiffres;
}
