import { describe, it, expect } from 'vitest';
import { makeFrame, polygons, signedArea, type Pt } from './frame';
import { edge, isValid, moveWall, setWallLength, startOutline, stepWall } from './shape';
import { createModel, footprintOf, oneBlock, testLevels, upgrade, type Project } from './model';
import { parisTime, sunPosition, sunVector } from './sunpos';
import { groundAt } from './site3d';
import { pathsArea } from './shape';
import { haversineM } from '../data/geometry';

const rect = (w: number, h: number): Pt[] => [[0, 0], [w, 0], [w, h], [0, h]];
const project = ({ outline = rect(10, 8), ...p }: Partial<Project> & { outline?: Pt[] } = {}): Project => ({ blocks: oneBlock(outline, 4, 3), baseZ: 35, testRule: false, testSides: [], ...p });

describe('local frame', () => {
  it('gives true metres and round-trips', () => {
    const f = makeFrame(2.379, 48.859);
    const p = f.toLonLat([100, -50]);
    const q = f.toLocal(p);
    expect(q[0]).toBeCloseTo(100, 6);
    expect(q[1]).toBeCloseTo(-50, 6);
    // Reference: 1° of longitude at 48.859° N on GRS80 = 73 351 m; of latitude = 111 206 m.
    expect(f.toLocal([3.379, 48.859])[0] / 73351).toBeCloseTo(1, 3);
    expect(f.toLocal([2.379, 49.859])[1] / 111206).toBeCloseTo(1, 3);
    expect(haversineM(2.379, 48.859, p[0], p[1])).toBeCloseTo(Math.hypot(100, 50), 0);
  });
});

describe('buildings', () => {
  it('keeps courtyards, opposite in direction to the outer walls', () => {
    const f = makeFrame(0, 0);
    const q = (a: number, b: number) => [[a, a], [b, a], [b, b], [a, b], [a, a]].map((p) => f.toLonLat(p as Pt));
    const [p] = polygons({ type: 'Polygon', coordinates: [q(0, 20), q(5, 10)] } as never, f);
    expect(signedArea(p.ring)).toBeCloseTo(400, 6);
    expect(p.holes.map(signedArea)).toEqual([expect.closeTo(-25, 6)]);
  });
});

describe('walls', () => {
  it('typing 12.00 m gives exactly 12.00 m', () => {
    const r = setWallLength(rect(10, 8), 0, 12)!;
    expect(edge(r, 0).len).toBeCloseTo(12, 9);
    expect(signedArea(r)).toBeCloseTo(96, 9);
  });
  it('also on a skewed plot', () => {
    const r: Pt[] = [[0, 0], [10, 1], [12, 9], [-1, 7]];
    for (let i = 0; i < 4; i++) expect(edge(setWallLength(r, i, 9.5)!, i).len).toBeCloseTo(9.5, 9);
  });
  it('a step makes an L whose walls all still move', () => {
    for (let i = 0; i < 4; i++) {
      const l = stepWall(rect(10, 8), i)!;
      expect(l).toHaveLength(6);
      expect(signedArea(l)).toBeCloseTo(80 - 2 * (i % 2 ? 4 : 5), 9);
      for (let k = 0; k < 6; k++) expect(moveWall(l, k, 0.5)).not.toBeNull();
    }
    expect(stepWall(rect(10, 2), 0)).toBeNull();
  });
  it('refuses impossible edits', () => {
    expect(moveWall(rect(10, 8), 0, -8)).toBeNull();
    expect(moveWall(rect(10, 8), 0, -20)).toBeNull();
    expect(setWallLength(rect(10, 8), 0, 0)).toBeNull();
  });
  it('starts inside the parcel, even an L-shaped one', () => {
    const l: Pt[] = [[0, 0], [30, 0], [30, 8], [8, 8], [8, 25], [0, 25]];
    const r = startOutline(l);
    expect(isValid(r)).toBe(true);
    expect(signedArea(r)).toBeLessThan(signedArea(l));
  });
});

