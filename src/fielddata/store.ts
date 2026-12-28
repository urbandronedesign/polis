/** The survey of a parcel in this browser: its text beside the drawing's, its pictures in the browser's database. */

import { keep } from '../data/keep';
import * as models from '../import/store';
import { PARTS } from '../project/parts';
import type { Asset } from '../library/asset';
import { sha256Of } from '../library/container';
import { blank, filesOf, MAX, readField, type FieldData } from './model';
import { fieldPart } from './part';

/** Until the project file knows this part, its files would be swept away as lost: they wait in a database of their own. */
const known = () => (PARTS as { name: string }[]).some((p) => p.name === fieldPart.name);

const DB = 'polis-observations';
function run<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DB, 1);
    opening.onupgradeneeded = () => opening.result.createObjectStore('files');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const t = db.transaction('files', mode);
      const r = ask(t.objectStore('files'));
      t.oncomplete = () => { db.close(); resolve(r.result as T); };
      t.onabort = t.onerror = () => { db.close(); reject(t.error); };
    };
  });
}

/** Null when what is kept cannot be read: it is then never written over. */
export function loadField(parcelId: string): FieldData | null {
  const text = localStorage.getItem(fieldPart.slot(parcelId));
  if (text === null) return blank();
  try { return readField(JSON.parse(text)); } catch { return null; }
}
export type Kept = 'ok' | 'full' | 'big';
export function saveField(parcelId: string, d: FieldData): Kept {
  const slot = fieldPart.slot(parcelId);
  if (!d.items.length && !d.layers.length) { localStorage.removeItem(slot); return 'ok'; }
  const text = JSON.stringify(d);
  if (text.length > MAX.all) return 'big';
  return keep(slot, text) ? 'ok' : 'full';
}

export async function putPicture(parcelId: string, bytes: Uint8Array, name: string, kind: Asset['kind']): Promise<Asset> {
  const sha256 = await sha256Of(new Blob([bytes as BlobPart]));
  if (known()) await models.putFile(parcelId, sha256, bytes); else await run('readwrite', (s) => s.put(bytes, `${parcelId}/${sha256}`));
  // The name of a file often holds a person or a date: the kind of thing is enough.
  return { name, kind, source: 'Relevé de terrain par des étudiants', licence: '', author: '', date: '', frame: null, sha256, size: bytes.length };
}
export async function getPicture(parcelId: string, a: Asset): Promise<Uint8Array | null> {
  const here = await models.getFile(parcelId, a.sha256).catch(() => undefined);
  if (here) return here;
  const mine = await run<Uint8Array | undefined>('readonly', (s) => s.get(`${parcelId}/${a.sha256}`)).catch(() => undefined);
  if (mine && known()) {
    await models.putFile(parcelId, a.sha256, mine);
    await run('readwrite', (s) => s.delete(`${parcelId}/${a.sha256}`));
  }
  return mine ?? null;
}
/** Files no longer named, once an item is erased or its picture blurred: the old pixels must be gone, not only hidden. */
export async function dropPictures(parcelId: string, gone: Asset[], now: FieldData): Promise<void> {
  const still = new Set(filesOf(now).map((a) => a.sha256));
  for (const a of gone) {
    if (still.has(a.sha256)) continue;
    await models.dropFile(parcelId, a.sha256).catch(() => {});
    await run('readwrite', (s) => s.delete(`${parcelId}/${a.sha256}`)).catch(() => {});
  }
}
