import { describe, expect, it } from 'vitest';
import { siteSection, type DrawingInput } from './drawings';
import { crossed, placeFigure, textRect, type Rect, type Seg } from './figure-places';
import type { Pt } from './frame';
import { oneBlock } from './model';
import { testAsks } from './recul';
import type { Cut } from './section';

const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const parcel = box(-9, -14, 9, 14);
const across: Cut = { a: [-22, 0], b: [23, 0] };
const meet = (a: Rect, b: Rect) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

/** The words of a sheet that match, as boxes. */
const words = (svg: string, of: RegExp) => [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([-\d.]+)"([^>]*)>([^<]*)</g)]
  .filter((m) => of.test(m[5]) && !m[4].includes('stroke='))
  .map((m) => ({ s: m[5], box: textRect(+m[1], +m[2], +m[3], m[5], m[4].includes('"end"') ? -1 : m[4].includes('"middle"') ? 0 : 1) }));
/** The setback lines of a sheet, cut into straight pieces. */
const setbacks = (svg: string): Seg[] => [...svg.matchAll(/<path d="([^"]*)" fill="none" stroke="#9a5b00"/g)].flatMap((m) => m[1].split('M').filter(Boolean).flatMap((run) => {
  const p = run.split('L').map((s) => s.split(' ').map(Number));
  return p.slice(1).map((q, i): Seg => [p[i][0], p[i][1], q[0], q[1], 0.2]);
}));

describe('figures of a section', () => {
  it('stays when clear; else moves to a free place, with a leader when far', () => {
    const f = { x: 50, y: 50, size: 2, s: '38,07 NGF', side: 0 as const, anchor: [50, 51] as [number, number] };
    const all: Rect = [0, 0, 100, 100];
    expect(placeFigure(f, 1, all, [], [])).toEqual({ x: 50, y: 50, leader: null });
    const wall: Seg = [50, 0, 50, 100, 0.5];
    const a = placeFigure(f, 1, all, [], [wall]);
    expect(crossed(textRect(a.x, a.y, f.size, f.s, 0), wall, 0.5)).toBe(false);
    const b = placeFigure(f, 1, all, [[30, 40, 70, 60]], []);
    expect(meet(textRect(b.x, b.y, f.size, f.s, 0), [30, 40, 70, 60])).toBe(false);
    expect(b.leader).not.toBeNull();
    // No room anywhere: it is still written.
    expect(placeFigure(f, 1, all, [all], [])).toEqual({ x: 50, y: 50, leader: null });
  });

  const low = oneBlock(box(-5, -8, 6, 8), 1, 2.4)[0];
  const sheet = (more: Partial<DrawingInput>) => siteSection({
    format: 'A3', scale: 500, label: '', parcel: [parcel], project: { blocks: [{ ...low, ground: true, from: 0 }, { ...low, id: low.id + 1, outline: box(6, -8, 8, 8), ground: true, from: 0.35 }], baseZ: 35.34, testRule: true, testSides: [1, 3] },
    solids: [], decor: null, trees: [], ground: null, sun: [0, -0.7, 0.7], hour: null, ...more }, across, 1);
  const FIGURES = /^(\d+,\d\d m|\d+,\d\d NGF|\d+,\d\d \([+−±]\d+,\d\d\))$/;

  it('on a short cut with a low volume, two platforms and a setback, none covers another or sits on the line', () => {
    const svg = sheet({ recul: { parcel, asks: testAsks({ testRule: true, testSides: [1, 3] }, parcel) } });
    const found = words(svg, FIGURES);
    expect(found.map((w) => w.s).sort().length).toBeGreaterThanOrEqual(4);
    const lines = setbacks(svg);
    expect(lines.length).toBeGreaterThan(0);
    found.forEach((a, i) => {
      found.slice(i + 1).forEach((b) => expect(meet(a.box, b.box), `${a.s} / ${b.s}`).toBe(false));
      expect(lines.some((l) => crossed(a.box, l, 0.2)), `${a.s} on a setback line`).toBe(false);
    });
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });

  it('an ordinary section keeps its places and has no leader', () => {
    const tall = oneBlock(box(-5, -8, 6, 8), 4, 3);
    const svg = sheet({ scale: 200, project: { blocks: tall, baseZ: 38, testRule: false, testSides: [] } });
    const [dim] = words(svg, /^12,00 m$/);
    const [ngf] = words(svg, /^50,00 NGF$/);
    // The usual places: the height 0,8 mm under the middle, the altitude 1,2 mm over the top, 6 m higher (30 mm at 1:200).
    const k = +/font-size="([\d.]+)"[^>]*>12,00 m</.exec(svg)![1] / 2.3;
    expect(dim.box[3] - ngf.box[3]).toBeCloseTo(30 + k * (0.8 + 1.2 + 0.2 * (2.3 - 2)), 1);
    expect(svg).not.toContain('stroke-width="0.13"/><text');
  });
});
