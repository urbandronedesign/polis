/** Saves the user's own work, which matters more than site data that can be fetched again. */

import { PREFIX } from './cache';

/** False when it could not be saved, even after giving up the cached site data. */
export function keep(key: string, value: string, store: Storage = localStorage): boolean {
  try {
    store.setItem(key, value);
    return true;
  } catch {
    // The browser's storage is full (about 5 MB), usually with cached site data: make room.
  }
  try {
    for (const k of Array.from({ length: store.length }, (_, i) => store.key(i)!)) if (k.startsWith(PREFIX)) store.removeItem(k);
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
