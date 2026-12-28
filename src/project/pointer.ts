/**
 * Which project is open on a parcel in this browser. The parcel's keys (drawing, brief, models…) hold its working copy.
 * What a person confirmed is kept under `workKey`: opening another project never makes it theirs.
 */

import { keep } from '../data/keep';

export interface Open {
  id: string;
  name: string;
  /** First name of who works on it, asked and never guessed. */
  author: string;
  /** The library's version this work started from; null: not in the library yet. */
  base: number | null;
  /** The mark of that version: after an older list is put back, its number may be another version's. */
  mark?: string;
  /** That version was saved beside the latest, since this person sat down: the next one may take its place. */
  own?: true;
  /** Time written in the save now on its way. Still here later: the window closed before the answer, which may have been yes. */
  sent?: string;
}

const key = (parcelId: string) => `polis.open.${parcelId}`;
type Reading = Pick<Storage, 'getItem'>;
const here = (): Reading | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function openOn(parcelId: string, store = here()): Open | null {
  try {
    const v = JSON.parse(store?.getItem(key(parcelId)) ?? 'null') as Partial<Open> | null;
    return v && typeof v.id === 'string' && /^[\da-f-]{36}$/.test(v.id)
      ? { id: v.id, name: String(v.name ?? ''), author: String(v.author ?? ''), base: Number.isInteger(v.base) ? v.base! : null, ...(typeof v.mark === 'string' ? { mark: v.mark } : {}), ...(v.own === true ? { own: true } : {}), ...(typeof v.sent === 'string' ? { sent: v.sent } : {}) } : null;
  } catch {
    return null;
  }
}
export function setOpen(parcelId: string, open: Open | null): boolean {
  if (open) return keep(key(parcelId), JSON.stringify(open));
  localStorage.removeItem(key(parcelId));
  return true;
}

export const workKeyOf = (parcelId: string, open: Pick<Open, 'id'> | null): string => (open ? `${parcelId}@${open.id}` : parcelId);
/** Without a project: the parcel alone, as before projects had names. */
export const workKey = (parcelId: string, store = here()): string => workKeyOf(parcelId, openOn(parcelId, store));
