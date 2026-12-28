import { beforeEach, expect, it, vi } from 'vitest';

type Take = typeof import('./window').takeParcel;
/** Two pages: each loads the module for itself. */
const page = async (): Promise<Take> => { vi.resetModules(); return (await import('./window')).takeParcel; };
beforeEach(() => vi.unstubAllGlobals());

it('with the browser’s locks, one parcel is shown by one window', async () => {
  const held = new Set<string>();
  vi.stubGlobal('navigator', { locks: { request: async (name: string, _: object, work: (l: object | null) => Promise<void> | void) => {
    if (held.has(name)) return work(null);
    held.add(name);
    await work({});
    held.delete(name);
  } } });
  const [a, b] = [await page(), await page()];
  expect([await a('A'), await a('A'), await b('A'), await b('B')]).toEqual([true, true, false, true]);
  expect(await a('B')).toBe(false);
  expect(await b('C')).toBe(true); // gives B back
  expect(await a('B')).toBe(true);
  expect(await b('A')).toBe(true);
});
it('on the lab’s address, without locks, the windows ask each other', async () => {
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('document', {});
  const [a, b] = [await page(), await page()];
  expect(await a('A')).toBe(true);
  expect(await b('A')).toBe(false);
  expect(await a('B')).toBe(true);
  expect(await b('A')).toBe(true);
});
