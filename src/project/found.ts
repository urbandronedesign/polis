/**
 * Work that this browser holds, whatever the parcel. Before the library, a project was kept here only, under its parcel's
 * number: without the address nobody could find it again. Reads only; opening is for src/library/desk.ts.
 */
import { openOn } from './pointer';
import { hasWork, storedDrawing } from './work';

export interface Found {
  parcel: string;
  /** Project of the library, when this work has one. */
  project: string | null;
  name: string;
  author: string;
  /** What there is, in a few words. */
  what: string;
}

/** Keys written by a person's work, each followed by the parcel's number. */
const WORK = /^polis\.(?:volume|brief|voie|open|saisie)\.(\d[\dAB]\d{3}(?: \d{3})? [\dA-Z]{1,2} \d{4})(?:@|$)/;

export function workHere(): Found[] {
  const ids = new Set<string>();
  for (let i = 0; i < localStorage.length; i++) {
    const id = WORK.exec(localStorage.key(i) ?? '')?.[1];
    if (id) ids.add(id);
  }
  return [...ids].filter(hasWork).sort().map((parcel) => {
    const open = openOn(parcel);
    const blocks = storedDrawing(parcel)?.project.blocks.length ?? 0;
    const what = [
      blocks > 0 && `${blocks} volume${blocks > 1 ? 's' : ''} dessiné${blocks > 1 ? 's' : ''}`,
      localStorage.getItem(`polis.brief.${parcel}`) !== null && 'brief',
    ].filter(Boolean).join(', ');
    return { parcel, project: open?.id ?? null, name: open?.name || 'Travail sans nom', author: open?.author ?? '', what: what || 'autre travail' };
  });
}
