import { describe, expect, it } from 'vitest';
import type { Pt } from '../volume/frame';
import type { Frequency, Route } from '../volume/transit-data';
import { arrowMesh, dropArrows, fieldArrows, paceAt, pathArrows } from './arrows';
import { ranked, roseFor, ROUND, towards, turnAt } from './breeze';
import { gridField, uniformField, type Bounds, type Credit, type Path, type Velocity } from './field';
import { classOf } from './ink';
import { airAbove, roofLine, skylineOf, windOver } from './skyline';
import { BIRTH, HEAD, lifeOf, ROW, scaleFor, seeded, SLOTS, speedOf, Swarm, Traffic, type Trails } from './trails';
import { aside, lifter, SPEED, vehiclePaths, within } from './vehicles';
import { addHour, emptySeasons } from '../data/wind';
import { PARTS } from '../simulation/hour';

const credit: Credit = { kind: 'mesuré', source: 'essai' };
const box: Bounds = { min: [-100, -100, 0], max: [100, 100, 40] };
const at = (t: Trails, layer: number, i: number) => t.data.subarray((layer * t.rows * ROW + i) * 4, (layer * t.rows * ROW + i) * 4 + 4);
const out: Velocity = [0, 0, 0];

describe('fields', () => {
  it('the same wind everywhere, and nothing outside', () => {
    const f = uniformField([3, 4, 0], box, credit);
    expect(f.sample(0, 0, 10, out)).toBe(true);
    expect(out).toEqual([3, 4, 0]);
    expect(f.sample(101, 0, 10, out)).toBe(false);
  });
  it('a grid is read between its points; a linear field comes back exactly', () => {
    const v = new Float32Array(3 * 60);
    const b: Bounds = { min: [10, -20, 5], max: [18, -8, 9] };
    for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) for (let i = 0; i < 5; i++) {
      const [x, y, z] = [10 + 2 * i, -20 + 4 * j, 5 + 2 * k];
      v.set([x + 2 * y, z - x, 0.5 * z], 3 * (i + 5 * (j + 4 * k)));
    }
    const f = gridField(v, [5, 4, 3], b, credit);
    expect(f.resolution).toEqual([2, 4, 2]);
    for (const [x, y, z] of [[10, -20, 5], [13.3, -11.1, 7.7], [18, -8, 9]]) {
      expect(f.sample(x, y, z, out)).toBe(true);
      expect(out[0]).toBeCloseTo(x + 2 * y, 4);
      expect(out[1]).toBeCloseTo(z - x, 4);
      expect(out[2]).toBeCloseTo(0.5 * z, 4);
    }
  });
  it('no value stays no value, never a zero', () => {
    const v = new Float32Array(24).fill(1);
    v.fill(NaN, 0, 3);
    const f = gridField(v, [2, 2, 2], { min: [0, 0, 0], max: [1, 1, 1] }, credit);
    expect(f.sample(0.05, 0.05, 0.05, out)).toBe(false);
    expect(f.sample(0.9, 0.9, 0.9, out)).toBe(true);
    expect(out[0]).toBeCloseTo(1);
    expect(() => gridField(v, [2, 2, 3], box, credit)).toThrow();
  });
  it('one level only', () => {
    const f = gridField(new Float32Array(12).fill(2), [2, 2, 1], { min: [0, 0, 5], max: [1, 1, 5] }, credit);
    expect(f.sample(0.5, 0.5, 5, out)).toBe(true);
    expect(f.sample(0.5, 0.5, 6, out)).toBe(false);
  });
});

