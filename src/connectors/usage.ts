/** Images asked of a provider this month, counted on this computer. Several people with one key each count their own. */

import type { Provider } from './providers';

const USED = (id: string) => `polis.connecteur.${id}.images`;
const LIMIT = (id: string) => `polis.connecteur.${id}.limite`;
const month = (now: Date) => now.toLocaleDateString('sv').slice(0, 7);

export function used(id: string, now = new Date()): number {
  const [m, n] = (localStorage.getItem(USED(id)) ?? '').split(':');
  return m === month(now) ? Number(n) || 0 : 0;
}
export const firstLimit = (p: Provider): number => Math.floor(p.images / 2);
export function limitOf(p: Provider): number {
  const raw = localStorage.getItem(LIMIT(p.id));
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 0 ? n : firstLimit(p);
}
export const setLimitOf = (p: Provider, n: number): void => localStorage.setItem(LIMIT(p.id), String(Math.max(0, Math.round(n) || 0)));

/** Counted before it is asked. False: over the limit, or not countable, and then nothing may be asked. */
export function countImage(p: Provider, now = new Date()): boolean {
  const next = used(p.id, now) + 1;
  if (next > limitOf(p)) return false;
  try { localStorage.setItem(USED(p.id), `${month(now)}:${next}`); } catch { /* storage full or closed */ }
  return used(p.id, now) === next;
}
