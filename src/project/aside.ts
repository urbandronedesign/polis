/**
 * Work set aside, whole and exactly as this browser held it: when a project file replaces it and no library can keep
 * it, or when a part of it cannot be read. Its models stay where they are (src/import/store.ts), and are not swept away.
 */

import type { Raw } from './work';

export interface Aside { key: string; parcelId: string; at: string; name: string; raw: Raw }

const DB = 'polis-aside';
const STORE = 'work';

function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore(STORE, { keyPath: 'key' });
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const t = db.transaction(STORE, mode);
      const r = ask(t.objectStore(STORE));
      t.oncomplete = () => { db.close(); resolve(r.result as T); };
      t.onabort = t.onerror = () => { db.close(); reject(t.error); };
    };
  });
}

/** Latest first. */
export async function asides(parcelId: string): Promise<Aside[]> {
  if (typeof indexedDB === 'undefined') return [];
  return (await run<Aside[]>('readonly', (s) => s.getAll())).filter((a) => a.parcelId === parcelId).sort((a, b) => b.at.localeCompare(a.at));
}
/** Rejects when it could not be kept: nothing may then be replaced. The very same work is kept once. */
export async function setAside(parcelId: string, name: string, raw: Raw): Promise<void> {
  if ((await asides(parcelId)).some((a) => JSON.stringify(a.raw) === JSON.stringify(raw))) return;
  const at = new Date().toISOString();
  await run('readwrite', (s) => s.put({ key: `${parcelId}/${at}`, parcelId, at, name, raw } satisfies Aside));
}
export const dropAside = (key: string): Promise<unknown> => run('readwrite', (s) => s.delete(key));

/** The models that work set aside still needs. */
export async function asideModels(parcelId: string): Promise<string[]> {
  return (await asides(parcelId)).flatMap((a) => {
    try {
      return (JSON.parse(a.raw[`polis.models.${parcelId}`] ?? '[]') as { id: string }[]).map((m) => m.id);
    } catch {
      throw new Error('liste de modèles illisible'); // nothing is swept away then
    }
  });
}
