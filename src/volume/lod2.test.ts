import { describe, expect, it } from 'vitest';
import type { Pt } from './frame';
import { LEAST_STEP, materialOf, planArea, reconstruct, roofLines, roofMesh, sliceRoof, type Footprint, type Heights, type Roof } from './lod2';
import type { Ground } from './site3d';

const N = 160;
const HALF = 40;
const G = 30;
const ground: Ground = { z: new Float32Array(4).fill(G), n: 2, half: HALF, source: '' };

/** Same noise at every run. */
function noise(seed = 7): () => number {
  let s = seed;
  const u = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
}

/** Heights of a building turned by `turn` degrees: `roof` gives metres above the ground, in the building's own axes. */
function scene(w: number, d: number, roof: (x: number, y: number) => number, { turn = 20, sigma = 0.05, seed = 7, shift = [0, 0] as Pt, extra = (_x: number, _y: number): number => 0 } = {}) {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  const rnd = noise(seed);
  const z = new Float32Array(N * N);
  for (let i = 0; i < z.length; i++) {
    const X = -HALF + ((i % N) + 0.5) * 0.5 - shift[0];
    const Y = HALF - (Math.floor(i / N) + 0.5) * 0.5 - shift[1];
    const [x, y] = [X * c + Y * s, -X * s + Y * c];
    const on = Math.abs(x) < w / 2 && Math.abs(y) < d / 2;
    z[i] = G + (on ? roof(x, y) + extra(x, y) : 0) + sigma * rnd();
  }
  const ring = ([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]] as Pt[]).map(([x, y]): Pt => [x * c - y * s + shift[0], x * s + y * c + shift[1]]);
  const b: Footprint = { id: 'b', ring, holes: [], height: 9, groundZ: G, roofCode: '30' };
  const field: Heights = { z, n: N, half: HALF };
  return { b, field, roof: reconstruct(b, field, ground) };
}

/** Every side of every triangle is met by its opposite. */
function openSides(roof: Roof): number {
  const { roof: r, walls } = roofMesh([roof], 0, 1, true);
  const p = [...r, ...walls];
  const at = (i: number) => p.slice(3 * i, 3 * i + 3).map((v) => v.toFixed(4)).join();
  const count = new Map<string, number>();
  for (let t = 0; t < p.length / 9; t++) for (let e = 0; e < 3; e++) {
    const [a, b] = [at(3 * t + e), at(3 * t + ((e + 1) % 3))];
    count.set(`${a}|${b}`, (count.get(`${a}|${b}`) ?? 0) + 1);
    count.set(`${b}|${a}`, (count.get(`${b}|${a}`) ?? 0) - 1);
  }
  return [...count.values()].filter((v) => v !== 0).length;
}

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
const gable = (_x: number, y: number) => 6 + (5 - Math.abs(y)) * tan(35);
const kinds = (r: Roof) => new Set(roofLines(r).map((l) => l.kind));

