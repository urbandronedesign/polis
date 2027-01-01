import { afterEach, expect, it, vi } from 'vitest';
import { setTrial, trialOn } from './trials';

afterEach(() => vi.unstubAllGlobals());
it('trials are on until someone switches them off, and that choice is kept', () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  vi.stubGlobal('document', { dispatchEvent: () => true });
  expect([trialOn('form'), trialOn('terrain')]).toEqual([true, true]);
  setTrial('form', false);
  expect([trialOn('form'), trialOn('terrain')]).toEqual([false, true]);
  setTrial('form', true);
  expect(trialOn('form')).toBe(true);
  expect([trialOn('plan'), trialOn('recul')]).toEqual([false, false]);
  setTrial('plan', true);
  expect(trialOn('plan')).toBe(true);
});
