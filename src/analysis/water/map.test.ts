import { describe, expect, it } from 'vitest';
import { renderSheet } from '../../context/sheet';
import { capture } from '../../map-layers/capture';
import type { Pt } from '../../volume/frame';
import type { Ground } from '../../volume/site3d';
import { about, sentences, water, where, type WaterData } from './map';
import { reliefOf } from './relief';
import { answer, placeOf, prepare } from './site';

const box = (x0: number, y0: number, x1: number, y1: number) => ({ ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as Pt[], holes: [] as Pt[][] });
const [n, half] = [161, 200];
const make = (h: (x: number, y: number) => number, walls = [box(20, 20, 40, 40)]): WaterData => {
  const z = Float32Array.from({ length: n * n }, (_, i) => h(...placeOf(i, n, half)));
  const ground: Ground = { z, n, half, source: 'LiDAR HD' };
  const parcel = [box(-12, -12, 12, 12)];
  const streets = [{ name: 'Rue Haute', line: [[-90, -20], [0, -20], [90, -20]] as Pt[] }];
  const a = answer(prepare({ z, n, half, source: 'LiDAR HD', walls, rivers: [], parcel, streets }));
  a.ways.forEach((w, i) => { w.sure = i % 2 ? 1 : 0.5; });
  return { a, source: 'LiDAR HD', relief: reliefOf(ground, parcel, streets), project: false, levels: true };
};
const slope = make((x, y) => 50 - 0.02 * x + 0.0004 * y * y - 1 * Math.max(0, 1 - Math.hypot(x + 60, y) / 14));
const none = { ok: true as const, items: [], at: new Date() };

describe('the map of the water', () => {
  it('prints as a sheet to scale and lays on the model from the same drawing', () => {
    const svg = renderSheet({ kind: 'theme', theme: { map: water, data: slope, at: new Date() }, format: 'A3', scale: 1000, data: { buildings: none, streets: none, water: none }, parcel: [box(-12, -12, 12, 12)], label: 'Test' })!;
    expect(svg).toContain('Où va l’eau');
    expect(svg).toMatch(/égouts/);
    expect(svg).not.toMatch(/NaN|undefined/);
    const d = capture(water, slope, { x0: -200, y0: -200, x1: 200, y1: 200 }, 1000);
    expect(d.fills.length).toBeGreaterThan(1);
    expect(d.strokes.some((s) => s.dash)).toBe(true);
    expect(d.marks.map((m) => m.svg.text?.text)).toEqual(expect.arrayContaining(['Arrive', 'Sort', 'pente 2,0 %']));
  });
  it('never speaks of flood, volume or rain figures', () => {
    const { total, facts } = sentences(slope);
    expect([total, ...facts].join(' ')).not.toMatch(/inond|litre|m³|mm de pluie|risque/i);
  });
  it('says plainly that a parcel built all over has no ground', () => {
    expect(sentences(make((x) => 50 - 0.02 * x, [box(-13, -13, 13, 13)])).total).toMatch(/entièrement bâtie/);
  });
  it('keeps two figures at most and names the side when the street is not known', () => {
    expect([about(1234), about(87), about(4.4), about(19950)].map((s) => s.replace(/\s/g, ' '))).toEqual(['1 200', '87', '4', '20 000']);
    expect([where({ at: [0, 9], street: null }), where({ at: [-9, 0], street: null }), where({ at: [9, 9], street: 'Rue X' })]).toEqual(['côté nord', 'côté ouest', 'Rue X']);
  });
});

describe('levels', () => {
  it('reads the slope of a street and which way it goes down', () => {
    const [s] = slope.relief!.slopes;
    expect(s.pct).toBeCloseTo(2, 0);
    expect(s.to[0]).toBeGreaterThan(s.from[0]);
    expect(s.flat).toBe(false);
  });
  it('gives no direction to a fall smaller than the error of the survey', () => {
    expect(make((x) => 50 - 0.001 * x).relief!.slopes[0].flat).toBe(true);
  });
  it('has a level at each corner, once', () => {
    expect(slope.relief!.spots.filter((s) => s.on === 'parcelle')).toHaveLength(4);
  });
});
