import type { MapBuilding } from '../../context/data';
import type { Pt } from '../../volume/frame';
import { apart, blocksAround, cover, doubtful, groupsOf, intensity, storeys, storeysOf, withProject } from './blocks';
import { pack, unpack, type Plot } from './load';
import { createWalls } from './walls';

const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const plot = (id: string, r: Pt[]): Plot => ({ id, ring: r, holes: [] });
const house = (r: Pt[], floors: number | null, height: number | null, holes: Pt[][] = []): MapBuilding => ({ polys: [{ ring: r, holes }], floors, height, usage1: null, usage2: null, since: null, light: false });

describe('blocks', () => {
  // Five parcels of 10 × 30 m in a row, then a street of 12 m, then a block of one parcel.
  const row = Array.from({ length: 5 }, (_, i) => plot(`a${i}`, box(i * 10, 0, 10, 30)));
  const far = plot('b', box(0, 42, 50, 20));
  const flats = row.map((_, i) => house(box(i * 10, 0, 10, 12), 5, 15));
  const villa = house(box(20, 48, 10, 8), null, 6);
  const got = blocksAround(box(20, 0, 10, 30), [...row, far], [...flats, villa], 200);

  it('makes one block of parcels that touch, and parts them at the street', () => {
    expect(got.blocks).toHaveLength(2);
    expect(got.own!.plots).toMatchObject({ count: 5, median: 300 });
    expect(got.own!.now.area).toBeCloseTo(1500, 0);
    expect(got.blocks[1].away).toBeCloseTo(12, 1);
  });
  it('counts cover and floors on the parcels only', () => {
    expect(cover(got.own!.now)).toBeCloseTo(0.4, 2);
    expect(intensity(got.own!.now)).toBeCloseTo(2, 2);
    expect(storeys(got.own!.now)).toBeCloseTo(5, 3);
    expect(got.own!.declared).toBe(1);
    // 6 m without declared storeys: 2 storeys.
    expect(got.blocks[1].now.floors).toBeCloseTo(160, 0);
    expect(got.blocks[1].declared).toBe(0);
  });
  it('reads the street front: 50 m built, the rest open or side walls', () => {
    // Edge: 50 (front) + 30 + 50 + 30; walls stand on 50 + 12 + 12.
    expect(got.own!.front.length).toBeCloseTo(160, 0);
    expect(got.own!.front.on * 160).toBeCloseTo(74, -0.5);
    expect(got.blocks[1].front.on).toBe(0);
    expect(got.blocks[1].front.back).toBeGreaterThan(0);
  });
  it('tells joined buildings from free-standing ones', () => {
    expect(got.own!.sides).toEqual({ two: 3, one: 2, none: 0 });
    expect(got.own!.limits.both).toBeCloseTo(48, 0);
    expect(got.own!.limits.none).toBeCloseTo(72, 0);
    expect(got.blocks[1].sides).toEqual({ two: 0, one: 0, none: 1 });
  });
  it('puts the project in its block, in place of what it replaces', () => {
    const f = withProject(got.own!, { cover: 150, floors: 900 }, [flats[2]]);
    expect(f.cover).toBeCloseTo(480 + 150, 0);
    expect(f.floors).toBeCloseTo(2400 + 900, 0);
  });
  it('says when a block is not whole and when storeys are unknown', () => {
    const w = blocksAround(box(20, 0, 10, 30), row, [house(box(0, 0, 10, 10), null, null)], 45);
    expect(w.own!.cut).toBe(true);
    expect(w.own!.unknown).toBe(1);
    expect(storeysOf({ floors: null, height: null })).toBeNull();
    expect(storeysOf({ floors: 0, height: 9.2 })).toEqual({ n: 3, declared: false });
  });
  it('keeps courtyards out and closes the small gaps of the cadastre', () => {
    const ring: Plot = { id: 'r', ring: box(0, 0, 40, 40), holes: [box(10, 10, 20, 20).reverse()] };
    expect(groupsOf([plot('x', box(0, 0, 10, 10)), plot('y', box(10.3, 0, 10, 10))])).toHaveLength(1);
    expect(groupsOf([plot('x', box(0, 0, 10, 10)), plot('y', box(11, 0, 10, 10))])).toHaveLength(2);
    expect(blocksAround(box(0, 0, 40, 5), [ring], [], 100).own!.now.area).toBeGreaterThan(0);
  });
  it('packs outlines to the centimetre', () => {
    const r: Pt[] = [[-12.345, 6.789], [100.001, -5], [3, 4]];
    unpack(pack(r)).forEach((p, i) => { expect(p[0]).toBeCloseTo(r[i][0], 1.9); expect(p[1]).toBeCloseTo(r[i][1], 1.9); });
  });
});

describe('storeys that do not go with the height', () => {
  it('doubts the count, and does not replace it', () => {
    // Shops near rue Crébillon, a low house given seven storeys, an ordinary house, a high ground floor.
    expect(storeysOf({ floors: 1, height: 18 }, 3.3)).toEqual({ n: 1, declared: true, other: 5 });
    expect(storeysOf({ floors: 7, height: 8.3 }, 3.3)).toEqual({ n: 7, declared: true, other: 3 });
    expect(storeysOf({ floors: 5, height: 16 }, 3.3)).toEqual({ n: 5, declared: true });
    expect(storeysOf({ floors: 1, height: 5.5 }, 3.3)).toEqual({ n: 1, declared: true });
  });
  it('gives both counts for the block', () => {
    const own = box(0, 0, 20, 20);
    const a = blocksAround(own, [plot('a', own)], [house(box(0, 0, 20, 10), 1, 18)], 100, { solid: [{ ring: box(0, 0, 20, 5), holes: [] }], light: [] });
    // No building around tells the storey: 3 m.
    expect([a.own!.now.low, a.own!.now.floors, a.own!.now.high].map(Math.round)).toEqual([200, 200, 1200]);
    expect(doubtful(a.own!.now)).toBe(true);
    expect(a.own!.odd).toBe(1);
    // 50 % for BD TOPO, 25 % for the cadastre.
    expect(apart(a.own!)).toBe(true);
    const p = withProject(a.own!, { cover: 100, floors: 300 }, [house(box(0, 0, 20, 10), 1, 18)]);
    expect([p.low, p.high].map(Math.round)).toEqual([300, 300]);
  });
  it('leaves a small gap alone', () => {
    const own = box(0, 0, 40, 20);
    const a = blocksAround(own, [plot('a', own)], [house(box(0, 0, 30, 20), 5, 15), house(box(30, 0, 5, 5), 1, 8)], 100);
    expect(doubtful(a.own!.now)).toBe(false);
  });
});

describe('walls', () => {
  it('meets the nearest wall and gives its direction', () => {
    const w = createWalls([{ ring: box(10, -5, 5, 10), holes: [] }, { ring: box(30, -5, 5, 10), holes: [] }]);
    expect(w.meet([0, 0], [1, 0], 40)).toMatchObject({ d: 10, of: 0 });
    expect(w.meet([20, 0], [1, 0], 40)!.of).toBe(1);
    expect(w.meet([0, 0], [1, 0], 9)).toBeNull();
    expect(w.at([12, 0])).toBe(0);
    expect(w.at([20, 0])).toBe(-1);
  });
});
