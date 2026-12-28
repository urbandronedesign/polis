/** The connectors, as the local server keeps them (server/connectors.ts). Keys stay in this page's memory, never in its storage. */

import type { ConnectorsState } from './model';

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/connectors${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}) });
  } catch {
    throw new Error('Le serveur local de Polis ne répond pas. Redémarrez Polis.');
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!data) throw new Error(res.status === 404 ? 'Les connecteurs n’existent pas sur un Polis partagé : installez Polis sur votre ordinateur.' : 'Le serveur local de Polis ne répond pas. Redémarrez Polis.');
  if (!res.ok) throw new Error(data.error ?? 'Demande refusée.');
  return data;
}

const keys = new Map<string, string>();
let turn = 0;
const forget = (id: string) => { turn++; keys.delete(id); };
export const connectors = {
  list: () => call<ConnectorsState>(''),
  // Forgotten once it is done too: a reading on its way may have brought the old one back.
  save: (id: string, given: object) => call<ConnectorsState>(`/${id}`, 'PUT', given).finally(() => forget(id)),
  remove: (id: string) => call<ConnectorsState>(`/${id}`, 'DELETE').finally(() => forget(id)),
  layers: async (id: string) => (await call<{ xml: string }>(`/${id}/layers`)).xml,
  async key(id: string): Promise<string> {
    const had = keys.get(id);
    if (had) return had;
    const now = turn;
    const { key } = await call<{ key: string }>(`/${id}/key`);
    if (now === turn) keys.set(id, key);
    return key;
  },
};
export const newId = (): string => `own-${Math.floor(Math.random() * 36 ** 8).toString(36).padStart(8, '0')}`;
