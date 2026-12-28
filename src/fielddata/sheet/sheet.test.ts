import { describe, expect, it } from 'vitest';
import { decode, encode, repair, type SheetSpec } from './code';
import { findSheet, type Grey } from './find';
import { groundOf, liftInk, straighten, windowCorners } from './ink';
import { markRects, PAGE, railRects, RESERVED, sheetMarks, SIGNS, stripRects } from './marks';
import { apply, homography, inverse, type P2 } from './plane';
import { metres } from '../geo';

const SPEC: SheetSpec = { format: 'A4P', parcelId: '44109000HP0045', sheet: 12, topic: 3, scale: 500, centre: [-1.5584321, 47.2201234], map: { x: 16, y: 46, w: 180, h: 202 } };

describe('code of the sheet', () => {
  it('comes back whole for each format, Paris and Nantes, east and west', () => {
    for (const format of ['A4P', 'A4L', 'A3P', 'A3L'] as const) for (const parcelId of ['75111000AB0123', '441090000A0001', '2A004000ZZ9999']) {
      const s: SheetSpec = { ...SPEC, format, parcelId, topic: undefined, map: { x: 16, y: 40, w: 100, h: 100 } };
      expect(decode(encode(s))).toEqual({ ...s, topic: undefined, centre: [expect.closeTo(s.centre[0], 7), expect.closeTo(s.centre[1], 7)] });
    }
    expect(decode(encode({ ...SPEC, topic: 8 }))!.topic).toBe(8);
  });
  it('is repaired up to eight wrong bytes, and never read wrong beyond', () => {
    let seed = 3;
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const good = encode(SPEC);
    for (let k = 0; k < 400; k++) {
      const b = good.slice();
      const at = new Set<number>();
      const n = 1 + rnd(14);
      while (at.size < n) at.add(rnd(b.length));
      at.forEach((i) => { b[i] ^= 1 + rnd(255); });
      const got = decode(b);
      if (n <= 8) expect(got?.parcelId).toBe(SPEC.parcelId);
      else expect(got === null || got.parcelId === SPEC.parcelId).toBe(true);
    }
    expect(repair(good)).toHaveLength(28);
  });
  it('refuses what does not fit', () => {
    expect(() => encode({ ...SPEC, sheet: 300 })).toThrow();
    expect(() => encode({ ...SPEC, map: { x: 0, y: 0, w: 400, h: 10 } })).toThrow();
  });
  it('marks differ from each other in every turn', () => {
    const turn = (b: number[]) => b.map((_, i) => b[(i % 4) * 4 + 3 - (i >> 2)]);
    const all = SIGNS.flatMap((s, i) => { const out: [number, number[]][] = []; let b = s; for (let t = 0; t < 4; t++) { out.push([i * 10 + t, b]); b = turn(b); } return out; });
    for (const [i, a] of all) for (const [j, b] of all) if (i !== j && (i % 10 === 0)) expect(a.reduce((s, v, k) => s + (v ^ b[k]), 0)).toBeGreaterThanOrEqual(7);
  });
  it('nothing overlaps, and all of it lies in the reserved places', () => {
    for (const f of ['A4P', 'A4L', 'A3P', 'A3L'] as const) {
      const own = [...markRects(f), ...stripRects(f), ...railRects(f)];
      own.forEach((a, i) => own.slice(i + 1).forEach((b) => expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)));
      for (const a of own) expect(RESERVED(f).some((r) => a.x >= r.x && a.y >= r.y && a.x + a.w <= r.x + r.w && a.y + a.h <= r.y + r.h)).toBe(true);
    }
  });
});

/** The printed page, then a photo of it. `K` pixels a millimetre. */
const K = 6;
function page(strokes: [P2, P2][] = []): Grey {
  const [w, h] = PAGE[SPEC.format];
  const g: Grey = { w: w * K, h: h * K, px: new Uint8Array(w * h * K * K).fill(245) };
  const box = (x: number, y: number, bw: number, bh: number, v: number) => { for (let j = Math.round(y * K); j < Math.round((y + bh) * K); j++) g.px.fill(v, j * g.w + Math.round(x * K), j * g.w + Math.round((x + bw) * K)); };
  for (let k = 0; k < 40; k++) box(20 + ((k * 37) % 160), 50 + ((k * 53) % 180), 14, 12, 190);
  for (const [a, b] of strokes) for (let t = 0; t <= 1; t += 0.002) box(a[0] + (b[0] - a[0]) * t - 0.4, a[1] + (b[1] - a[1]) * t - 0.4, 0.8, 0.8, 40);
  for (const m of sheetMarks(SPEC).matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)/g)) box(+m[1], +m[2], +m[3], +m[4], 25);
  return g;
}
/** `to`: where the four corners of the page fall in the picture. */
function photo(g: Grey, to: P2[], w: number, h: number, { shadow = 0, noise = 4 } = {}): { pic: Grey; h: number[] } {
  const [pw, ph] = PAGE[SPEC.format];
  const m = homography([[0, 0], [pw, 0], [pw, ph], [0, ph]], to)!;
  const back = inverse(m)!;
  const px = new Uint8Array(w * h);
  let seed = 5;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    seed = (seed * 16807) % 2147483647;
    let s = 0;
    for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const [u, v] = apply(back, [x + a, y + b]); s += u >= 0 && v >= 0 && u < pw && v < ph ? g.px[Math.floor(v * K) * g.w + Math.floor(u * K)] : 90; }
    px[y * w + x] = Math.max(0, Math.min(255, (s / 4) * (x + y * 0.6 > w * 0.8 ? 1 - shadow : 1) + ((seed % 100) / 50 - 1) * noise));
  }
  return { pic: { w, h, px }, h: m };
}
/** Metres on the ground between where a point is and where the sheet says it is. */
function missed(f: NonNullable<ReturnType<typeof findSheet>>, truth: number[]): number {
  const back = inverse(f.toPicture)!;
  const ground = groundOf(f.spec);
  const { x, y, w, h } = SPEC.map;
  return Math.max(...([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x + w / 2, y + h / 2]] as P2[]).map((p) => metres(ground(apply(back, apply(truth, p))), groundOf(SPEC)(p))));
}