describe('roofs from heights', () => {
  it('finds a gable: two planes, a level ridge, measured slopes and heights', () => {
    const { roof } = scene(16, 10, gable);
    expect(roof).toMatchObject({ kind: 'deux-pans', method: 'plans', material: 'zinc ou aluminium' });
    expect(roof.faces).toHaveLength(2);
    for (const f of roof.faces) {
      expect(Math.abs(f.slope - 35)).toBeLessThan(1);
      expect(f.area).toBeCloseTo((16 * 5) / Math.cos((35 * Math.PI) / 180), -0.5);
    }
    expect(Math.abs(roof.ridge! - (G + 6 + 5 * tan(35)))).toBeLessThan(0.15);
    expect(Math.abs(roof.gutter! - (G + 6))).toBeLessThan(0.2);
    expect(roof.rmse!).toBeLessThan(0.12);
    expect(roof.coverage).toBeGreaterThan(0.97);
    const ridge = roofLines(roof).filter((l) => l.kind === 'faitage');
    expect(ridge.reduce((s, l) => s + Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]), 0)).toBeCloseTo(16, 0);
    // The long sides look 20° off north and south.
    expect(roof.faces.map((f) => f.azimuth!).sort((a, b) => a - b).map((a) => Math.round(a))).toEqual([160, 340]);
  });

  it('is not misled by chimneys and dormers', () => {
    const { roof } = scene(16, 10, gable, { extra: (x, y) => (Math.abs(x - 4) < 0.6 && Math.abs(y) < 0.6 ? 1.8 : Math.abs(x + 3) < 0.7 && Math.abs(y + 3) < 0.7 ? 1 : 0) });
    expect(roof.kind).toBe('deux-pans');
    expect(roof.faces).toHaveLength(2);
  });

  it('finds a hip roof with its four hips', () => {
    const { roof } = scene(18, 10, (x, y) => 6 + Math.min(5 - Math.abs(y), 9 - Math.abs(x)) * tan(35));
    expect(roof.kind).toBe('croupe');
    expect(roof.faces).toHaveLength(4);
    expect(kinds(roof)).toEqual(new Set(['faitage', 'aretier', 'egout']));
  });

  it('finds a shed roof and a flat one', () => {
    const shed = scene(12, 8, (_x, y) => 5 + (y + 4) * tan(15)).roof;
    expect(shed.kind).toBe('monopente');
    expect(Math.abs(shed.faces[0].slope - 15)).toBeLessThan(1);
    const flat = scene(12, 8, () => 9).roof;
    expect(flat.kind).toBe('plat');
    expect(flat.faces[0].azimuth).toBeNull();
    expect(flat.ridge!).toBeCloseTo(G + 9, 1);
  });

  it('finds the setback of a flat roof', () => {
    const { roof } = scene(20, 12, (x) => (x < 2 ? 12 : 9));
    expect(roof.kind).toBe('plat');
    expect(roof.faces).toHaveLength(2);
    expect(kinds(roof).has('rupture')).toBe(true);
    expect(Math.max(...roof.faces.map(planArea))).toBeCloseTo(12 * 12, -1);
  });

  it('finds the steep lower slope of a mansard, narrow as it is', () => {
    const { roof } = scene(20, 13, mansard);
    expect(roof.kind).toBe('mansarde');
    expect(roof.faces.filter((f) => f.slope > 50)).toHaveLength(2);
    expect(kinds(roof).has('brisure')).toBe(true);
    expect(Math.abs(roof.gutter! - (G + 15))).toBeLessThan(0.7);
  });

  it('leaves out a courtyard the outline does not show', () => {
    const { roof } = scene(24, 20, (x, y) => (Math.abs(x) < 4 && Math.abs(y) < 4 ? 0 : 10));
    expect(Math.abs(roof.open - 64)).toBeLessThan(10);
    expect(roof.faces.reduce((s, f) => s + planArea(f), 0)).toBeCloseTo(480 - roof.open, -0.5);
    expect(openSides(roof)).toBe(0);
  });
});

const mansard = (_x: number, y: number) => { const e = 6.5 - Math.abs(y); return e < 1.8 ? 15 + e * tan(62) : 15 + 1.8 * tan(62) + (e - 1.8) * tan(15); };
/** Two wings of different heights. */
const wings = (x: number, y: number) => (y > 0 ? 7 + (4 - Math.abs(y - 4)) * tan(30) : x < 0 ? 5 + (5 - Math.abs(x + 5)) * tan(30) : 3);