describe('particles carried by a field', () => {
  const vast: Bounds = { min: [-1e4, -1e4, 0], max: [1e4, 1e4, 40] };
  it('go as far as the wind takes them, and their trail is that way', () => {
    const t = new Swarm(uniformField([5, 0, 0], vast, credit), 50, 4, seeded(3));
    // One that is in the middle of its life.
    const i = [...Array(50).keys()].find((k) => at(t, BIRTH, k)[3] === 1)!;
    const [x0, , , w0] = at(t, HEAD, i);
    for (let k = 0; k < 60; k++) t.step(0.1, 0.0001);
    expect(lifeOf(at(t, HEAD, i)[3])).toBe(lifeOf(w0));
    expect(at(t, HEAD, i)[0] - x0).toBeCloseTo(30, 1);
    expect(speedOf(at(t, HEAD, i)[3])).toBeCloseTo(5, 3);
    const back = at(t, HEAD, i)[0] - at(t, (t.cursor + 1) % SLOTS, i)[0];
    expect(back - t.phase * (4 / (SLOTS - 1)) * 5).toBeCloseTo(20, 1);
  });
  it('a low image rate does not change the distance', () => {
    const f = uniformField([2, 1, 0], vast, credit);
    const [a, b] = [new Swarm(f, 20, 4, seeded(9)), new Swarm(f, 20, 4, seeded(9))];
    for (let i = 0; i < 60; i++) a.step(1 / 60, 1e-5);
    for (let i = 0; i < 10; i++) b.step(1 / 10, 6e-5);
    for (let i = 0; i < 20; i++) expect(at(a, HEAD, i)[0]).toBeCloseTo(at(b, HEAD, i)[0], 1);
  });
  it('never drawn outside the field; those that leave start a new life', () => {
    const t = new Swarm(uniformField([50, 0, 0], box, credit), 200, 1, seeded(4));
    const first = [...Array(200).keys()].map((i) => lifeOf(at(t, HEAD, i)[3]));
    let wrong = 0;
    for (let i = 0; i < 100; i++) {
      t.step(0.05, 0.05);
      for (let k = 0; k < 200; k++) if (at(t, BIRTH, k)[3] > 0 && Math.abs(at(t, HEAD, k)[0]) > 100) wrong++;
    }
    expect(wrong).toBe(0);
    expect(first.every((l, i) => lifeOf(at(t, HEAD, i)[3]) !== l)).toBe(true);
  });
  it('stays fairly even: the number of particles says nothing', () => {
    const t = new Swarm(uniformField([4, 0, 0], box, credit), 8000, 4, seeded(5));
    for (let i = 0; i < 300; i++) t.step(0.1, 0.05);
    let west = 0;
    for (let i = 0; i < 8000; i++) if (at(t, HEAD, i)[0] < 0) west++;
    expect(west / 8000).toBeGreaterThan(0.4);
    expect(west / 8000).toBeLessThan(0.6);
  });
  it('a place without value has no particle', () => {
    const t = new Swarm({ ...uniformField([1, 0, 0], box, credit), sample: () => false }, 30, 4);
    t.step(0.1, 0.1);
    for (let i = 0; i < 30; i++) expect(at(t, BIRTH, i)[3]).toBe(0);
  });
});

describe('particles that follow ways', () => {
  const line = (length: number, more: Partial<Path> = {}): Path => ({ points: Float32Array.from([0, 0, 0, length / 2, 0, 0, length, 0, 0]), speed: 10, amount: 60, ...more });
  it('pass a point exactly as often as published', () => {
    const t = new Traffic([line(3000)], 8);
    let passed = 0;
    const before = Float32Array.from(Array(t.size).keys(), (i) => at(t, HEAD, i)[0]);
    for (let s = 0; s < 3600; s++) {
      t.step(1, 1);
      for (let i = 0; i < t.size; i++) { const x = at(t, HEAD, i)[0]; if (before[i] < 1000 && x >= 1000) passed++; before[i] = x; }
    }
    expect(Math.abs(passed - 60)).toBeLessThanOrEqual(1);
  });
  it('unknown or none: nothing at all', () => {
    expect(new Traffic([line(500, { amount: null }), line(500, { amount: 0 })], 8).size).toBe(0);
  });
  it('a speed for each point: the time spent is right', () => {
    const t = new Traffic([line(1000, { speed: Float32Array.from([5, 5, 5]), amount: 1 })], 8, 1, () => 0);
    for (let i = 0; i < 10; i++) t.step(8, 8);
    expect(at(t, HEAD, 0)[0]).toBeCloseTo(400, 0);
  });
  it('water: in proportion to the amount, about as many as wanted', () => {
    const paths = [line(1000, { amount: 10 }), line(1000, { amount: 30 })];
    const t = new Traffic(paths, 8, scaleFor({ paths }, 2000));
    expect(Math.abs(t.size - 2000)).toBeLessThan(10);
    const second = t.path.filter((p) => p === 1).length;
    expect(second / (t.size - second)).toBeCloseTo(3, 1);
    expect(scaleFor({ paths: [] }, 10)).toBe(0);
    expect(() => new Traffic(paths, 8, scaleFor({ paths }, 1e5))).toThrow();
  });
});

