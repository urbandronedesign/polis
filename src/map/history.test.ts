import { afterEach, describe, it, expect, vi } from 'vitest';
import { coverageAt, PERIODS, periodTiles, tileAt } from './history';

afterEach(() => vi.unstubAllGlobals());

describe('historical layers', () => {
  it('finds the web-mercator tile', () => {
    expect(tileAt(0, 0, 1)).toEqual({ x: 1, y: 1 });
    // Inverse projection: the tile's own bounds must contain the point.
    const n = 2 ** 17;
    const lat = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
    const { x, y } = tileAt(2.379, 48.859, 17);
    expect((x / n) * 360 - 180).toBeLessThanOrEqual(2.379);
    expect(((x + 1) / n) * 360 - 180).toBeGreaterThan(2.379);
    expect(lat(y)).toBeGreaterThanOrEqual(48.859);
    expect(lat(y + 1)).toBeLessThan(48.859);
  });
  it('builds a MapLibre template for every period', () => {
    expect(new Set(PERIODS.map((p) => p.id)).size).toBe(PERIODS.length);
    for (const p of PERIODS) for (const t of ['{z}', '{x}', '{y}', p.layer]) expect(periodTiles(p)).toContain(t);
  });
  it('separates "no image here" from "service down", and never asks past the deepest zoom', async () => {
    const f = vi.fn(async (_: string) => new Response('', { status: 404 }));
    vi.stubGlobal('fetch', f);
    const p = PERIODS[1];
    expect(await coverageAt(p, 2.379, 48.859, 19)).toBe('none');
    expect(f.mock.calls[0][0]).toContain(`TILEMATRIX=${p.maxzoom}&`);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect(await coverageAt(p, 2.379, 48.859, 15)).toBe('unavailable');
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('offline'))));
    expect(await coverageAt(p, 2.379, 48.859, 15)).toBe('unavailable');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('x')));
    expect(await coverageAt(p, 2.379, 48.859, 15)).toBe('yes');
  });
});