describe('the simplest roof that explains the heights', () => {
  it('stays the same when the grid moves by half a cell, or with other noise', () => {
    const shapes: [string, number, number, (x: number, y: number) => number][] = [
      ['gable', 16, 10, gable], ['hip', 18, 10, (x, y) => 6 + Math.min(5 - Math.abs(y), 9 - Math.abs(x)) * tan(35)],
      ['shed', 12, 8, (_x, y) => 5 + (y + 4) * tan(15)], ['setback', 20, 12, (x) => (x < 2 ? 12 : 9)], ['mansard', 20, 13, mansard], ['wings', 20, 16, wings],
    ];
    for (const [name, w, d, f] of shapes) {
      const first = scene(w, d, f).roof;
      for (const o of [{ shift: [0.25, 0] as Pt }, { shift: [0, 0.25] as Pt }, { shift: [0.25, 0.25] as Pt }, { seed: 11 }, { seed: 99, shift: [0.13, 0.4] as Pt }, { turn: 23 }]) {
        const again = scene(w, d, f, o).roof;
        expect([name, again.kind, again.faces.length]).toEqual([name, first.kind, first.faces.length]);
        expect(Math.abs(again.ridge! - first.ridge!)).toBeLessThan(0.3);
      }
    }
  });

  it('draws no step too low to be one, and no face narrower than two metres', () => {
    // A ledge of 40 cm and a strip of 1 m: relief the survey shows, but no architect would draw.
    const { roof } = scene(20, 12, (x, y) => (x < 0 ? 9 : 9.4) + (Math.abs(y - 2) < 0.5 ? 1 : 0));
    expect(roof.faces).toHaveLength(1);
    // Every step drawn between two faces is a real one.
    for (const { faces } of [scene(20, 16, wings).roof, scene(20, 12, (x) => (x < 2 ? 12 : 9)).roof]) {
      const zs = new Map<string, number[]>();
      for (const f of faces) for (const p of f.ring) { const k = `${p[0]} ${p[1]}`; zs.set(k, [...(zs.get(k) ?? []), p[2]]); }
      const steps = [...zs.values()].map((l) => Math.max(...l) - Math.min(...l)).filter((v) => v > 0.02);
      expect(Math.max(...steps)).toBeGreaterThan(LEAST_STEP);
    }
  });

  it('draws the small hips of a house, less steep than its sides, with chimneys on them', () => {
    const { roof } = scene(13, 9, (x, y) => 5 + Math.min((4.5 - Math.abs(y)) * tan(48), 1.5 + (6.5 - Math.abs(x)) * tan(35)), { extra: (x, y) => (Math.abs(x - 5.2) < 0.5 && Math.abs(y) < 0.5 ? 1.5 : 0) });
    // Two hips: a plain gable would stand over two metres too high at both ends.
    expect(roof.faces.filter((f) => Math.abs(((f.azimuth! + 20) % 180) - 90) < 12).length).toBe(2);
    expect(roof.coverage).toBeGreaterThan(0.85);
  });

  it('cuts a lower wing square to the walls', () => {
    const { roof } = scene(14, 10, (x, y) => (x > 1 && y < -1 ? 4 : 5 + (5 - Math.abs(y)) * tan(30)));
    const low = roof.faces.filter((f) => f.slope === 0);
    expect(low).toHaveLength(1);
    // Every side of it runs along one of the two directions of the walls, 20° off the axes.
    low[0].ring.forEach((a, i, l) => {
      const b = l[(i + 1) % l.length];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) return;
      const turn = (((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI - 20) % 90 + 90) % 90;
      expect(Math.min(turn, 90 - turn)).toBeLessThan(2);
    });
  });

  it('never leaves a corner far above everything measured around it', () => {
    const shapes = [gable, wings, mansard, (x: number, y: number) => 6 + Math.min(5 - Math.abs(y), 8 - Math.abs(x)) * tan(40)];
    for (const f of shapes) for (const seed of [3, 5]) {
      const { roof, field } = scene(16, 10, f, { seed });
      const top = Math.max(...field.z);
      for (const q of roof.faces) for (const p of q.ring) expect(p[2]).toBeLessThan(top + 0.6);
    }
  });

  it('keeps both steep sides of a narrow top: no upright wall on the street', () => {
    // As measured across rue Sedaine (Paris 11e): about 61° over 7 m on both sides, a top two or three metres wide.
    const { roof } = scene(30, 11, (_x, y) => 17 + Math.min(7.2, (5.5 - Math.abs(y)) * tan(61)));
    expect(roof.kind).not.toBe('plat');
    expect(roof.faces.filter((f) => f.slope > 55)).toHaveLength(2);
    expect(Math.abs(roof.gutter! - (G + 17))).toBeLessThan(0.7);
    expect(Math.abs(roof.ridge! - (G + 24.2))).toBeLessThan(0.4);
  });

  it('does not draw a mansard gutter it cannot see: null, and a note', () => {
    // The steep slope stands behind a terrace all round: it never reaches the façade.
    const { roof } = scene(26, 20, (x, y) => { const e = Math.min(10 - Math.abs(y), 13 - Math.abs(x)); return e < 3 ? 12 : Math.min(16, 12 + (e - 3) * tan(60)); });
    if (roof.kind === 'mansarde') { expect(roof.gutter).toBeNull(); expect(roof.note).toContain('égout'); }
    expect(roof.ridge!).toBeCloseTo(G + 16, 0);
  });
});