describe('air above the roofs', () => {
  const block = (x: number, y: number, size: number, top: number) => ({ rings: [[[x, y], [x + size, y], [x + size, y + size], [x, y + size]] as Pt[]], top });
  it('reads the roofs, a courtyard included', () => {
    const court: Pt[] = [[-20, -20], [20, -20], [20, 20], [-20, 20]];
    const s = skylineOf([{ rings: [[[-60, -60], [60, -60], [60, 60], [-60, 60]], court], top: 50 }], 100);
    const read = (x: number, y: number) => s.top[Math.floor((y + 100) / 4) * s.n + Math.floor((x + 100) / 4)];
    expect([read(-40, -40), read(0, 0), read(80, 0)]).toEqual([50, -Infinity, -Infinity]);
    expect(s.top.filter((v) => v === 50).length * 16).toBe(120 * 120 - 40 * 40);
  });
  it('a single tower does not lift the wind, it stands in it', () => {
    const s = skylineOf([block(-90, -90, 100, 30), block(50, 50, 16, 55)], 100);
    expect(roofLine(s)).toBe(30);
    const b = airAbove(s, 0);
    expect(b.min[2]).toBe(33);
    const f = windOver(s, b, [5, 0, 0], credit);
    expect([[56, 56, 40], [56, 56, 56], [-50, -50, 20]].map(([x, y, z]) => f.sample(x, y, z, out))).toEqual([false, true, false]);
    expect(airAbove(skylineOf([], 100), 12).min[2]).toBe(15);
  });
});

describe('which wind', () => {
  const seasons = emptySeasons();
  for (let i = 0; i < 60; i++) addHour(seasons, 1, 4, 225);
  for (let i = 0; i < 30; i++) addHour(seasons, 1, 2, 0);
  for (let i = 0; i < 10; i++) addHour(seasons, 1, 0, null);
  const winds = PARTS.map(() => ({ seasons, complete: 1 }));
  it('blows towards the other side', () => {
    expect(towards(0, 3)[1]).toBeCloseTo(-3); // from the north: to the south
    expect(towards(12, 3)[0]).toBeCloseTo(3); // from the west: to the east
  });
  it('the most frequent first; an incomplete file is refused', () => {
    const r = roseFor(winds, 'tout', 0)!;
    expect(ranked(r)).toEqual([10, 0]);
    expect(r.sectors[10].meanMs).toBeCloseTo(4);
    expect(roseFor(winds, 'tout', 2)).toBeNull();
    expect(roseFor(winds.map((w) => ({ ...w, complete: 0.5 })), 'tout', 0)).toBeNull();
  });
  it('each direction in turn, as long as it blows, calm included', () => {
    const r = roseFor(winds, 'tout', 0)!;
    const time = new Map<number | null, number>();
    for (let s = 0; s < ROUND; s += 0.01) time.set(turnAt(r, s), (time.get(turnAt(r, s)) ?? 0) + 0.01);
    expect(time.get(10)! / ROUND).toBeCloseTo(0.6, 2);
    expect(time.get(0)! / ROUND).toBeCloseTo(0.3, 2);
    expect(time.get(null)! / ROUND).toBeCloseTo(0.1, 2);
  });
  it('the classes are those of the wind rose', () => {
    expect([0.4, 1, 2.9, 3, 5, 8, 20].map(classOf)).toEqual([0, 0, 0, 1, 2, 3, 3]);
  });
});

