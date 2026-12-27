import { describe, expect, it } from 'vitest';
import { keepPlace, readPlace } from './place';

const store = (v: string | null = null) => ({ getItem: () => v, setItem: (_: string, x: string) => { v = x; } });

describe('where the tab stands', () => {
  it('comes back after a reload', () => {
    const s = store();
    expect(readPlace(s)).toBeNull();
    const p = { lon: 2.38, lat: 48.86, step: 'volume' as const, address: '93 rue Sedaine' };
    keepPlace(p, s);
    expect(readPlace(s)).toEqual(p);
  });
  it('starts from nothing when what was kept makes no sense', () => {
    for (const v of ['{', '{"lon":"x","lat":1}', '{"lat":1}', '[]', '{"lon":2,"lat":900}']) expect(readPlace(store(v))).toBeNull();
    expect(readPlace(store('{"lon":2,"lat":48,"step":"other"}'))).toMatchObject({ step: 'site', address: '' });
  });
  it('does without storage', () => {
    const full = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
    expect(readPlace(full)).toBeNull();
    expect(() => keepPlace({ lon: 1, lat: 1, step: 'site', address: '' }, full)).not.toThrow();
  });
});
