import { describe, expect, it } from 'vitest';
import type { Network, Stop } from '../context/themes/transports/network';
import type { Pt } from './frame';
import { every, hourText, passagesText, rate, readHours, REACH, routesOf, vehicles, type Frequency, type Route } from './transit-data';
import { block, groundRing, without, type Blocks } from './transit-far';
import { edges, lay, resample, strands } from './transit-ribbons';

const route = (key: string, mode: Route['mode'], ...pieces: Pt[][]): Route => ({ key, mode, name: key, color: '#123456', ids: [key], night: false, stops: true, pieces });
const east = (y: number): Pt[] => [[-200, y], [200, y]];
const west = (y: number): Pt[] => [[200, y], [-200, y]];
const length = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

describe('frequency by hour', () => {
  const day = (v: number) => ({ nb: 0, lundi: v, mardi: v, mercredi: v, jeudi: v, vendredi: v });
  const rows = (field: string, of: (h: number) => number) => Array.from({ length: 24 }, (_, i) => ({ [field]: 'X.0', tranche_horaire: i + 4, ...day(of(i + 4)) }));
  // 48 vehicles an hour both ways from 7 to 19, 96 at 8, none at 3 in the morning.
  const of = (h: number) => (h === 8 ? 96 : h === 9 ? 0 : h === 27 ? 0 : 48);
  const freq: Frequency = { service: { year: '2025', day: { X: 1000 }, sunday: {}, wait: { X: 2.5 } }, hours: readHours(rows('id_ligne_commerciale', of), rows('id_zone_arret', of)) };

  it('keeps the wait of the printed map, and scales it by the hour', () => {
    expect(rate({ ids: ['X'] }, freq, null)).toBe(24);
    expect(rate({ ids: ['X'] }, freq, 8)).toBe(48);
    expect(rate({ ids: ['X'] }, freq, 27)).toBe(0);
  });
  it('an evening line: never a frequency made from all its stops added up', () => {
    const late = (h: number) => (h === 22 ? 24 : 0);
    const f: Frequency = { service: { year: '2025', day: { X: 48 }, sunday: {}, wait: {} }, hours: readHours(rows('id_ligne_commerciale', late), rows('id_zone_arret', late)) };
    expect(rate({ ids: ['X'] }, f, 22)).toBeNull();
    expect(rate({ ids: ['X'] }, f, 23)).toBe(0);
    expect(rate({ ids: ['X'] }, f, null)).toBe(0);
  });
  it('says nothing of a line or a stop the source does not know', () => {
    expect(rate({ ids: ['Y'] }, freq, null)).toBeNull();
    expect(rate({ ids: ['X'] }, null, null)).toBeNull();
    const s: Stop = { zones: ['Y'], name: 'a', mode: 'bus', at: [0, 0], points: [], doors: [], lines: [] };
    expect(vehicles(s, freq, 8)).toBeNull();
    expect(vehicles({ ...s, zones: ['X'] }, freq, 8)).toBe(96);
    expect(vehicles({ ...s, zones: ['X'] }, freq, null)).toBe(1000);
  });
  it('refuses an unreadable hour, and files 2 h with the night before', () => {
    expect(() => readHours([{ id_ligne_commerciale: 'X', tranche_horaire: 'x', ...day(1) }], [])).toThrow();
    expect(readHours([{ id_ligne_commerciale: 'X', tranche_horaire: 2, ...day(1) }], []).line.X[26]).toBe(1);
  });
  it('words', () => {
    expect([every(24), every(5), every(0.4), every(0), every(0, 26), every(null)]).toEqual(['toutes les 2,5 min', 'toutes les 12 min', 'moins d’un par heure', 'pas de 7 h à 19 h', 'ne circule pas', 'fréquence inconnue']);
    expect([passagesText(0), passagesText(0.3), passagesText(1), passagesText(774.4)]).toEqual(['aucun passage', 'moins d’un passage', '1 passage', '774 passages']);
    expect(hourText(23)).toBe('23 h à 0 h');
    expect(hourText(26)).toBe('2 h à 3 h');
  });
});