describe('vehicles', () => {
  const route = (name: string, more: Partial<Route> = {}): Route => ({ key: name, mode: 'metro', name, color: '#123456', ids: [name], night: false, stops: true, pieces: [[[-300, 0], [300, 0]]], ...more });
  const flat = (n: number) => Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i + 4, n]));
  const freq: Frequency = { service: { year: '2025', day: {}, sunday: {}, wait: { A: 5, B: 10 } }, hours: { line: { A: flat(24), B: { ...flat(12), 27: 0 } }, zone: {} } };
  it('both ways, at the published frequency; an unknown one is named and never animated', () => {
    const r = vehiclePaths([route('A'), route('C'), route('N', { night: true }), route('P', { stops: false })], freq, null, 200, () => 30, true);
    expect(r.paths.map((p) => p.amount)).toEqual([12, 12]);
    expect(r.silent).toEqual(['C']);
    const [a, b] = r.paths.map((p) => p.points);
    expect(a[a.length - 3] - a[0]).toBeGreaterThan(350);
    expect(b[b.length - 3] - b[0]).toBeLessThan(-350);
    // On the right of its way: south when going east.
    expect(a[1]).toBeCloseTo(-2.5);
    expect(b[1]).toBeCloseTo(2.5);
    expect(Math.max(...a.filter((_, i) => i % 3 === 0))).toBeLessThanOrEqual(200);
    expect(r.paths.every((p) => p.speed === SPEED)).toBe(true);
  });
  it('none at the hour when the line does not run; buses only when wanted', () => {
    expect(vehiclePaths([route('B')], freq, 27, 200, () => 0, true).paths).toEqual([]);
    expect(vehiclePaths([route('B', { mode: 'bus' })], freq, null, 200, () => 0, false).paths).toEqual([]);
  });
  it('cut at the edge, pushed aside, laid on the ground that is known', () => {
    expect(within([[0, 0], [10, 0], [30, 0], [10, 1], [0, 1]], 20)).toEqual([[[0, 0], [10, 0]], [[10, 1], [0, 1]]]);
    expect(aside([[0, 0], [0, 10]], 2)).toEqual([[2, 0], [2, 10]]);
    const g = (z: number, half: number) => ({ z: new Float32Array(4).fill(z), n: 2, half, source: '' });
    const lift = lifter(g(10, 100), g(20, 700), 5);
    expect([lift([0, 0]), lift([300, 0]), lifter(null, null, 5)([0, 0])]).toEqual([10, 20, 5]);
  });
});

describe('still arrows', () => {
  const FAR = paceAt(1000);
  it('one each 40 m, as long as the way done in the seconds said', () => {
    const list = fieldArrows(uniformField([0, -5, 0], box, credit), FAR);
    expect(list.length).toBe(25);
    expect(list[0]).toMatchObject({ long: 25, speed: 5 });
    expect(list[0].way[1]).toBe(-1);
    expect(fieldArrows(uniformField([0, 0, 0], box, credit), FAR)).toEqual([]);
    expect(paceAt(60).seconds).toBeLessThan(FAR.seconds);
    // Above a ground that climbs.
    expect(fieldArrows(uniformField([1, 0, 0], box, credit), FAR, 2, (x) => x / 10 + 20)[0].at[2]).toBeCloseTo(14);
  });
  it('along the ways, only where something passes', () => {
    const p: Path = { points: Float32Array.from([0, 0, 0, 100, 0, 0, 200, 0, 0]), speed: 1, amount: 3 };
    expect(pathArrows([p, { ...p, amount: null }], 50).map((a) => a.at[0])).toEqual([25, 75, 125, 175]);
  });
  it('point the right way in the scene, face up', () => {
    const g = arrowMesh(fieldArrows(uniformField([0, 5, 0], box, credit), FAR), -9, 'light');
    const e = (g.children[1] as unknown as { instanceMatrix: { array: Float32Array } }).instanceMatrix.array;
    expect(e[2]).toBeCloseTo(-25); // north is −z
    expect(e[5]).toBeCloseTo(1);
    expect(e[13]).toBeCloseTo(10); // altitude 1, drawn from −9
    dropArrows(g);
  });
});
