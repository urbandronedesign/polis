import { describe, expect, it, vi, afterEach } from 'vitest';
import type { Frame, Pt } from '../frame';
import { groundAt, groundNear, highestOf, spacingOf, withFine, type Ground } from '../site3d';
import { finishedAt, grade, groundWith, plotOf } from './grade';

const RULES = { margin: 2, fill: 1.5, cut: 1 };
import { reach, waysOf } from './ways';

const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'LiDAR HD', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const sides = (rings: Pt[][]) => Float64Array.from(rings.flatMap((r) => r.flatMap((a, i) => [...a, ...r[(i + 1) % r.length]])));
/** Two arms 10 m wide, 10 m apart, joined at the south. */
const U: Pt[] = [[-15, -20], [15, -20], [15, 20], [5, 20], [5, -10], [-5, -10], [-5, 20], [-15, 20]];

describe('distances on the parcel', () => {
  it('a side bent by a few centimetres holds the earth like a straight one', () => {
    const L = (dent: number): Pt[] => [[-20, -30], [20, -30], [20, 0], [5, 0], [5, 30], [-20, 30], [-20 + dent, 0]];
    const read = (dent: number) => {
      const g = grade(plotOf(ground(() => 100), [L(dent)])!, [box(-21, 3, 10, 10)], 104, RULES)!;
      return [g.walls.length, ...[1, -0.5, -1.5, -2.5, -3.5].map((y) => finishedAt(g, [-19.9, y]))];
    };
    const straight = read(0);
    for (const dent of [0.0004, 0.002, 0.015, 0.019, 0.03, 0.05]) read(dent).forEach((v, i) => expect(Math.abs(v - straight[i])).toBeLessThan(i ? 0.1 : 1.1));
  });
  it('needs none on a parcel without an inward corner', () => {
    expect(waysOf([box(0, 0, 10, 10)])).toBeNull();
    expect(waysOf([[[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]])).toBeNull();
    expect(waysOf([box(0, 0, 10, 10), box(20, 0, 10, 10)])).not.toBeNull();
  });
  it('goes round the neighbour of a U, straight where it can', () => {
    const far = reach(waysOf([U])!, sides([box(-14, 5, 8, 8)]));
    expect(far(-10, 0, -10, 0)).toBeCloseTo(5, 3);
    // From the building's corner (-6, 5) to (-5, -10), to (5, -10), to the point.
    expect(far(10, 9, 10, 9)).toBeCloseTo(Math.hypot(1, 15) + 10 + Math.hypot(5, 19), 1);
  });
  it('goes round an enclave', () => {
    const w = waysOf([box(-20, -20, 40, 40), box(-5, -5, 10, 10).reverse()])!;
    expect(w.corners).toHaveLength(4);
    const far = reach(w, sides([box(-12, -1, 2, 2)]));
    expect(far(10, 0, 10, 0)).toBeCloseTo(Math.hypot(5, 4) + 10 + Math.hypot(5, 5), 1);
  });
});

describe('earth on a parcel that is not convex', () => {
  const flat = ground(() => 100);
  it('does not reach the other arm of a U over the neighbour', () => {
    const plot = plotOf(flat, [U])!;
    const g = grade(plot, [box(-14, 0, 8, 12)], 108, RULES)!;
    for (let y = -4; y < 20; y += 1.3) for (let x = 5.2; x < 15; x += 0.9) expect(finishedAt(g, [x, y])).toBe(100);
    // The same earth on a parcel without the notch goes there.
    expect(finishedAt(grade(plotOf(flat, [box(-15, -20, 30, 40)])!, [box(-14, 0, 8, 12)], 108, RULES)!, [6, 6])).toBeGreaterThan(101);
  });
  it('has no step along the way round a corner', () => {
    const plot = plotOf(flat, [U])!;
    const g = grade(plot, [box(-14, -9, 8, 12)], 106, RULES)!;
    const w = plot.nx + 1;
    for (let r = 0; r < plot.ny; r++) for (let c = 0; c < plot.nx; c++) {
      if (plot.share[r * plot.nx + c] < 1) continue;
      const i = r * w + c;
      for (const j of [i + 1, i + w]) expect(Math.abs(g.f[i] - g.f[j])).toBeLessThan(0.5 / RULES.fill + 0.02);
    }
  });
  it('is the same as before on a convex parcel, however it is described', () => {
    // A corner turned inwards by a hair must not change the figures.
    const a = grade(plotOf(flat, [box(-20, -20, 40, 40)])!, [box(-5, -5, 10, 10)], 103, RULES)!;
    const b = grade(plotOf(flat, [[[-20, -20], [0, -19.9], [20, -20], [20, 20], [-20, 20]]])!, [box(-5, -5, 10, 10)], 103, RULES)!;
    expect(b.plot.ways).not.toBeNull();
    expect(Math.abs(b.brought / a.brought - 1)).toBeLessThan(0.002);
  });
  it('is quick enough on a large U', () => {
    const big = plotOf(flat, [U.map(([x, y]): Pt => [x * 3.8, y * 2.8])])!;
    // The quickest of five: what else the machine does at that moment is not counted.
    let each = Infinity;
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      grade(big, [box(-50, -20 + i, 20, 30)], 104, RULES);
      each = Math.min(each, performance.now() - t);
    }
    console.log(`grade on a U, ${big.nx} × ${big.ny}: ${each.toFixed(1)} ms`);
    expect(each).toBeLessThan(80);
  });
});

