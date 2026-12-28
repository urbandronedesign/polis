/**
 * Tiny local cache — the plan calls for aggressive caching of the free APIs.
 * Uses localStorage in the browser (single-user, local) with a TTL; falls back
 * to an in-memory Map when localStorage is unavailable (tests / SSR).
 */

import { oldServed, useGateway } from './gateway';

// Here because whoever loads data imports this file. After src/pass.ts, which main.ts imports first.
if (typeof window !== 'undefined') useGateway();

interface Entry<T> {
  t: number;
  ttl: number;
  v: T;
}

const memory = new Map<string, Entry<unknown>>();

function store(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export const PREFIX = 'polis.cache.';
const DAY = 24 * 60 * 60 * 1000;

export function cacheGet<T>(key: string): T | undefined {
  const s = store();
  let e: Entry<T> | undefined;
  if (s) {
    const raw = s.getItem(PREFIX + key);
    e = raw ? (JSON.parse(raw) as Entry<T>) : undefined;
  }
  // Also where a full localStorage sends what it cannot hold.
  e ??= memory.get(key) as Entry<T> | undefined;
  if (!e) return undefined;
  if (Date.now() - e.t > e.ttl) {
    cacheDel(key);
    return undefined;
  }
  return e.v;
}

export function cacheSet<T>(key: string, value: T, ttl = 30 * DAY): void {
  const e: Entry<T> = { t: Date.now(), ttl, v: value };
  const s = store();
  if (s) {
    try {
      s.setItem(PREFIX + key, JSON.stringify(e));
      memory.delete(key);
      return;
    } catch {
      // An older answer left there would be read first.
      s.removeItem(PREFIX + key);
      /* quota — fall through to memory */
    }
  }
  memory.set(key, e as Entry<unknown>);
}

export function cacheDel(key: string): void {
  const s = store();
  if (s) s.removeItem(PREFIX + key);
  memory.delete(key);
}

/** Fetch-through-cache helper. */
export async function cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = cacheGet<T>(key);
  if (hit !== undefined) return hit;
  const before = oldServed();
  const v = await fn();
  // A service failed and an older answer was used, here or beside: shown, but not kept as if it were of today.
  if (oldServed() === before) cacheSet(key, v, ttl);
  return v;
}