describe('ribbons', () => {
  it('resamples and keeps both ends', () => {
    const r = resample([[0, 0], [10, 0], [10, 11]], 8);
    expect(r[0]).toEqual([0, 0]);
    expect(r[r.length - 1]).toEqual([10, 11]);
    expect(r[2][0]).toBeCloseTo(10);
    expect(r[2][1]).toBeCloseTo(6);
  });
  it('draws the buses of one street once, as wide as all of them', () => {
    const s = strands([route('56', 'bus', east(0)), route('61', 'bus', west(5))]);
    expect(s).toHaveLength(1);
    expect(length(s[0].pts)).toBeCloseTo(400, 0);
    const r = lay(s[0], (k) => (k === '56' ? 3 : 4));
    expect(r.width[20]).toBeCloseTo(7);
    expect(r.shift[20]).toBeCloseTo(0);
  });
  it('does not merge streets that cross or stand apart', () => {
    expect(strands([route('56', 'bus', east(0)), route('61', 'bus', east(40)), route('76', 'bus', [[0, -200], [0, 200]])])).toHaveLength(3);
  });
  it('puts a metro and the buses above it side by side, even drawn in opposite directions', () => {
    const s = strands([route('9', 'metro', east(0)), route('56', 'bus', west(2))]);
    const [m, b] = s.map((x) => lay(x, (k) => (k === '9' ? 12 : 4)));
    const ys = (r: typeof m) => edges(r)[25].map((p) => p[1]).sort((a, c) => a - c);
    const [mm, bb] = [ys(m), ys(b)];
    expect(mm[1] - mm[0]).toBeCloseTo(12);
    expect(bb[1] - bb[0]).toBeCloseTo(4);
    expect(Math.max(mm[0], bb[0]) - Math.min(mm[1], bb[1])).toBeGreaterThan(-2.1); // the two drawings are 2 m apart
  });
  it('draws a line there and back once, and nothing outside the disc or by night', () => {
    expect(length(strands([route('9', 'metro', [[-200, 0], [200, 0], [200, 10], [-200, 10]])]).reduce((a, s) => [...a, ...s.pts], [] as Pt[]))).toBeLessThan(450);
    const far = strands([route('9', 'metro', [[-2000, 0], [2000, 0]])]);
    expect(Math.max(...far[0].pts.map((p) => Math.hypot(...p)))).toBeLessThanOrEqual(REACH);
    expect(strands([{ ...route('N1', 'bus', east(0)), night: true }])).toHaveLength(0);
  });
});

it('lists the lines that stop here and the rails that only pass', () => {
  const l = (id: string, name: string, mode: 'metro' | 'bus') => ({ id, name, mode, color: '#ff0000', ink: null, night: false });
  const net: Network = {
    from: 'osm', notes: [], lines: { a: l('a', '9', 'metro'), b: l('b', '56', 'bus'), c: l('c', '99', 'bus') },
    stops: [{ zones: [], name: 's', mode: 'metro', at: [0, 0], points: [], doors: [], lines: ['a', 'b'] }, { zones: [], name: 'far', mode: 'bus', at: [740, 0], points: [], doors: [], lines: ['c'] }],
    tracks: [{ mode: 'metro', name: '9, 8', line: [[-900, 0], [0, 0]] }, { mode: 'metro', name: '9', line: [[0, 0], [900, 0]] }, { mode: 'metro', name: '2', line: [[-900, 720], [900, 720]] }, { mode: 'bus', name: '99', line: east(0) }],
  };
  expect(routesOf(net).map((r) => [r.key, r.stops, r.pieces.length])).toEqual([['metro 8', false, 1], ['metro 9', true, 1], ['bus 56', true, 0]]);
});

describe('distant blocks', () => {
  it('makes closed walls and a roof with shared corners', () => {
    const pos: number[] = [];
    const idx: number[] = [];
    block([[[0, 0], [10, 0], [10, 5], [0, 5]]], 30, 42, pos, idx);
    expect(pos).toHaveLength(8 * 3);
    expect(idx).toHaveLength(4 * 6 + 2 * 3);
    expect([Math.min(...pos.filter((_, i) => i % 3 === 1)), Math.max(...pos.filter((_, i) => i % 3 === 1))]).toEqual([30, 42]);
  });
  it('leaves out what the workshop already draws', () => {
    const b: Blocks = { ids: ['a', 'b', 'c'], from: [0, 3, 6, 9], position: new Float32Array(), index: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]), flat: 0 };
    expect([...without(b, new Set(['b']))]).toEqual([0, 1, 2, 6, 7, 8]);
    const at: Blocks = { ...b, position: new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 600, 0, 0, 0, 0, 0, 0, 0, 0]) };
    expect([...without(at, new Set(['b']), 500)]).toEqual([6, 7, 8]);
  });
  it('opens the ground where the finer one lies', () => {
    const covers = (hole: number, x: number, y: number) => {
      const { position: p, index: i } = groundRing(null, hole);
      for (let k = 0; k < i.length; k += 3) {
        const xs = [0, 1, 2].map((j) => p[i[k + j] * 3]);
        const ys = [0, 1, 2].map((j) => -p[i[k + j] * 3 + 2]);
        if (Math.min(...xs) <= x && Math.max(...xs) >= x && Math.min(...ys) <= y && Math.max(...ys) >= y) return true;
      }
      return false;
    };
    expect([covers(200, 3, 3), covers(200, 195, 3), covers(200, 300, 3), covers(0, 3, 3), covers(200, 720, 3), covers(500, 300, 3)]).toEqual([false, true, true, true, false, false]);
  });
});
