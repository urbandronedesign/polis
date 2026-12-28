import { makeFrame, type Pt } from '../../volume/frame';
import { createNet, reach, type Way } from './network';
import { addresses, lines, metres, minutesFor, readExtract, readOsm, stopKind, walkTo, type Extract, type OsmExtract, type Place } from './places';
import paris from './data/paris.json';
import nantes from './data/nantes.json';
import osmParis from './data/osm-paris.json';
import osmNantes from './data/osm-nantes.json';

const way = (...line: Pt[]): Way => ({ line, nature: 'Route' });
const place = (at: Pt, more: Partial<Place> = {}): Place => ({ family: 'courses', kind: 'Boulangerie', name: null, at, vague: false, ...more });

describe('walking distances', () => {
  // A square of streets, 100 m a side, with a dead end and a street that is not linked.
  const net = createNet([way([0, 0], [100, 0]), way([100, 0], [100, 100]), way([100, 100], [0, 100]), way([0, 100], [0, 0]), way([100, 100], [200, 100]), way([300, 0], [400, 0])], [[50, -5], [50, -20]])!;
  it('starts at the street nearest to the parcel', () => { expect(net.start).toMatchObject({ off: 5, way: 0, s: 50 }); });
  it('goes along the streets, by the shorter side', () => {
    expect(walkTo(net, place([100, 50]))!.m).toBeCloseTo(100, 5);
    expect(walkTo(net, place([25, 103]))!.m).toBeCloseTo(50 + 100 + 25 + 3, 5);
    expect(walkTo(net, place([200, 100]))!.m).toBeCloseTo(250, 5);
    expect(walkTo(net, place([60, 0]))!.m).toBeCloseTo(10, 5);
  });
  it('does not reach what no street links, nor what lies far from one', () => {
    expect(walkTo(net, place([350, 0]))).toBeNull();
    expect(walkTo(net, place([500, 500]))).toBeNull();
  });
  it('enters a park where a street meets its edge', () => {
    const park = place([210, 105], { family: 'parcs', ring: [[210, 60], [260, 60], [260, 140], [210, 140]] });
    expect(walkTo(net, park)!.m).toBeCloseTo(260, 0);
  });
  it('cuts the streets at the limits', () => {
    const length = (ls: Pt[][]) => ls.reduce((t, l) => t + l.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), 0);
    const [a, b] = reach(net, [50, 200]);
    expect(length(a)).toBeCloseTo(100, 5);
    expect(length(a) + length(b)).toBeCloseTo(100 + 100 + 100 + 100 + 50, 5);
  });
});

describe('counts', () => {
  it('adds up the bands and follows the speed', () => {
    const at = (m: number) => ({ ...place([0, 0]), m });
    const l = (kmh: number) => lines([at(300), at(600), at(900)], [], kmh).find((x) => x.family.id === 'courses')!;
    expect(l(4).counts).toEqual([1, 2, 3]);
    expect(l(3).counts).toEqual([0, 1, 2]);
    expect(l(4).nearest!.m).toBe(300);
    expect(metres(15, 4)).toBe(1000);
    expect(minutesFor(334, 4)).toBe(6);
  });
  it('keeps « not answered » apart from none', () => {
    const l = lines([], null, 4);
    expect(l.find((x) => x.family.id === 'courses')!.osm).toBeNull();
  });
  it('walks to the nearest entrance of a stop', () => {
    const net = createNet([way([0, 0], [500, 0])], [[0, -5], [0, -20]])!;
    expect(walkTo(net, place([400, 0], { gates: [[400, 0], [150, 0], [300, 0]] }))!.m).toBeCloseTo(150, 0);
    expect(walkTo(net, place([400, 900], { gates: [[400, 900]] }))).toBeNull();
  });
  it('counts people and addresses apart', () => { expect(addresses([place([1, 1]), place([1.2, 0.9]), place([9, 9])])).toBe(2); });
  it('names the lines of a stop', () => { expect([stopKind('BT'), stopKind('BGM')]).toEqual(['Tramway, bus', 'Métro, train, bus']); });
});

describe('OpenStreetMap extracts', () => {
  const near = (x: unknown, lon: number, lat: number) => readOsm(x as OsmExtract, (p) => makeFrame(lon, lat).toLocal(p), 1100);
  const named = (l: Place[], n: string) => l.filter((p) => p.family === 'arrets' && p.name === n);
  it('counts a station once, with its entrances, lines and platforms', () => {
    const p = near(osmParis, 2.379, 48.859);
    expect(named(p, 'Voltaire').filter((s) => s.kind.startsWith('Métro'))).toHaveLength(1);
    expect(named(p, 'Bastille').map((s) => s.kind)).toEqual(['Métro, bus']);
    // Bus and tram of one name: one stop.
    expect(named(near(osmNantes, -1.5602, 47.2141), 'Commerce').map((s) => s.kind)).toEqual(['Tramway, bus']);
  });
  it('holds parks and stops of both cities, dated, and refuses a cut file', () => {
    for (const [x, lon, lat] of [[osmParis, 2.379, 48.859], [osmNantes, -1.5602, 47.2141]] as const) {
      expect(x.licence).toBe('ODbL');
      expect(x.day).toMatch(/^20\d\d-\d\d-\d\d$/);
      expect(near(x, lon, lat).filter((p) => p.family === 'parcs').length).toBeGreaterThan(3);
    }
    expect(() => readOsm({ ...osmParis, stops: osmParis.stops.slice(0, 900) } as OsmExtract, (p) => [p[0], p[1]], 1)).toThrow('incomplet');
  });
});

describe('INSEE extracts', () => {
  const near = (x: unknown, lon: number, lat: number, most: number) => readExtract(x as Extract, (p) => makeFrame(lon, lat).toLocal(p), most);
  it('holds both cities, under 3 MB, with date and licence', () => {
    for (const x of [paris, nantes]) {
      expect(x).toMatchObject({ year: '2025', published: '2026-12-03', licence: 'Licence Ouverte 2.0' });
      expect(JSON.stringify(x).length).toBeLessThan(3e6);
    }
    expect(near(paris, 2.379, 48.859, 500).length).toBeGreaterThan(200);
    expect(near(nantes, -1.5602, 47.2141, 500).length).toBeGreaterThan(100);
  });
  it('names no shop and no health professional', () => {
    for (const x of [paris, nantes]) expect(near(x, 2.35, 48.86, 1e7).filter((p) => p.name && /courses|sante|sport/.test(p.family))).toEqual([]);
  });
});
