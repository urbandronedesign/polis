import type { MapBuilding, Street } from '../../context/data';
import type { Pt } from '../../volume/frame';
import { ONPAPER, matrix, section, sheetScale, widths, windowFor } from './draw';
import type { Plot } from './load';
import { drawnWidth, fitFronts } from './fit';
import { chosen, ratioRange, streetsOf, summary, sure, type Input } from './profiles';
import { blocksAround } from './blocks';

const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const plot = (id: string, r: Pt[]): Plot => ({ id, ring: r, holes: [] });
const house = (r: Pt[], height: number | null, light = false): MapBuilding => ({ polys: [{ ring: r, holes: [] }], floors: null, height, usage1: null, usage2: null, since: null, light, id: `${r[0]}` });
const street = (name: string | null, ...line: Pt[]): Street => ({ line, name, width: 5, nature: null });

/** A street of 12 m along x; the parcel studied is on its south side, 20 m wide. A side street of 8 m leaves at x = 50. */
const base = (more: Partial<Input> = {}): Input => ({
  parcel: box(-10, -36, 20, 30),
  plots: [plot('p', box(-10, -36, 20, 30)), plot('w', box(-70, -36, 60, 30)), plot('e', box(10, -36, 60, 30)), plot('n', box(-70, 6, 116, 30)), plot('n2', box(54, 6, 40, 30))],
  buildings: [house(box(-70, -16, 140, 10), 15), house(box(-70, 6, 116, 10), 21), house(box(54, 9, 40, 10), 9)],
  streets: [street('Rue Droite', [-100, 0], [50, 0]), street('Rue Droite', [50, 0], [100, 0]), street('Rue Transverse', [50, 0], [50, 80])],
  trees: [{ at: [0, -4], height: 8, crown: 4, doubtful: false }], level: (p) => p[0] * 0.03, ...more,
});

