import { afterEach, expect, it, vi } from 'vitest';
import { cacheGet, cacheSet } from './cache';

afterEach(() => vi.unstubAllGlobals());

it('finds again what did not fit in a full browser storage, and never an older answer', () => {
  const kept = new Map<string, string>();
  let full = false;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    removeItem: (k: string) => kept.delete(k),
    setItem: (k: string, v: string) => { if (full) throw new Error('QuotaExceededError'); kept.set(k, v); },
  });
  cacheSet('a', 'old');
  full = true;
  cacheSet('a', 'new');
  expect(cacheGet('a')).toBe('new');
  full = false;
  cacheSet('a', 'newest');
  expect(cacheGet('a')).toBe('newest');
});
