import { afterEach, describe, it, expect, vi } from 'vitest';
import { fitSlope, topographyAt, type HeightGrid } from './topography';

const grid = (f: (x: number, y: number) => number, n = 81, half = 100): HeightGrid => {
  const step = (2 * half) / (n - 1);
  return { n, half, z: Float32Array.from({ length: n * n }, (_, i) => f((i % n) * step - half, half - Math.floor(i / n) * step)) };
};

describe('fitSlope', () => {
  it('is flat on level ground, without a direction', () => {
    expect(fitSlope(grid(() => 100))).toMatchObject({ slopePct: 0, steady: false });
  });
  it('gives the slope and the way down', () => {
    expect(fitSlope(grid((x) => 100 - x * 0.1))).toEqual({ slopePct: 10, aspectDeg: 90, steady: true });
    expect(fitSlope(grid((_, y) => 100 + y * 0.05))).toEqual({ slopePct: 5, aspectDeg: 180, steady: true });
  });
  it('is not fooled by a kerb or a hole at the centre, as a 10 m cross is', () => {
    const r = fitSlope(grid((x, y) => 40 - x * 0.03 + (Math.hypot(x - 10, y) < 4 ? -1.2 : 0)));
    expect(r.slopePct).toBeGreaterThan(2.5);
    expect(r.slopePct).toBeLessThan(4);
  });
  it('gives no direction in a hollow', () => expect(fitSlope(grid((x, y) => 100 + (x * x + y * y) / 200 - x * 0.01)).steady).toBe(false));
});

describe('topographyAt', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (v: (i: number) => number) => async () => new Response(Float32Array.from({ length: 161 * 161 }, (_, i) => v(i)).buffer);

  it('reads the grid of the workshop, and does not remember a failure', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    expect(await topographyAt(6.12, 45.905)).toBeNull();
    // 2.5 m a column, falling 5 cm each: 2 % to the east.
    vi.stubGlobal('fetch', answer((i) => 450 - (i % 161) * 0.05));
    expect(await topographyAt(6.12, 45.905)).toEqual({ elevationM: 446, slope: { slopePct: 2, aspectDeg: 90 }, steady: true, source: 'LiDAR HD' });
  });
  it('is null outside coverage (-99999)', async () => {
    vi.stubGlobal('fetch', answer(() => -99999));
    expect(await topographyAt(-20, 46)).toBeNull();
  });
});