describe('the same building seen from another parcel', () => {
  /** Four wings around a courtyard, 44 m wide, and simpler ones; heights on one grid fixed to the ground, as IGN stores them. */
  const four = (x: number, y: number) => { const e = 22 - Math.max(Math.abs(x), Math.abs(y)); return e > 9 ? 0 : 15 + Math.min(e, 9 - e) * tan(40); };
  const rect = (w: number, d: number): Pt[] => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  const shapes: [string, Pt[], Pt[][], (x: number, y: number) => number][] = [
    ['gable', rect(16, 10), [], gable], ['mansard', rect(20, 13), [], mansard], ['two wings', rect(20, 16), [], wings], ['four wings', rect(44, 44), [[...rect(26, 26)].reverse()], four],
  ];
  const M = 240;
  /** `centre`: where the parcel is. `doubled`: heights read again on the parcel's own grid, nearest cell, as the service does. */
  const seen = ([, ring, holes, f]: (typeof shapes)[number], centre: Pt, doubled: boolean, turn = 0.35, hair = 1e-12): Roof => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const rnd = noise(5);
    const world = Float32Array.from({ length: M * M }, (_, i) => {
      const [X, Y] = [-60 + ((i % M) + 0.5) * 0.5, 60 - (Math.floor(i / M) + 0.5) * 0.5];
      const [x, y] = [X * c + Y * s, Y * c - X * s];
      const on = Math.abs(x) < ring[1][0] && Math.abs(y) < ring[2][1];
      return G + (on ? f(x, y) : 0) + 0.05 * rnd();
    });
    const z = new Float32Array(N * N);
    for (let i = 0; i < z.length; i++) {
      const [X, Y] = [-HALF + ((i % N) + 0.5) * 0.5 + centre[0], HALF - (Math.floor(i / N) + 0.5) * 0.5 + centre[1]];
      z[i] = world[Math.floor((60 - Y) * 2) * M + Math.floor((X + 60) * 2)];
    }
    if (!doubled) expect(centre.every((v) => Number.isInteger(v * 2))).toBe(true);
    // Another parcel, another projection: a hair of difference in every corner.
    const lay = (r: Pt[]) => r.map(([x, y]): Pt => [x * c - y * s - centre[0] + hair * x, x * s + y * c - centre[1] + hair * x]);
    const roof = reconstruct({ id: 'b', ring: lay(ring), holes: holes.map(lay), height: 9, groundZ: G, roofCode: null }, { z, n: N, half: HALF }, ground);
    const back = (r: [number, number, number][]) => r.map(([x, y, h]): [number, number, number] => [x + centre[0], y + centre[1], h]);
    return { ...roof, faces: roof.faces.map((q) => ({ ...q, ring: back(q.ring), ...(q.holes ? { holes: q.holes.map(back) } : {}) })) };
  };
  const inside = (x: number, y: number, r: [number, number, number][]) => r.reduce((o, a, i) => { const b = r[(i + r.length - 1) % r.length]; return a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !o : o; }, false);
  const heightAt = (roof: Roof, x: number, y: number): number => {
    const q = roof.faces.find((o) => inside(x, y, o.ring) && !(o.holes ?? []).some((h) => inside(x, y, h)));
    if (!q) return -99;
    const [g, a] = [tan(q.slope), ((q.azimuth ?? 0) * Math.PI) / 180];
    const at = q.ring.map((p) => p[2] + g * (Math.sin(a) * p[0] + Math.cos(a) * p[1])).sort((p, o) => p - o);
    return at[at.length >> 1] - g * (Math.sin(a) * x + Math.cos(a) * y);
  };
  /** Share of the roof more than half a metre higher or lower than in the other. */
  const moved = (p: Roof, q: Roof): number => {
    let [n, far] = [0, 0];
    for (let x = -31.3; x < 32; x++) for (let y = -31.3; y < 32; y++) {
      const [u, v] = [heightAt(p, x, y), heightAt(q, x, y)];
      if (u === -99 && v === -99) continue;
      n++;
      if (Math.abs(u - v) > 0.5) far++;
    }
    return far / n;
  };

  it('has the very same roof when the grid is fixed to the ground: no corner moves by a centimetre', () => {
    for (const shape of shapes) {
      const first = seen(shape, [0, 0], false);
      for (const centre of [[0.5, 0], [-1, 1.5], [2, -2.5], [0, 4], [-4, 0.5]] as Pt[]) {
        const again = seen(shape, centre, false);
        expect([shape[0], again.kind, again.faces.map((f) => f.ring.length)]).toEqual([shape[0], first.kind, first.faces.map((f) => f.ring.length)]);
        again.faces.forEach((f, i) => f.ring.forEach((p, k) => p.forEach((v, j) => expect(Math.abs(v - first.faces[i].ring[k][j])).toBeLessThan(0.01))));
      }
    }
  });

  it('does not hang on the last digit of a corner, even with walls due north', () => {
    for (const shape of shapes) {
      const [p, q] = [seen(shape, [0, 0], false, 0, 1e-12), seen(shape, [0, 0], false, 0, -1e-12)];
      expect(q.faces, shape[0]).toEqual(p.faces);
    }
  });

  it('keeps its shape when the heights are read on the parcel’s own grid: at most 5 % of the roof moves by half a metre', () => {
    for (const shape of shapes) {
      const first = seen(shape, [0, 0], true);
      for (const centre of [[0.25, 0], [-0.35, 0.35], [0.6, -0.8], [2.4, -1.7], [0, 4]] as Pt[]) {
        const share = moved(first, seen(shape, centre, true));
        expect(share, `${shape[0]} ${centre.join()}`).toBeLessThan(0.05);
      }
    }
  });
});

