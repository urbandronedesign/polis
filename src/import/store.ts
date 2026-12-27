/** The files, in the browser's database; where they stand, in localStorage, like the drawing itself. */

import { keep } from '../data/keep';
import { readPlacement, type Placement } from './placement';
import type { Kind } from './read';

const DB = 'polis-models';
const STORE = 'files';

export interface Saved { id: string; name: string; kind: Kind; placement: Placement }

const key = (parcelId: string) => `polis.models.${parcelId}`;
const fileKey = (parcelId: string, id: string) => `${parcelId}/${id}`;

export function savedList(parcelId: string, store: Storage = localStorage): Saved[] {
  try {
    const list = JSON.parse(store.getItem(key(parcelId)) ?? '[]') as unknown;
    return !Array.isArray(list) ? [] : list.flatMap((v: Partial<Saved> | null) => {
      const placement = readPlacement(v?.placement);
      return v && placement && typeof v.id === 'string' && typeof v.name === 'string' && (v.kind === '3dm' || v.kind === 'gltf' || v.kind === 'obj')
        ? [{ id: v.id, name: v.name.slice(0, 200), kind: v.kind, placement }] : [];
    });
  } catch {
    return [];
  }
}
export function saveList(parcelId: string, list: Saved[]): boolean {
  if (list.length) return keep(key(parcelId), JSON.stringify(list));
  localStorage.removeItem(key(parcelId));
  return true;
}

function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const t = db.transaction(STORE, mode);
      const r = ask(t.objectStore(STORE));
      // On completion: a full disk shows there, after the request itself has succeeded.
      t.oncomplete = () => { db.close(); resolve(r.result as T); };
      t.onabort = t.onerror = () => { db.close(); reject(t.error); };
    };
  });
}
export const putFile = (parcelId: string, id: string, bytes: Uint8Array): Promise<unknown> => run('readwrite', (s) => s.put(bytes, fileKey(parcelId, id)));
export const getFile = (parcelId: string, id: string): Promise<Uint8Array | undefined> => run('readonly', (s) => s.get(fileKey(parcelId, id)));
/** Files of this parcel that its list does not know: left when Polis was closed at the wrong moment. */
export async function dropOrphans(parcelId: string, known: () => string[]): Promise<number> {
  const keys = (await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys(IDBKeyRange.bound(`${parcelId}/`, `${parcelId}/\uffff`)))).map(String);
  // Read after the files: one imported meanwhile is in the list before it is stored.
  const list = known();
  const lost = keys.map((k) => k.slice(parcelId.length + 1)).filter((id) => !list.includes(id));
  for (const id of lost) await dropFile(parcelId, id);
  return lost.length;
}
export const dropFile = (parcelId: string, id: string): Promise<unknown> => run('readwrite', (s) => s.delete(fileKey(parcelId, id)));
