import { describe, expect, it } from 'vitest';
import { markRest } from './bays';
import type { Pt } from './frame';
import { oneBlock } from './model';
import { testAsks, type Ask } from './recul';
import { reculCut } from './recul-cut';
import { freeSpot } from './free-spot';
import type { Cut } from './section';
import { siteSection, type DrawingInput } from './drawings';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** 18 × 28 m; side 1 is in the east, side 3 in the west. */
const parcel = box(-9, -14, 9, 14);
const across: Cut = { a: [-20, 0], b: [20, 0] };
const range: [number, number] = [0, 40];
const six = (side: number, more: Partial<Ask> = {}): Ask => ({ side, need: () => 6, who: 'Séparative, art. 7', title: '6 m, art. 7 : « six mètres »', ...more });
/** From x = -5 to 6, 12 m high. */
const blocks = oneBlock(box(-5, -14, 6, 7.5), 4, 3);
const ring: Pt[] = [[15, 0], [26, 0], [26, 12], [15, 12]];

describe('setbacks on a section', () => {
  it('a fixed distance is an upright line, 6 m from each limit, with what is missing on its side', () => {
    const [r] = reculCut([six(1), six(3)], parcel, blocks, [ring], across, range, 20);
    expect(r.lines.map((l) => l.map((p) => [Math.round(p[0] * 10) / 10, p[1]]))).toEqual([[[17, 0], [17, 20]], [[23, 20], [23, 0]]]);
    expect(r.labels.map((l) => [l.way, +l.lack.toFixed(2), l.beyond])).toEqual([[-1, 2, false], [1, 3, false]]);
  });
  it('on a slanted cut the distance stays square to the limit', () => {
    const k = Math.SQRT1_2;
    const [r] = reculCut([six(3)], parcel, [], [], { a: [-9 - 20 * k, -20 * k], b: [-9 + 20 * k, 20 * k] }, range, 20);
    expect(r.lines[0][0][0]).toBeCloseTo(20 + 6 / k, 1);
  });
  it('the exercise goes up to 6 m, then leans in', () => {
    const [r] = reculCut(testAsks({ testRule: true, testSides: [3] }, parcel), parcel, blocks, [ring], across, range, 12);
    const [foot, bend] = r.lines[0];
    expect([foot[0], foot[1]]).toEqual([expect.closeTo(14, 1), 0]);
    expect(bend[1]).toBeCloseTo(6, 1);
    expect(r.lines[0].find((p) => p[1] >= 11.99)![0]).toBeCloseTo(17, 1);
    expect(r.firm).toBe(false);
    expect(r.labels[0].lack).toBeCloseTo(2, 2);
  });
  it('a rule about windows only speaks of the walls that have them', () => {
    const on = [six(1, { on: ['main'] }), six(3, { on: ['main'] })];
    const at = (b: typeof blocks) => reculCut(on, parcel, b, [ring], across, range, 20)[0];
    expect(at(blocks)).toMatchObject({ near: [], walls: [], labels: [{ lack: 0, unsaid: true }, { lack: 0, unsaid: true }] });
    expect(at(markRest(blocks, 'blind'))).toMatchObject({ walls: [], labels: [{ lack: 0, unsaid: false }, { lack: 0, unsaid: false }] });
    const said = at(markRest(blocks, 'main'));
    expect(said.walls.map((w) => w[0][0]).sort()).toEqual([15, 26]);
    expect(said.labels.map((l) => +l.lack.toFixed(2))).toEqual([2, 3]);
  });
  it('along a limit there is no line: only what is too near is said; nothing determined, nothing drawn', () => {
    const beside: Cut = { a: [-5, -30], b: [-5, 30] };
    const [r] = reculCut([six(3)], parcel, blocks, [[[16, 0], [37, 0], [37, 12], [16, 12]]], beside, [16, 44], 20);
    expect(r.lines).toEqual([]);
    expect(r.labels).toHaveLength(1);
    expect(reculCut([{ side: 1, need: null, who: 'Voie' }], parcel, blocks, [ring], across, range, 20)).toEqual([]);
  });
  const sheet = (asks: Ask[], more: Partial<DrawingInput> = {}) => siteSection({
    format: 'A3', scale: 200, label: '', parcel: [parcel], project: { blocks, baseZ: 38, testRule: false, testSides: [] }, solids: [], decor: null, trees: [], ground: null, sun: [0, -0.7, 0.7], hour: null,
    recul: { parcel, asks }, ...more }, across, 1);
  const plain = (s: string) => s.replace(/<\/text><text[^>]*>/g, ' ');
  it('is written on the sheet with its article, its quote and what is not determined', () => {
    for (const mono of [false, true]) {
      const t = plain(sheet([six(3), { side: 1, need: null, who: 'Voie' }], { mono }));
      for (const w of ['6,00 m · Séparative, art. 7', 'Manque 2,00 m sur cette coupe', 'six mètres', 'non déterminé', 'pas un avis juridique', 'Recul retenu']) expect(t).toContain(w);
      expect(t).not.toMatch(/NaN|undefined|Infinity|conforme/);
    }
    expect(plain(sheet(testAsks({ testRule: true, testSides: [3] }, parcel)))).toContain('règle inventée');
    expect(sheet([])).not.toContain('ecul');
  });
});

it('a label goes to the nearest free place, inside the view', () => {
  expect(freeSpot(100, 100, 80, 30, 500, 400, [])).toEqual({ x: 100, y: 100 });
  expect(freeSpot(100, 100, 80, 30, 500, 400, [{ x: 90, y: 95, w: 200, h: 20 }])).toEqual({ x: 100, y: 121 });
  const low = freeSpot(100, 390, 80, 30, 500, 400, [{ x: 0, y: 340, w: 500, h: 60 }]);
  expect(low.y + 30).toBeLessThanOrEqual(340);
});