describe('model', () => {
  it('100 random edits then 100 undos give back the start', () => {
    const m = createModel(project());
    const start = m.project;
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let done = 0;
    while (done < 100) {
      const next = moveWall(m.project.blocks[0].outline, Math.floor(rnd() * 4), rnd() * 4 - 1.8);
      if (!next) continue;
      m.edit({ blocks: oneBlock(next, 4, 3) });
      done++;
      expect(isValid(m.project.blocks[0].outline)).toBe(true);
    }
    for (let i = 0; i < 100; i++) m.undo();
    expect(m.project).toBe(start);
    expect(m.canUndo()).toBe(false);
  });
  it('opens a drawing saved before volumes could be stacked', () => {
    const old = { outline: rect(10, 8), levels: 5, floorH: 2.8, baseZ: 35, testRule: false, testSides: [] };
    expect(upgrade(old)).toEqual({ ...project(), blocks: oneBlock(rect(10, 8), 5, 2.8) });
  });
  it('forgets a picked volume that an undo removes', () => {
    const m = createModel(project());
    m.edit({ blocks: [...m.project.blocks, { ...m.project.blocks[0], id: 2 }] });
    m.select({ block: 2, ring: 0, wall: 1 });
    m.undo();
    expect(m.selected).toBeNull();
  });
  it('says that a first drag can be undone', () => {
    const m = createModel(project());
    let undoable = false;
    m.subscribe(() => { undoable = m.canUndo(); });
    m.drag({ baseZ: 12 });
    m.endDrag();
    expect(undoable).toBe(true);
  });

  it('a whole drag is one undo step', () => {
    const m = createModel(project());
    for (let d = 1; d <= 5; d++) m.drag({ blocks: oneBlock(moveWall(rect(10, 8), 0, d)!, 4, 3) });
    m.endDrag();
    expect(footprintOf(m.project)).toBeCloseTo(130, 9);
    m.undo();
    expect(footprintOf(m.project)).toBeCloseTo(80, 9);
  });
});

describe('test case L ≥ H/2, min 3 m', () => {
  const parcel = rect(15, 40);
  it('15 × 40 m plot, two long sides, four 3 m levels: widths 9, 9, 6, 3 m', () => {
    const lv = testLevels(project({ outline: parcel, testRule: true, testSides: [1, 3] }), parcel);
    const areas = lv.map((l) => pathsArea(l.region));
    expect(areas.map((a) => a / 40)).toEqual([9, 9, 6, 3].map((w) => expect.closeTo(w, 2)));
    expect(areas.reduce((a, b) => a + b, 0)).toBeCloseTo(1080, 0);
    expect(lv[3].excess).toBeCloseTo(600 - 120, 0);
  });
  it('no side chosen or rule off: no limit is shown', () => {
    expect(testLevels(project({ testRule: true }), parcel)).toEqual([]);
    expect(testLevels(project({ testSides: [1] }), parcel)).toEqual([]);
  });
});

describe('sun', () => {
  it('matches the geometry of solstices and equinox in Paris', () => {
    const noon = (day: string) => {
      let best = { azimuthDeg: 0, altitudeDeg: -90 };
      for (let m = 600; m < 900; m++) {
        const s = sunPosition(parisTime(day, m), 2.35, 48.85);
        if (s.altitudeDeg > best.altitudeDeg) best = s;
      }
      return best;
    };
    expect(noon('2026-06-21').altitudeDeg).toBeCloseTo(90 - 48.85 + 23.44, 1);
    expect(noon('2026-12-21').altitudeDeg).toBeCloseTo(90 - 48.85 - 23.44, 1);
    expect(Math.abs(noon('2026-06-21').azimuthDeg - 180)).toBeLessThan(0.5);
  });
  it('is in the east in the morning, and points up', () => {
    const s = sunPosition(parisTime('2026-06-21', 9 * 60), 2.35, 48.85);
    expect(s.azimuthDeg).toBeGreaterThan(60);
    expect(s.azimuthDeg).toBeLessThan(110);
    const v = sunVector(s);
    expect(v[0]).toBeGreaterThan(0);
    expect(Math.hypot(...v)).toBeCloseTo(1, 9);
  });
  it('agrees with NASA JPL Horizons within 0.02°', () => {
    for (const [d, az, alt] of [['2026-03-20T09:00:00Z', 127.4998, 27.8991], ['2026-06-21T06:00:00Z', 75.4082, 18.6378], ['2026-12-21T14:00:00Z', 210.5594, 11.9945]] as const) {
      const s = sunPosition(new Date(d), 2.35, 48.85);
      expect(Math.abs(s.azimuthDeg - az)).toBeLessThan(0.02);
      expect(Math.abs(s.altitudeDeg - alt)).toBeLessThan(0.02);
    }
  });
  it('converts Paris time, winter and summer', () => {
    expect(parisTime('2026-01-15', 720).toISOString()).toBe('2026-01-15T11:00:00.000Z');
    expect(parisTime('2026-07-15', 720).toISOString()).toBe('2026-07-15T10:00:00.000Z');
  });
});

describe('ground', () => {
  it('interpolates, north row first', () => {
    const g = { z: new Float32Array([10, 10, 20, 20]), n: 2, half: 10, source: '' };
    expect(groundAt(g, [0, 10])).toBeCloseTo(10, 1);
    expect(groundAt(g, [0, 0])).toBeCloseTo(15, 5);
  });
});
