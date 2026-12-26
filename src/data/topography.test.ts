import { afterEach, describe, it, expect, vi } from 'vitest';
import { computeSlope, topographyAt } from './topography';

describe('computeSlope', () => {
  it('is flat when all elevations are equal', () => {
    const r = computeSlope(100, 100, 100, 100, 10);
    expect(r.slopePct).toBe(0);
  });

  it('computes a pure east-facing slope', () => {
    // west high (110), east low (90) over 20 m span → 100% slope, faces East (90°)
    const r = computeSlope(100, 100, 90, 110, 10);
    expect(r.slopePct).toBeCloseTo(100, 1);
    expect(r.aspectDeg).toBe(90);
  });

  it('computes a south-facing slope', () => {
    // north high, south low → downhill faces South (180°)
    const r = computeSlope(110, 90, 100, 100, 10);
    expect(r.slopePct).toBeCloseTo(100, 1);
    expect(r.aspectDeg).toBe(180);
  });

  it('a 1 m rise over 10 m each side ≈ 10% slope', () => {
    const r = computeSlope(101, 99, 100, 100, 10);
    expect(r.slopePct).toBeCloseTo(10, 1);
  });
});

describe('topographyAt', () => {
  afterEach(() => vi.unstubAllGlobals());
  // Live IGN answer at 6.12, 45.905: centre, N, S, E, W.
  const live = { elevations: [450.31, 450.42, 450.16, 450.48, 450.07].map((z) => ({ z })) };

  it('reads the cross, and does not remember a failure', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    expect(await topographyAt(6.12, 45.905)).toBeNull();
    vi.stubGlobal('fetch', async () => Response.json(live));
    expect(await topographyAt(6.12, 45.905)).toEqual({ elevationM: 450.3, slope: { slopePct: 2.4, aspectDeg: 238 } });
  });

  it('is null outside coverage (-99999)', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ elevations: Array(5).fill({ z: -99999 }) }));
    expect(await topographyAt(-20, 46)).toBeNull();
  });
});
