/** The Cesium ion key, held by the local server (encrypted by Windows), never in the browser's storage. */

const ROUTE = '/api/secret/cesium';
const SETTINGS = 'polis.settings';

async function call(method: 'GET' | 'PUT' | 'DELETE', key?: string): Promise<{ key: string | null; encrypted: boolean }> {
  const res = await fetch(ROUTE, { method, ...(key ? { body: JSON.stringify({ key }), headers: { 'Content-Type': 'application/json' } } : {}) });
  const data = (await res.json().catch(() => null)) as { key: string | null; encrypted: boolean; error?: string } | null;
  if (!res.ok || !data) throw new Error(data?.error ?? 'Le serveur local de Polis ne répond pas. Redémarrez Polis.');
  return data;
}

export const readKey = () => call('GET');
export const saveKey = (key: string) => call('PUT', key);
export const clearKey = () => call('DELETE');

/** Earlier versions kept the key readable in the browser: move it, and erase that copy once it is safe. */
export async function moveOldKey(): Promise<void> {
  const raw = localStorage.getItem(SETTINGS);
  if (!raw) return;
  const old = JSON.parse(raw) as { cesiumToken?: string };
  if (old.cesiumToken === undefined) return;
  if (old.cesiumToken.trim() && !(await readKey()).key) await saveKey(old.cesiumToken.trim());
  const now = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as { cesiumToken?: string };
  delete now.cesiumToken;
  localStorage.setItem(SETTINGS, JSON.stringify(now));
}