describe('street profiles', () => {
  const [s, ...rest] = streetsOf(base());
  const at = (x: number) => s.profiles.find((p) => Math.abs(p.at[0] - x) < 2.4)!;
  it('takes only the streets that touch the parcel, their pieces joined', () => {
    expect(rest).toEqual([]);
    expect(s.name).toBe('Rue Droite');
    expect(s.frontage).toBe(20);
  });
  it('measures width, heights, ratio, slope and trees', () => {
    const p = at(0);
    expect(p.width).toBeCloseTo(12, 5);
    expect(p.ground).toBeCloseTo(12, 5);
    expect([p.left.height, p.rightSide.height].sort()).toEqual([15, 21]);
    expect(p.ratio).toBeCloseTo(18 / 12, 5);
    expect(Math.abs(p.slope!)).toBeCloseTo(3, 5);
    expect(p.trees).toHaveLength(1);
    expect(Math.abs(p.trees[0].x)).toBeCloseTo(4, 5);
    expect(p.doubts).toEqual([]);
  });
  it('gives no width at a crossing, and none where a side is missing', () => {
    expect(at(50).width).toBeNull();
    expect(at(50).doubts).toContain('carrefour');
    const [open] = streetsOf(base({ buildings: base().buildings.slice(0, 1) }));
    expect(open.profiles.every((p) => p.width === null && p.ratio === null && p.doubts.includes('ouvert'))).toBe(true);
    expect(summary(open).width).toBeNull();
  });
  it('tells a front set back from the edge of its parcel', () => {
    const n = at(60).left.wall! > at(60).rightSide.wall! ? at(60).left : at(60).rightSide;
    expect(n.wall! - n.edge!).toBeCloseTo(3, 5);
  });
  it('marks a wall met at a slant, and does not sum it up', () => {
    const [t] = streetsOf(base({ buildings: [house(box(-70, -16, 140, 10), 15), house([[-70, 6], [70, 60], [70, 80], [-70, 80]], 12)] }));
    const p = t.profiles.find((q) => q.width !== null)!;
    expect(p.doubts).toContain('oblique');
    expect(t.profiles.some(sure)).toBe(false);
  });
  it('marks a bend', () => {
    const [t] = streetsOf(base({ streets: [street('Rue Courbe', [-100, 0], [0, 0], [60, 30])] }));
    expect(t.profiles.find((p) => p.s === 5 || p.s === 0)!.doubts).toContain('virage');
  });
  it('leaves canopies out, and unknown heights without a ratio', () => {
    const b = base().buildings;
    const [t] = streetsOf(base({ buildings: [...b, house(box(-20, -5, 40, 3), 3, true)] }));
    expect(t.profiles.find((p) => p.s === 0)!.width).toBeCloseTo(12, 5);
    const [u] = streetsOf(base({ buildings: [house(box(-70, -16, 140, 10), null), b[1]] }));
    expect(u.profiles.find((p) => p.s === 0)).toMatchObject({ ratio: null });
    expect(u.profiles.find((p) => p.s === 0)!.width).toBeCloseTo(12, 5);
  });
  it('lets the cadastre place a front that BD TOPO knows, within 4 m', () => {
    const [t] = streetsOf(base({ fronts: [{ ring: box(-70, -16, 140, 9), holes: [] }] }));
    expect(t.profiles.find((p) => p.s === 0)!.width).toBeCloseTo(13, 5);
    const [far] = streetsOf(base({ fronts: [{ ring: box(-70, -30, 140, 9), holes: [] }] }));
    expect(far.profiles.find((p) => p.s === 0)!.width).toBeCloseTo(12, 5);
  });
  it('does not see a street behind another parcel', () => {
    expect(streetsOf(base({ parcel: box(-10, -70, 20, 30), plots: [...base().plots, plot('back', box(-10, -70, 20, 30))] }))).toEqual([]);
  });
  it('draws without a hole in the figures', () => {
    const some = chosen(s, 6);
    expect(some).toHaveLength(6);
    expect(some.some((p) => p.s === 0)).toBe(true);
    const svg = some.map((p) => section(p, (x) => x * 0.01, 1, windowFor(some, 340, 230), 340, 230, 1, ONPAPER)).join('') + widths(s, some[0], 340, 170, 1, ONPAPER).svg;
    const a = blocksAround(base().parcel, base().plots, base().buildings, 300);
    const m = matrix(a.blocks, a.own, a.own!.now, 1, 340, 300, 1, ONPAPER);
    expect(svg + m.svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(m.spots.length).toBe(a.blocks.length);
  });
});

describe('sheet', () => {
  it('leaves the ground and the roof of the tallest building inside the large section', () => {
    expect([12, 17, 22.6, 24, 30, 45, 90].map(sheetScale)).toEqual([5, 5, 4, 4, 2.5, 2, 1]);
  });
});

describe('the drawing and the figure', () => {
  it('moves the fronts of the solids to the measured walls', () => {
    const side = (wall: number, model: number, id: string) => ({ wall, model, id, edge: null, height: 12, slant: 0, crossing: false });
    const p = { at: [0, 0], right: [0, 1], left: side(6, 5, 'l'), rightSide: side(5.5, 5.2, 'r') } as unknown as Parameters<typeof fitFronts>[2];
    const solid = (r: Pt[]) => ({ rings: [r], base: 0, top: 12, own: false, box: [0, 0, 0, 0] as [number, number, number, number] });
    const all = [solid(box(-10, -15, 20, 10)), solid(box(-10, 5.2, 20, 10)), solid(box(-10, 40, 20, 10))];
    const cut = { a: [0, -30] as Pt, b: [0, 30] as Pt };
    expect(drawnWidth(all, cut, 30)).toBeCloseTo(10.2, 5);
    expect(drawnWidth(fitFronts(all, ['l', 'r', 'x'], p), cut, 30)).toBeCloseTo(11.5, 5);
  });
  it('gives the ratio as a range', () => { expect(ratioRange(2, 10).map((v) => +v.toFixed(2))).toEqual([1.67, 2.5]); });
});