describe('fine ground', () => {
  afterEach(() => vi.unstubAllGlobals());
  /** One degree is 100 km both ways: enough for a test. */
  const frame = { toLonLat: ([x, y]: Pt): Pt => [x / 1e5, y / 1e5] } as unknown as Frame;
  const wavy = (x: number, y: number) => 100 + 0.1 * x + Math.sin(x) * Math.cos(y);
  const answer = (z: (x: number, y: number) => number) => vi.fn(async (url: string) => {
    const q = new URL(url).searchParams;
    const [w, h] = [Number(q.get('WIDTH')), Number(q.get('HEIGHT'))];
    const [s, west, n, e] = q.get('BBOX')!.split(',').map((v) => Number(v) * 1e5);
    const out = Float32Array.from({ length: w * h }, (_, i) => z(west + (((i % w) + 0.5) * (e - west)) / w, n - ((Math.floor(i / w) + 0.5) * (n - s)) / h));
    return new Response(out.buffer);
  });
  const land = [box(-12.3, -9.1, 25, 19)];
  it('puts IGN’s half-metre heights in their place, without a step at the seam', async () => {
    vi.stubGlobal('fetch', answer(wavy));
    const g = await withFine(frame, ground(wavy), land);
    expect(spacingOf(g)).toBe(0.5);
    for (const p of [[0, 0], [3.5, -2], [-12, 9.5]] as Pt[]) expect(groundAt(g, p)).toBeCloseTo(wavy(...p), 3);
    const { x0, y1, nx, ny, step } = g.patches![0];
    for (let t = 0; t <= 1; t += 0.013) for (const [x, y] of [[x0, y1 - t * ny * step], [x0 + nx * step, y1 - t * ny * step], [x0 + t * nx * step, y1], [x0 + t * nx * step, y1 - ny * step]]) {
      const mid = groundAt({ ...g, patches: [] }, [x, y]);
      expect(Math.abs(groundAt(g, [x, y]) - mid)).toBeLessThan(1e-3);
    }
    expect(groundAt(g, [100, 100])).toBe(groundAt(ground(wavy), [100, 100]));
    expect(Math.abs(groundNear(g, 3.6, -2.1) - wavy(3.5, -2))).toBeLessThan(1e-3);
  });
  it('keeps the ground it has when IGN does not answer, or answers nonsense', async () => {
    const g = ground(wavy);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('réseau'); }));
    expect(await withFine(frame, g, land)).toBe(g);
    vi.stubGlobal('fetch', answer(() => -99999));
    expect(await withFine(frame, g, land)).toBe(g);
    expect(spacingOf(g)).toBe(2.5);
  });
  it('carries the finished ground on the parcel, over the fine one', async () => {
    vi.stubGlobal('fetch', answer(wavy));
    const natural = await withFine(frame, ground(wavy), land);
    const fin = grade(plotOf(natural, land)!, [box(-3, -3, 6, 6)], 112, RULES)!;
    const g = groundWith(fin);
    expect(groundWith(fin)).toBe(g);
    expect(groundAt(g, [0, 0])).toBeCloseTo(112, 3);
    expect(groundNear(g, 0, 0)).toBeCloseTo(112, 3);
    expect(highestOf(g)).toBeGreaterThan(111.9);
    expect(groundAt(g, [13, 0])).toBe(groundAt(natural, [13, 0]));
    expect(groundAt(g, [60, 60])).toBe(groundAt(natural, [60, 60]));
    expect(natural.patches).toHaveLength(1);
  });
});