describe('the sheet in a photo', () => {
  const g = page();
  const cases: [string, P2[], number, number, object, number][] = [
    ['flat', [[60, 50], [1140, 60], [1130, 1550], [70, 1540]], 1200, 1600, {}, 0.5],
    ['upside down', [[1140, 1550], [60, 1540], [70, 50], [1130, 60]], 1200, 1600, {}, 0.5],
    ['on its side', [[1550, 60], [1540, 1140], [50, 1130], [60, 70]], 1600, 1200, {}, 0.5],
    ['from the side', [[250, 120], [980, 160], [1150, 1500], [40, 1420]], 1200, 1600, {}, 0.6],
    ['half in shadow', [[60, 50], [1140, 60], [1130, 1550], [70, 1540]], 1200, 1600, { shadow: 0.7 }, 0.6],
    ['one corner cut off', [[60, 50], [1240, 20], [1150, 1550], [70, 1540]], 1200, 1600, {}, 1],
    ['the whole top cut off', [[60, -140], [1140, -130], [1130, 1480], [70, 1470]], 1200, 1600, {}, 1.5],
  ];
  for (const [name, to, w, h, o, most] of cases) it(name, () => {
    const p = photo(g, to, w, h, o);
    const f = findSheet(p.pic);
    expect(f?.spec).toMatchObject({ parcelId: SPEC.parcelId, sheet: 12, topic: 3, scale: 500 });
    const m = missed(f!, p.h);
    expect(m).toBeLessThan(most);
    // What is announced is never less than what is true.
    expect((f!.errorMm * SPEC.scale) / 1000).toBeGreaterThanOrEqual(m * 0.9);
  }, 30_000);
  it('a photo of anything else is not a sheet', () => {
    let seed = 9;
    const px = new Uint8Array(1200 * 900).map((_, i) => { seed = (seed * 16807) % 2147483647; return ((i % 1200) >> 5) % 2 === ((i / 1200) >> 5) % 2 ? 40 : 200 + (seed % 30); });
    expect(findSheet({ w: 1200, h: 900, px })).toBeNull();
  }, 30_000);
  it('lifts the pen and leaves the paper, the shadow and the printed map', () => {
    const line: [P2, P2] = [[60, 100], [150, 180]];
    const p = photo(page([line]), cases[4][1], 1200, 1600, { shadow: 0.6 });
    const f = findSheet(p.pic)!;
    const rgba = new Uint8ClampedArray(1200 * 1600 * 4).map((_, i) => (i % 4 === 3 ? 255 : p.pic.px[i >> 2]));
    const { map } = SPEC;
    const ink = liftInk(straighten({ w: 1200, h: 1600, px: rgba }, f.toPicture, map, 5));
    const alpha = (x: number, y: number) => ink.px[(Math.round((y - map.y) * 5) * ink.w + Math.round((x - map.x) * 5)) * 4 + 3];
    let hit = 0;
    for (let t = 0.05; t < 1; t += 0.05) if (alpha(60 + 90 * t, 100 + 80 * t) > 120) hit++;
    expect(hit).toBeGreaterThanOrEqual(18);
    // 121 mm of a 0.8 mm line on 180 × 202 mm: 0.27 %.
    expect(ink.share).toBeGreaterThan(0.0015);
    // A shadow with an edge as sharp as a knife may leave a hairline along it.
    expect(ink.share).toBeLessThan(0.01);
  }, 30_000);
  it('the window lies at its true size on the ground', () => {
    const c = windowCorners(SPEC);
    expect(metres(c[0], c[1])).toBeCloseTo(90, 0);
    expect(metres(c[1], c[2])).toBeCloseTo(101, 0);
    expect(c[0][1]).toBeGreaterThan(c[3][1]);
  });
});
