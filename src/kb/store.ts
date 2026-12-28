/**
 * PLU knowledge-base store. A thin key/value backend (MemoryBackend for tests,
 * idbBackend for the browser) behind the `Kb` facade, which enforces the
 * (document, zone) keying and merges document metadata.
 */

import type { KbDocument, KbExport, KbParcel, KbZone } from './types';
import { forZone, fromFile, type Choices } from './choices';
import { confirmedCount, zoneKey } from './keys';
import type { PluRule } from '../plu/rules';
import { workKey } from '../project/pointer';

export const STORES = ['documents', 'zones', 'parcels'] as const;
export type StoreName = (typeof STORES)[number];

export interface KbBackend {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  put(store: StoreName, key: string, value: unknown): Promise<void>;
  getAll<T>(store: StoreName): Promise<T[]>;
  delete(store: StoreName, key: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
}

// --------------------------------------------------------------------------- //
// In-memory backend (tests / SSR)
// --------------------------------------------------------------------------- //

export class MemoryBackend implements KbBackend {
  private data: Record<StoreName, Map<string, unknown>> = {
    documents: new Map(),
    zones: new Map(),
    parcels: new Map(),
  };
  async get<T>(store: StoreName, key: string): Promise<T | undefined> {
    return this.data[store].get(key) as T | undefined;
  }
  async put(store: StoreName, key: string, value: unknown): Promise<void> {
    this.data[store].set(key, value);
  }
  async getAll<T>(store: StoreName): Promise<T[]> {
    return [...this.data[store].values()] as T[];
  }
  async delete(store: StoreName, key: string): Promise<void> {
    this.data[store].delete(key);
  }
  async clear(store: StoreName): Promise<void> {
    this.data[store].clear();
  }
}

// --------------------------------------------------------------------------- //
// IndexedDB backend (browser)
// --------------------------------------------------------------------------- //

const DB_NAME = 'polis-kb';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(db: IDBDatabase, store: StoreName, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const req = run(t.objectStore(store));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

export function idbBackend(): KbBackend {
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () => (dbp ??= openDb());
  return {
    async get<T>(store: StoreName, key: string) {
      return tx<T>(await db(), store, 'readonly', (s) => s.get(key));
    },
    async put(store: StoreName, key: string, value: unknown) {
      await tx(await db(), store, 'readwrite', (s) => s.put(value, key));
    },
    async getAll<T>(store: StoreName) {
      return tx<T[]>(await db(), store, 'readonly', (s) => s.getAll());
    },
    async delete(store: StoreName, key: string) {
      await tx(await db(), store, 'readwrite', (s) => s.delete(key));
    },
    async clear(store: StoreName) {
      await tx(await db(), store, 'readwrite', (s) => s.clear());
    },
  };
}

// --------------------------------------------------------------------------- //
// Kb facade
// --------------------------------------------------------------------------- //

const now = () => Date.now();

/** Raise it when the pages of a text are counted differently. 1: pages without text at the start and the end count too. */
export const TEXT_VERSION = 2;

export class Kb {
  constructor(private be: KbBackend) {}

  // --- zones (the reusable rule-sets) ---
  getZone(gpuDocId: string, zoneCode: string): Promise<KbZone | undefined> {
    return this.be.get<KbZone>('zones', zoneKey(gpuDocId, zoneCode));
  }

  async saveZone(gpuDocId: string, zoneCode: string, rules: PluRule[], libelong?: string, readerVersion?: number): Promise<KbZone> {
    const rec: KbZone = {
      key: zoneKey(gpuDocId, zoneCode),
      gpuDocId,
      zoneCode,
      libelong,
      rules: forZone(rules),
      confirmedCount: confirmedCount(rules),
      readerVersion,
      updatedAt: now(),
    };
    await this.be.put('zones', rec.key, rec);
    return rec;
  }

  // --- documents (metadata + parsed-text cache) ---
  getDocument(gpuDocId: string): Promise<KbDocument | undefined> {
    return this.be.get<KbDocument>('documents', gpuDocId);
  }

  /** Upsert document metadata, unioning the commune list. */
  async saveDocument(doc: Partial<KbDocument> & { gpuDocId: string }): Promise<KbDocument> {
    const prev = await this.getDocument(doc.gpuDocId);
    const communes = new Set([...(prev?.communes ?? []), ...(doc.communes ?? [])]);
    // Spread `doc` first, then let explicit `?? prev` fallbacks win, so an
    // undefined field in `doc` does NOT wipe a value already stored.
    const merged: KbDocument = {
      ...doc,
      partition: doc.partition ?? prev?.partition,
      type: doc.type ?? prev?.type,
      approvalDate: doc.approvalDate ?? prev?.approvalDate,
      reglementUrl: doc.reglementUrl ?? prev?.reglementUrl,
      cachedText: doc.cachedText ?? prev?.cachedText,
      textVersion: doc.cachedText === undefined ? prev?.textVersion : doc.textVersion,
      communes: [...communes],
      updatedAt: now(),
    };
    await this.be.put('documents', merged.gpuDocId, merged);
    return merged;
  }

  /** Only a text known to be the GPU's own file, in every town. Older versions of Polis could keep any address under this id, or count its pages wrong. */
  async getCachedText(gpuDocId: string): Promise<string | undefined> {
    const doc = await this.getDocument(gpuDocId);
    return doc?.textVersion === TEXT_VERSION ? doc.cachedText : undefined;
  }
  /** Only for a text from the GPU's own file. */
  async saveCachedText(gpuDocId: string, cachedText: string): Promise<void> {
    await this.saveDocument({ gpuDocId, cachedText, textVersion: TEXT_VERSION });
  }

  // --- parcels, by project: what was confirmed in one is not confirmed in another (project/pointer.ts) ---
  getParcel(parcelId: string): Promise<KbParcel | undefined> {
    return this.be.get<KbParcel>('parcels', workKey(parcelId));
  }
  /** Without `choices`, those already kept for the same document and zone stay. */
  async saveParcel(parcelId: string, gpuDocId?: string, zoneCode?: string, choices?: Choices): Promise<void> {
    // Taken now: another project may be opened while waiting.
    const key = workKey(parcelId);
    const kept = choices ?? (await this.choices(parcelId, gpuDocId, zoneCode));
    if (workKey(parcelId) !== key && !choices) return;
    await this.be.put('parcels', key, { parcelId, gpuDocId, zoneCode, choices: kept, updatedAt: now() });
  }

  /** What was kept on this parcel; nothing when the PLU or the zone has changed since. */
  async choices(parcelId: string, gpuDocId?: string, zoneCode?: string): Promise<Choices | undefined> {
    const p = await this.getParcel(parcelId);
    return p && p.gpuDocId === gpuDocId && p.zoneCode === zoneCode ? p.choices : undefined;
  }

  /** A person confirmed something here, whatever the PLU has become since. */
  async hasChoices(parcelId: string): Promise<boolean> {
    return Object.keys((await this.getParcel(parcelId))?.choices ?? {}).length > 0;
  }
  /** Work done before projects had names becomes a project: what was confirmed in it goes with it. Then `forget` the first. */
  async carryChoices(from: string, to: string): Promise<void> {
    const p = await this.be.get<KbParcel>('parcels', from);
    if (p && !(await this.be.get('parcels', to))) await this.be.put('parcels', to, p);
  }
  /** What was confirmed under this key (project/pointer.ts), for good. */
  forget = (key: string): Promise<void> => this.be.delete('parcels', key);

  // --- export / import ---
  /** Without what people confirmed: that belongs to one person's project, and a file cannot carry it. */
  async exportAll(): Promise<KbExport> {
    return {
      version: 1,
      exportedAt: now(),
      documents: await this.be.getAll<KbDocument>('documents'),
      zones: (await this.be.getAll<KbZone>('zones')).map((z) => ({ ...z, confirmedCount: 0 })),
      parcels: (await this.be.getAll<KbParcel>('parcels')).map(({ choices: _, ...p }) => p),
    };
  }

  /**
   * A file cannot vouch for a text, a reading or a confirmation: it brings none. Its figures wait for the official text, then
   * for a person. What this browser already holds is left as it is.
   */
  async importAll(data: KbExport): Promise<void> {
    for (const { cachedText: _, textVersion: __, ...d } of data.documents ?? []) if (!(await this.getDocument(d.gpuDocId))) await this.saveDocument(d);
    for (const z of data.zones ?? []) if (!(await this.getZone(z.gpuDocId, z.zoneCode))) await this.saveZone(z.gpuDocId, z.zoneCode, fromFile(z.rules), z.libelong);
    for (const p of data.parcels ?? []) if (!(await this.getParcel(p.parcelId))) await this.saveParcel(p.parcelId, p.gpuDocId, p.zoneCode);
  }

  async stats(): Promise<{ documents: number; zones: number; confirmedZones: number }> {
    const zones = await this.be.getAll<KbZone>('zones');
    return {
      documents: (await this.be.getAll('documents')).length,
      zones: zones.length,
      confirmedZones: zones.filter((z) => z.confirmedCount > 0).length,
    };
  }
}

/** The app-wide KB (IndexedDB in the browser). */
export const kb = new Kb(typeof indexedDB !== 'undefined' ? idbBackend() : new MemoryBackend());