describe('what is not known stays a block, and says so', () => {
  it('without heights', () => {
    const { b } = scene(12, 8, () => 9);
    const r = reconstruct(b, null, ground);
    expect(r).toMatchObject({ kind: 'inconnu', method: 'bloc', rmse: null, gutter: null, ridge: null });
    expect(r.note).not.toBe('');
    expect(r.faces[0].ring.every((p) => p[2] === G + 9)).toBe(true);
  });

  it('under trees, or gone', () => {
    const rnd = noise(3);
    const tree = scene(12, 8, () => 8 + 2.5 * rnd()).roof;
    expect(tree.kind).toBe('inconnu');
    expect(tree.method).toBe('bloc');
    expect(scene(12, 8, () => 0).roof.method).toBe('bloc');
  });

  it('never keeps a blade: a small thing rising more than it is wide', () => {
    const { roof } = scene(4, 4, (x) => 4 + (x + 2) * tan(58));
    expect(roof.kind).toBe('inconnu');
    expect(roof.faces.every((f) => f.slope === 0)).toBe(true);
  });

  it('gives a material only when it was declared', () => {
    expect(materialOf('10')).toBe('tuiles');
    expect(materialOf('23')).toBe('ardoises et zinc ou aluminium');
    for (const c of ['00', '', null, undefined]) expect(materialOf(c)).toBeNull();
  });
});

describe('drawing a roof', () => {
  const roofs = {
    gable: scene(16, 10, gable).roof,
    // An L: two ridges and a valley, one wing lower.
    wings: scene(20, 16, wings).roof,
    set: scene(20, 12, (x) => (x < 2 ? 12 : 9)).roof,
  };

  it('closes every volume: no gap, no doubled wall', () => {
    for (const r of Object.values(roofs)) expect(openSides(r)).toBe(0);
  });

  it('turns every roof triangle to the sky', () => {
    const { roof } = roofMesh(Object.values(roofs), 0);
    for (let i = 0; i < roof.length; i += 9) {
      const [ax, , az, bx, , bz, cx, , cz] = roof.slice(i, i + 9);
      expect((bz - az) * (cx - ax) - (bx - ax) * (cz - az)).toBeGreaterThan(-1e-6);
    }
  });

  it('cuts it along a line: eave, ridge, eave, without a hole', () => {
    const t = (20 * Math.PI) / 180;
    const across: Pt = [-Math.sin(t), Math.cos(t)];
    const s = sliceRoof(roofs.gable, { a: [across[0] * -20, across[1] * -20], b: [across[0] * 20, across[1] * 20] });
    expect(s).toHaveLength(2);
    expect(s[0].from).toBeCloseTo(15, 1);
    expect(s[1].to).toBeCloseTo(25, 1);
    expect(s[0].to).toBeCloseTo(s[1].from, 5);
    expect(s[0].zb).toBeCloseTo(s[1].za, 5);
    expect(s[0].zb).toBeCloseTo(roofs.gable.ridge!, 1);
    expect(s[0].za).toBeLessThan(s[0].zb);
  });
});
