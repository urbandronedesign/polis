import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CELL, N, cellAt, centreOf, fill, grow, hitRelief, ownersOf, reliefOf, roofsOf, surface } from './roofs';
import { HALF } from './site3d';
import type { Pt } from './frame';
import { DEFAULT_LIMIT, countOpening, limit, opened, setLimit } from '../realistic/quota';

const square = (x: number, y: number, h: number): Pt[] => [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]];
const area = (m: Uint8Array) => m.reduce((a, b) => a + b, 0) * CELL * CELL;

describe('cells', () => {
  it('row 0 is north, and a centre falls in its own cell', () => {
    expect(centreOf(0)).toEqual([-HALF + CELL / 2, HALF - CELL / 2]);
    for (const i of [0, N - 1, 12345, N * N - 1]) expect(cellAt(centreOf(i))).toBe(i);
    expect(cellAt([HALF + 1, 0])).toBe(-1);
  });
  it('fills an outline, leaves its courtyard empty, and widens evenly', () => {
    const m = new Uint8Array(N * N);
    fill([square(20, 30, 10), square(20, 30, 4)], m);
    expect(area(m)).toBeCloseTo(400 - 64, 0);
    expect(m[cellAt([20, 30])]).toBe(0);
    expect(m[cellAt([27, 30])]).toBe(1);
    expect(m[cellAt([20, -30])]).toBe(0);
    const one = new Uint8Array(N * N);
    fill([square(0, 0, 5)], one);
    expect(area(grow(one, 2))).toBeCloseTo(144, 0);
  });
});

describe('roofs', () => {
  const b = { ring: square(0, 0, 6), holes: [], height: 10, groundZ: 50, onParcel: true };
  const own = ownersOf([b]);
  const z = new Float32Array(N * N).fill(50);
  // Surveyed half a metre too narrow, as happens at the foot of walls.
  own.forEach((v, i) => { if (v) z[i] = Math.max(...centreOf(i).map(Math.abs)) < 5.5 ? 60 : 51; });
  const survey = { z, own, roof: roofsOf(z, own), trees: new Uint8Array(N * N), flown: null };
  const ground = { z: new Float32Array(4).fill(50), n: 2, half: HALF, source: '' };
  it('carries the roof out to the outline', () => {
    expect(survey.roof[cellAt([5.75, 0])]).toBeCloseTo(60, 5);
  });
  it('empties the parcel with the building on it, or leaves it standing', () => {
    const at = cellAt([5, 0]);
    expect(surface(survey, ground, [b], [square(0, 0, 3)], false)[at]).toBeCloseTo(50, 5);
    expect(surface(survey, ground, [b], null, false)[at]).toBeCloseTo(60, 5);
  });
});

describe('ray on the measured surface', () => {
  const z = new Float32Array(N * N).fill(50);
  const tower = new Uint8Array(N * N);
  fill([square(30, 0, 5)], tower);
  tower.forEach((v, i) => { if (v) z[i] = 70; });
  const r = reliefOf(z);
  it('stops at the wall, passes above it, and misses beside it', () => {
    const at = (deg: number) => [Math.cos((deg * Math.PI) / 180), 0, Math.sin((deg * Math.PI) / 180)];
    expect(hitRelief(r, [0, 0, 50.1], at(20))! * Math.cos(Math.PI / 9)).toBeCloseTo(25, 0);
    expect(hitRelief(r, [0, 0, 50.1], at(45))).toBeNull();
    expect(hitRelief(r, [0, 20, 50.1], at(20))).toBeNull();
  });
  it('hits a wall one cell thin, exactly at its face', () => {
    const thin = new Float32Array(N * N).fill(50);
    const y = 0.25;
    for (let k = 0; k < N; k++) thin[cellAt([10.25, y]) % N + k * N] = 60;
    for (const deg of [0, 17, 45, -63]) {
      const a = (deg * Math.PI) / 180;
      expect(hitRelief(reliefOf(thin), [0, y, 51], [Math.cos(a), Math.sin(a), 0])! * Math.cos(a)).toBeCloseTo(10, 5);
    }
  });
  it('gets out of a tree before it looks for something to hit', () => {
    const from = [30, 0, 60];
    expect(hitRelief(r, from, [0, 1, 0])).toBe(0);
    expect(hitRelief(r, from, [0, 1, 0], 0, true)).toBeNull();
  });
  it('comes down from far outside and lands on the roof', () => {
    const l = Math.hypot(970, 500);
    const t = hitRelief(r, [1000, 0, 570], [-970 / l, 0, -500 / l])!;
    expect(570 - (500 / l) * t).toBeCloseTo(70, 0);
  });
});

describe('openings of Google', () => {
  beforeEach(() => {
    const m = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => m.set(k, v) });
  });
  it('counts in the month, starts again in the next, and keeps the chosen limit', () => {
    const dec = new Date(2026, 11, 31);
    expect(countOpening(dec)).toBe(true);
    countOpening(dec);
    expect(opened(dec)).toBe(2);
    expect(opened(new Date(2027, 0, 1))).toBe(0);
    expect(limit()).toBe(DEFAULT_LIMIT);
    setLimit(0);
    expect(limit()).toBe(0);
  });
  it('says so when an opening could not be counted', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('full'); } });
    expect(countOpening()).toBe(false);
  });
});
