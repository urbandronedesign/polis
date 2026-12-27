import { createRequire } from 'node:module';
import type { RhinoModule } from 'rhino3dm';
import { beforeAll, describe, expect, it } from 'vitest';
import { placing } from '../dxf/lambert';
import { makeFrame, type Pt } from '../volume/frame';
import type { Ground } from '../volume/site3d';
import { bake, boxOf } from './bake';
import { imageSize, MAX_PIXELS, readGltf } from './gltf';
import { finish } from './job';
import { createModel } from './model';
import { readObj } from './obj';
import { hull } from './outline';
import { firstPlace, lowestGround, readPlacement, type Placement } from './placement';
import { BadModel, type Raw } from './raw';
import { read3dm, splits } from './rhino';

const FACES = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
type Box6 = [number, number, number, number, number, number];
const corners = ([x0, y0, z0, x1, y1, z1]: Box6) => [z0, z1].flatMap((z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
const solid = (b: Box6, matrix: number[] | null = null, colour = 0xffffff): Raw['parts'][number] => ({
  position: Float64Array.from(corners(b).flat()), index: Uint32Array.from(FACES.flatMap(([a, q, c, d]) => [a, q, c, a, c, d])), normal: null, matrix, colour, opacity: 1,
});
const raw = (...parts: Raw['parts']): Raw => ({ parts, unit: 1, up: 'z', notes: [] });
const place = (more: Partial<Placement> = {}): Placement => ({ at: [0, 0], from: 'projet', up: 0, turn: 0, unit: 1, scale: 1, axis: 'z', card: false, bare: false, visible: true, ...more });
const flat = { datum: 30, baseZ: 32, ground: null };
const model = (r: Raw, p: Placement, levels: { datum: number; baseZ: number; ground: Ground | null } = flat) => createModel('a', 'a', bake(r), p, () => levels).model;
const near = (a: number[], b: number[], digits = 3) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], digits));
const extent = (r: Pt[]) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
const area = (r: Pt[]) => r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2;

describe('placing a model', () => {
  const frame = makeFrame(2.35, 48.85);
  const parcel: Pt[] = [[-12, -9], [12, -9], [12, 9], [-12, 9]];
  const put = placing(frame);
  /** A 10 × 8 × 9 m building standing 3 m east and 2 m north of the parcel's centre, as the DXF's user draws it. */
  const drawn = (dx: number, dy: number, dz: number, k = 1) => {
    const [x, y] = put.place([3, 2]);
    return boxOf(bake(raw(solid([(x + dx - 5) * k, (y + dy - 4) * k, dz * k, (x + dx + 5) * k, (y + dy + 4) * k, (dz + 9) * k]))), 'z');
  };
  it('recognises the axes of our DXF export, and turns grid north to true north', () => {
    const p = firstPlace(drawn(0, 0, -3), 1, frame, parcel, 35);
    expect(p.fit).toBe('polis');
    near(p.at, [3, 2]);
    expect(p.turn).toBeCloseTo(-put.convergence, 9);
    expect([p.from, p.up]).toEqual(['projet', -3]);
  });
  it('recognises Lambert-93 to the centimetre, in millimetres too, with or without its altitude', () => {
    for (const [unit, z, from] of [[1, 34, 'ngf'], [0.001, 34, 'ngf'], [1, 0, 'projet']] as const) {
      const p = firstPlace(drawn(put.origin[0], put.origin[1], z, 1 / unit), unit, frame, parcel, 35);
      expect(p.fit).toBe('lambert');
      near(p.at, [3, 2], 2);
      expect(p.from).toBe(from);
      expect(p.up).toBeCloseTo(z, 6);
    }
  });
  it('centres anything else on the parcel, on the ground', () => {
    expect(firstPlace(drawn(500, 0, 0), 1, frame, parcel, 35)).toEqual({ fit: 'centre', at: [0, 0], turn: 0, from: 'sol', up: 0 });
    // Read in metres, a file in millimetres is somewhere else entirely.
    expect(firstPlace(drawn(30, 0, 0, 1000), 1, frame, parcel, 35).fit).toBe('centre');
  });
  it('stands on the lowest ground under it', () => {
    const slope: Ground = { n: 3, half: 200, z: Float32Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8].map((_, i) => 30 + (i % 3) * 20)), source: 'test' };
    expect(lowestGround(slope, [[-10, -5], [10, -5], [10, 5], [-10, 5]])).toBeCloseTo(49, 4);
    const m = model(raw(solid([-10, -5, 7, 10, 5, 12])), place({ from: 'sol', up: 0.5 }), { ...flat, ground: slope });
    expect(m.base()).toBeCloseTo(49.5, 4);
    expect(m.group.position.y).toBeCloseTo(19.5, 4);
    expect(m.top()).toBeCloseTo(54.5, 4);
  });
  it('reads back only sound placements', () => {
    expect(readPlacement(JSON.parse(JSON.stringify(place({ at: [1, 2] }))))).toEqual(place({ at: [1, 2] }));
    for (const bad of [null, {}, { ...place(), scale: 0 }, { ...place(), at: [1] }, { ...place(), at: [NaN, 0] }, { ...place(), from: 'x' }, { ...place(), turn: '3' }]) expect(readPlacement(bad)).toBeNull();
  });
});

describe('measuring a model', () => {
  // An L with a tower: 10 × 8 m, 9 m high, tower of 3 × 3 m up to 15 m.
  const tower = raw(solid([0, 0, 0, 10, 4, 9]), solid([0, 4, 0, 4, 8, 9]), solid([0, 0, 9, 3, 3, 15]));
  it('outlines an L to the centimetre, with the axes, unit and turn asked for', () => {
    const m = model(tower, place({ at: [100, 50] }));
    const [s, ...more] = m.footprint();
    expect([more.length, s.holes.length, s.ring.length, m.exact()]).toEqual([0, 0, 6, true]);
    near(extent(s.ring), [95, 46, 105, 54], 2);
    expect(area(s.ring)).toBeCloseTo(56, 1);
    near([m.base(), m.top()], [32, 47]);
    const mm = model(raw(...tower.parts), place({ unit: 0.001, scale: 2 }));
    near(extent(mm.footprint()[0]?.ring ?? [[0, 0]]), [-0.01, -0.008, 0.01, 0.008], 2);
    // A quarter turn, counter-clockwise from above: the long side goes north.
    near(extent(model(tower, place({ turn: 90 })).footprint()[0].ring), [-4, -5, 4, 5], 2);
    near([...model(raw(solid([0, 0, 0, 1, 20, 3])), place({ axis: 'y' })).footprint().flatMap((x) => extent(x.ring))], [-0.5, -1.5, 0.5, 1.5], 2);
  });
  it('keeps a courtyard, and gives the tower its own shadow', () => {
    const yard = model(raw(solid([0, 0, 0, 20, 4, 9]), solid([0, 16, 0, 20, 20, 9]), solid([0, 0, 0, 4, 20, 9]), solid([16, 0, 0, 20, 20, 9])), place());
    const [s] = yard.footprint();
    expect(s.holes.length).toBe(1);
    expect(area(s.ring)).toBeGreaterThan(0);
    expect(area(s.holes[0])).toBeCloseTo(-144, 0);
    const solids = model(tower, place()).solids();
    near(solids.flatMap((x) => [x.base, x.top, area(x.rings[0])]), [32, 41, 56, 41, 47, 9], 1);
  });
  /** Walls only: 10 × 8 m, 9 m high, no floor and no roof. */
  const bare = () => {
    const w = solid([0, 0, 0, 10, 8, 9]);
    w.index = w.index!.slice(12);
    return w;
  };
  const sheet = (half: number, z = 0) => ({ ...solid([0, 0, 0, 1, 1, 1]), position: Float64Array.from([-half, -half, z, half, -half, z, half, half, z, -half, half, z]), index: Uint32Array.from([0, 1, 2, 0, 2, 3]) });
  it('ends a ground sheet at the ground, and can leave it out without moving the building', () => {
    const file = raw(solid([-2, -5, 0, 8, 5, 9]), sheet(30));
    const with_ = createModel('a', 'a', bake(file), place(), () => flat);
    expect(area(with_.model.footprint()[0].ring)).toBeCloseTo(3600, 0);
    // The sheet itself casts nothing; the building starts at the ground, not at the first step.
    near(with_.model.solids().flatMap((s) => [s.base, s.top, area(s.rings[0])]), [32, 41, 100], 1);
    expect(with_.floor()).toEqual({ level: 0, size: [60, 60] });
    const without = createModel('a', 'a', bake(file), place({ bare: true }), () => flat);
    near(extent(without.model.footprint()[0].ring), [-2, -5, 8, 5], 2);
    near([...without.size(), ...without.offset()], [10, 10, 9, 3, 0], 2);
    near([without.model.base(), without.model.top()], [32, 41]);
    // Gone from the section and from the screen too, and back when asked.
    const wide = (m: typeof without) => Math.max(...m.model.slice([0, 0.1], [1, 0]).flat().map((q) => q[0]));
    expect([wide(with_), wide(without)].map(Math.round)).toEqual([30, 8]);
    without.update(place());
    expect(Math.round(wide(without))).toBe(30);
    // A slab with a thickness, sunk 30 cm: the building starts on it.
    const slab = createModel('a', 'a', bake(raw(solid([-30, -30, -0.3, 30, 30, 0]), solid([-5, -5, 0, 5, 5, 9]))), place(), () => flat);
    expect(slab.floor()!.level).toBeCloseTo(0.3, 2);
    near(slab.model.solids().flatMap((s) => [s.base, s.top, area(s.rings[0])]), [32, 32.3, 3600, 32.3, 41.3, 100], 1);
  });
  it('does not take a building, or a slab alone, for a ground sheet', () => {
    for (const parts of [[solid([0, 0, 0, 10, 8, 9])], [sheet(30)], [solid([0, 0, 0, 10, 4, 9]), solid([0, 4, 0, 4, 8, 9])]]) expect(createModel('a', 'a', bake(raw(...parts)), place(), () => flat).floor()).toBeNull();
  });
  it('gives bare walls their hull and their shadow even when a small slab stands beside them', () => {
    const m = model(raw(bare(), sheet(1)), place()); // the slab is at a corner of the walls
    const apart = { ...sheet(1), matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 30, 0, 0, 1] };
    const n = model(raw(bare(), apart), place());
    expect([m.exact(), n.exact()]).toEqual([false, false]);
    expect(n.footprint().map((s) => Math.round(area(s.ring)))).toEqual([80, 4]);
    const tall = n.solids().filter((s) => s.top - s.base > 8);
    expect(tall.map((s) => Math.round(area(s.rings[0])))).toEqual([80]);
    // A parapet over a roof that covers it changes nothing.
    expect(model(raw(solid([0, 0, 0, 10, 8, 8]), bare()), place()).exact()).toBe(true);
  });
  it('stays quick with hundreds of separate walls, all of different heights', () => {
    const panels = Array.from({ length: 400 }, (_, i) => {
      const b = solid([(i % 20) * 4, Math.floor(i / 20) * 4, 0, (i % 20) * 4 + 2, Math.floor(i / 20) * 4 + 2, 3 + i / 50]);
      b.index = b.index!.slice(12);
      return b;
    });
    const m = model(raw(...panels), place());
    expect(m.footprint()).toHaveLength(400);
    // One slice for each level kept, 400 blocks at most in each.
    expect(new Set(m.solids().map((s) => s.base.toFixed(2))).size).toBeLessThan(26);
  });
  it('says which blocks stand on the ground', () => {
    const canopy = raw(solid([0, 0, 0, 10, 8, 9]), solid([20, 0, 4, 25, 8, 4.5]));
    const s = model(canopy, place()).solids();
    near(s.flatMap((x) => [x.base, x.top]), [32, 36.5, 36, 36.5, 36.5, 41], 2);
    // Without ground, y = 0 is the datum, 30: a floor at 32 is above it.
    expect(s.map((x) => x.standing)).toEqual([false, false, false]);
    expect(model(canopy, place(), { ...flat, baseZ: 30.2 }).solids().map((x) => x.standing)).toEqual([true, false, false]);
    const slope: Ground = { n: 2, half: 200, z: Float32Array.from([30, 50, 30, 50]), source: 'test' };
    // Level floor on a slope: it touches uphill.
    expect(model(canopy, place({ at: [12.5, 4] }), { datum: 40, baseZ: 40.6, ground: slope }).solids().map((x) => x.standing)).toEqual([true, false, false]);
  });
  it('leaves out what was forgotten far away, and keeps the building at the site', () => {
    const here: [number, number] = [652000, 6862000];
    const file = { ...raw(solid([0, 0, 0, 1, 1, 1]), solid([652000.123, 6862000.456, 30, 652010.123, 6862008.456, 39])) };
    for (const parts of [file.parts, [...file.parts].reverse()]) {
      const r = finish({ ...file, parts }, here);
      const { min, max } = boxOf(r.baked, 'z');
      near([max[0] - min[0], max[2] - min[2]], [10, 8], 5);
      expect(r.notes.join()).toMatch(/1 objet à 6\s893 km du reste : non repris/);
    }
    // Millimetres, and Y up.
    const mm = finish({ ...raw(...file.parts.map((p) => ({ ...p, position: p.position.map((v) => v * 1000) }))), unit: 0.001 }, here);
    expect(mm.baked.triangles).toBe(12);
    // Wide sites, wrong or unknown units are left whole.
    expect(finish(raw(solid([0, 0, 0, 300, 300, 9]), solid([5000, 0, 0, 5300, 300, 9])), here).baked.triangles).toBe(24);
    expect(finish({ ...file, unit: null }, here).baked.triangles).toBe(24);
  });
  it('falls back to the convex hull for walls without a roof, and says so', () => {
    const m = model(raw(bare()), place());
    expect(m.exact()).toBe(false);
    expect(area(m.footprint()[0].ring)).toBeCloseTo(80, 3);
    expect(hull([[0, 0], [2, 0], [1, 1], [2, 2], [0, 2], [1, 0]])).toHaveLength(4);
  });
  it('cuts a vertical section: right place, right altitudes, closed loops', () => {
    const m = model(tower, place({ at: [100, 50] }));
    // Along x at y = 47 (1 m into the lower bar and the tower): from x = 95.
    const cut = m.slice([90, 47], [1, 0]);
    const all = cut.flat();
    near([Math.min(...all.map((q) => q[0])), Math.max(...all.map((q) => q[0])), Math.min(...all.map((q) => q[1])), Math.max(...all.map((q) => q[1]))], [5, 15, 32, 47]);
    const ends = new Map<string, number>();
    for (const [t, z] of all) ends.set(`${t.toFixed(3)} ${z.toFixed(3)}`, (ends.get(`${t.toFixed(3)} ${z.toFixed(3)}`) ?? 0) + 1);
    expect([...ends.values()].every((v) => v % 2 === 0)).toBe(true);
    const length = cut.reduce((s, [a, b]) => s + Math.hypot(a[0] - b[0], a[1] - b[1]), 0);
    expect(length).toBeCloseTo(2 * (10 + 9) + 2 * (3 + 6), 3);
    expect(m.slice([90, 60], [1, 0])).toEqual([]);
    // Turned by 30°, a cut through the middle along its own axis still measures 10 m.
    const c = Math.PI / 6;
    const t = model(tower, place({ turn: 30 })).slice([0, 0], [Math.cos(c), Math.sin(c)]).flat().map((q) => q[0]);
    expect(Math.max(...t) - Math.min(...t)).toBeCloseTo(10, 3);
  });
  it('keeps millimetres in Lambert-93, and turns mirrored blocks the right way out', () => {
    const b = bake(raw(solid([652000, 6862000, 30, 652010.123, 6862008, 39])));
    const { min, max } = boxOf(b, 'z');
    expect(max[0] - min[0]).toBeCloseTo(10.123, 5);
    const mirrored = bake(raw(solid([0, 0, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 0, 0, 1]))).batches[0];
    // The volume enclosed by outward faces is positive.
    let volume = 0;
    for (let i = 0; i < mirrored.index.length; i += 3) {
      const [a, q, c] = [0, 1, 2].map((k) => [...mirrored.position.slice(3 * mirrored.index[i + k], 3 * mirrored.index[i + k] + 3)]);
      volume += (a[0] * (q[1] * c[2] - q[2] * c[1]) + a[1] * (q[2] * c[0] - q[0] * c[2]) + a[2] * (q[0] * c[1] - q[1] * c[0])) / 6;
    }
    expect(volume).toBeCloseTo(1, 5);
  });
  it('refuses corners that do not exist or are not numbers', () => {
    const bad = solid([0, 0, 0, 1, 1, 1]);
    bad.index = Uint32Array.from([0, 1, 99]);
    expect(() => bake(raw(bad))).toThrow(BadModel);
    expect(() => bake(raw(solid([0, 0, 0, NaN, 1, 1])))).toThrow(BadModel);
  });
});

describe('.obj', () => {
  it('fills an L-shaped face as an L, with indices from the end and lines continued', () => {
    const r = readObj('v 0 0 0\nv 10 0 0\nv 10 0 -4\nv 4 0 -4\nv 4 0 -8\nv 0 0 -8\nf -6 -5 \\\n-4 -3/1/1 -2 -1\n');
    const s = createModel('a', 'a', bake(r), place({ axis: 'y' }), () => flat).model.footprint()[0];
    expect(area(s.ring)).toBeCloseTo(56, 1);
  });
  it('reads a file made of continued lines without stalling', () => {
    const t = performance.now();
    expect(() => readObj(`v 0 0 0\n${'\\\n'.repeat(400_000)}`)).toThrow(/faces/);
    expect(performance.now() - t).toBeLessThan(2000);
  });
  it('refuses a missing corner, and a file without faces', () => {
    expect(() => readObj('v 0 0 0\nf 1 2 3\n')).toThrow(/abîmé/);
    expect(() => readObj('v 0 0 0\n')).toThrow(/faces/);
  });
});

// three's file reader reports progress with it; Node has none.
globalThis.ProgressEvent ??= class extends Event {} as unknown as typeof ProgressEvent;

describe('.glb and .gltf', () => {
  const gltf = (more: object = {}) => {
    const p = Float32Array.from([0, 0, 0, 1, 0, 0, 0, 0, -1]);
    return {
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, scale: [2, 2, 2] }], meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
      materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, -1], max: [1, 0, 0] }], bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${Buffer.from(p.buffer).toString('base64')}` }], ...more,
    };
  };
  const open = (doc: unknown) => readGltf(new TextEncoder().encode(typeof doc === 'string' ? doc : JSON.stringify(doc)));
  it('reads colour and size', async () => {
    const r = await open(gltf());
    expect(r.parts[0].colour).toBe(0xff0000);
    near(boxOf(bake(r), 'y').max, [2, 0, 0]);
  });
  const png = (w: number, h: number) => {
    const b = Buffer.alloc(40);
    b.writeUInt32BE(0x89504e47, 0);
    b.writeUInt32BE(w, 16);
    b.writeUInt32BE(h, 20);
    return b;
  };
  const textured = (images: string[]) => {
    const g = gltf();
    return { ...g, meshes: [{ primitives: images.map((_, i) => ({ attributes: { POSITION: 0 }, material: i })) }], materials: images.map((_, index) => ({ pbrMetallicRoughness: { baseColorTexture: { index } }, normalTexture: { index } })), textures: images.map((_, source) => ({ source })), images: images.map((uri) => ({ uri })) };
  };
  it('limits numbers, images and views for the whole file, not one by one', async () => {
    const one = { componentType: 5126, count: 19_000_000, type: 'VEC3', bufferView: 0 };
    const many = (n: number, a: object) => gltf({ accessors: Array.from({ length: n }, () => a), meshes: [{ primitives: Array.from({ length: n }, (_, i) => ({ attributes: { POSITION: i } })) }] });
    await expect(open(many(4, one))).rejects.toThrow(/trop lourd/);
    // Nothing in the file behind the numbers it asks for.
    await expect(open(many(1, { ...one, count: 1_000_000, bufferView: undefined }))).rejects.toThrow(/abîmé/);
    // What is not shown is not read: asked for by a tangent, it costs nothing.
    const g = gltf();
    const r = await open({ ...g, accessors: [...g.accessors, { ...one, count: 1e9 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TANGENT: 1 }, targets: [{ POSITION: 1 }] }] }] });
    expect(r.parts).toHaveLength(1);
    const data = (b: Buffer) => `data:image/png;base64,${b.toString('base64')}`;
    for (const list of [[png(16000, 16000)], Array.from({ length: 17 }, () => png(2048, 2048))]) expect((await open(textured(list.map(data)))).notes.join()).toMatch(/sans elles/);
    expect((await open(textured(['data:image/svg+xml,%3Csvg/%3E']))).notes.join()).toMatch(/format non reconnu/);
    expect((await open(textured(['https://example.com/a.png']))).notes.join()).toMatch(/hors du fichier/);
    expect(MAX_PIXELS).toBeLessThan(70e6);
  });
  it('counts every object, empty ones too, before building anything', async () => {
    const t = performance.now();
    const empty = (n: number) => gltf({ nodes: [{ mesh: 0 }, ...Array.from({ length: n }, () => ({}))], scenes: [{ nodes: Array.from({ length: n + 1 }, (_, i) => i) }] });
    await expect(open(empty(100_000))).rejects.toThrow(/plus de 50 000/);
    await expect(open(empty(50_000))).rejects.toThrow(/plus de 50 000/);
    const prim = { attributes: { POSITION: 0 }, material: 0 };
    const of = (n: number, v: unknown) => Array.from({ length: n }, () => v);
    for (const more of [{ meshes: of(50_001, { primitives: [] }) }, { meshes: [{ primitives: of(50_001, prim) }] }, { materials: of(10_001, {}) }, { accessors: of(200_001, gltf().accessors[0]) },
      { accessors: [...gltf().accessors, { bufferView: 0, componentType: 5126, count: 60_000, type: 'VEC3' }], nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 1 } } } }] }]) await expect(open(gltf(more))).rejects.toThrow(/plus de 50 000/);
    // Fifty pieces that share a million corners: each would be copied.
    await expect(open(gltf({ accessors: [{ bufferView: 0, componentType: 5126, count: 1_000_000, type: 'VEC3' }], meshes: [{ primitives: of(50, prim) }] }))).rejects.toThrow(/trop lourd/);
    // Not even unfolded: millions of pieces in the description itself.
    await expect(open(`{"asset":{"version":"2.0"},"nodes":[${'{},'.repeat(6_000_000)}{}]}`)).rejects.toThrow(/plus de 50 000/);
    const chain = (n: number) => gltf({ nodes: Array.from({ length: n }, (_, i) => (i < n - 1 ? { children: [i + 1] } : { mesh: 0 })) });
    await expect(open(chain(40_000))).rejects.toThrow(/les uns dans les autres/);
    expect(performance.now() - t).toBeLessThan(15_000);
    expect((await open(chain(400))).parts).toHaveLength(1);
    expect((await open(empty(2000))).parts).toHaveLength(1);
  }, 30_000);
  it('ends on a file whose skeleton turns in circles', async () => {
    const g = gltf();
    expect((await open({ ...g, nodes: [{ mesh: 0, skin: 0 }, { children: [2] }, {}], skins: [{ joints: [1, 1] }], animations: [{ channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }] })).parts).toHaveLength(1);
  });
  it('reads the size of an image without decoding it', () => {
    expect(imageSize(png(300, 200))).toEqual([300, 200]);
    expect(imageSize(Buffer.from('ffd8ffe000040000ffc00011080064012c03012200021101031101', 'hex'))).toEqual([300, 100]);
    const webp = Buffer.alloc(40);
    webp.write('RIFF', 0); webp.write('WEBPVP8X', 8); webp.writeUIntLE(299, 24, 3); webp.writeUIntLE(199, 27, 3);
    expect(imageSize(webp)).toEqual([300, 200]);
    expect(imageSize(Buffer.from('<svg/>'))).toBeNull();
  });
  it('refuses outside files, compression, loops, absurd sizes and anything else, in words', async () => {
    await expect(open(gltf({ buffers: [{ byteLength: 36, uri: 'https://example.com/a.bin' }] }))).rejects.toThrow(/un seul fichier/);
    await expect(open(gltf({ extensionsRequired: ['KHR_draco_mesh_compression'] }))).rejects.toThrow(/sans compression/);
    await expect(open(gltf({ nodes: [{ mesh: 0, children: [1] }, { children: [0] }] }))).rejects.toThrow(BadModel);
    await expect(open(gltf({ accessors: [{ componentType: 5126, count: 1e12, type: 'VEC3' }] }))).rejects.toThrow(BadModel);
    await expect(open(gltf({ meshes: 3 }))).rejects.toThrow(BadModel);
    await expect(open('glTF')).rejects.toThrow(BadModel);
  });
});

describe('.3dm', () => {
  let rhino: RhinoModule;
  const RED = { r: 200, g: 30, b: 30, a: 255 };
  const BLUE = { r: 20, g: 120, b: 200, a: 255 };
  beforeAll(async () => {
    rhino = await (createRequire(import.meta.url)('rhino3dm') as () => Promise<RhinoModule>)();
  });
  const mesh = (b: Box6) => {
    const m = new rhino.Mesh();
    for (const [x, y, z] of corners(b)) m.vertices.add(x, y, z);
    for (const f of FACES) (m.faces as unknown as { addFace(...i: number[]): void }).addFace(...f);
    return m;
  };
  /** Millimetres: a red building of 10 × 8 × 9 m, and a blue 2 m cube used twice, once mirrored. */
  function sample({ building = true, brep = false } = {}): Uint8Array {
    const doc = new rhino.File3dm();
    doc.settings.modelUnitSystem = rhino.UnitSystem.Millimeters;
    const layer = (name: string, color: typeof RED, isVisible = true) => Object.assign(new rhino.Layer(), { name, color, isVisible });
    for (const l of [layer('Murs', RED), layer('Blocs', BLUE), layer('Éteint', BLUE, false), layer('Terrain - maillage 3D', BLUE)]) doc.layers.add(l);
    const on = (layerIndex: number, name = '') => Object.assign(new rhino.ObjectAttributes(), { layerIndex, name });
    if (building) doc.objects.addMesh(mesh([-5000, -4000, 0, 5000, 4000, 9000]), on(0));
    doc.objects.addMesh(mesh([-9e4, -9e4, 0, 9e4, 9e4, 100]), on(2));
    doc.objects.addMesh(mesh([-2e5, -2e5, -900, 2e5, 2e5, 0]), on(3));
    if (brep) doc.objects.addBrep(rhino.Brep.createFromBox({ Min: { X: 0, Y: 0, Z: 0 }, Max: { X: 1000, Y: 1000, Z: 1000 } } as never), on(0, 'Escalier'));
    if (building) {
      const T = rhino.Transform;
      const cube = doc.instanceDefinitions.add('cube', '', { X: 0, Y: 0, Z: 0 }, [mesh([0, 0, 0, 2000, 2000, 2000])], [on(1)]);
      doc.objects.addInstanceObject(cube, T.translation(6000, 0, 0), on(1));
      doc.objects.addInstanceObject(cube, T.multiply(T.translation(-6000, 0, 2000), T.scale({ X: 0, Y: 0, Z: 0 }, -1)), on(1));
    }
    return doc.toByteArray();
  }
  it('counts a SubD before splitting it', () => {
    const subd = (round: number, high: number) => {
      const doc = new rhino.File3dm();
      const c = new rhino.Cylinder(new rhino.Circle({ X: 0, Y: 0, Z: 0 } as never, 5), 9);
      doc.objects.addSubD(rhino.SubD.createFromCylinder(c, round, high, rhino.SubDEndCapStyle.None, rhino.SubDEdgeTag.Smooth, rhino.SubDComponentLocation.ControlNet));
      return doc.toByteArray();
    };
    const triangles = (b: Uint8Array) => bake(read3dm(rhino, b)).triangles;
    expect(triangles(subd(8, 4))).toBe(8 * 4 * 16 * 2);
    expect(triangles(subd(200, 100))).toBe(20_000 * 4 * 2); // split once only
    expect([splits(1000, 2000), splits(40_000, 80_000), splits(100_000, 200_000)]).toEqual([2, 1, 0]);
    expect(() => splits(500_000, 1_000_000)).toThrow(/SubD de 500\s000 faces/);
    // One face with a million sides.
    expect(() => splits(1, 1_000_000)).toThrow(/trop lourd/);
  }, 60_000);
  it('counts objects and triangles while reading', () => {
    const doc = new rhino.File3dm();
    for (let i = 0; i < 50_001; i++) doc.objects.addPoint(0, 0, 0);
    expect(() => read3dm(rhino, doc.toByteArray())).toThrow(/plus de 50 000/);
    // 1,600,000 four-sided faces: over 3 million triangles.
    const big = new rhino.File3dm();
    const m = mesh([0, 0, 0, 1000, 1000, 1000]);
    for (let i = 0; i < 1_600_000; i++) (m.faces as unknown as { addFace(...i: number[]): void }).addFace(0, 1, 2, 3);
    big.objects.addMesh(m);
    let copied = 0;
    const real = rhino.Mesh.prototype.toThreejsBuffers;
    rhino.Mesh.prototype.toThreejsBuffers = function (...a) { copied++; return real.apply(this, a); };
    const b = big.toByteArray();
    try { expect(() => read3dm(rhino, b)).toThrow(/3 millions de triangles/); } finally { rhino.Mesh.prototype.toThreejsBuffers = real; }
    expect(copied).toBe(0);
  }, 120_000);
  it('reads millimetres, layer colours and blocks; leaves hidden layers and our own export out', () => {
    const r = read3dm(rhino, sample(), ['Terrain - maillage 3D']);
    expect([r.unit, r.up, r.parts.length]).toEqual([0.001, 'z', 3]);
    expect(r.parts.map((p) => p.colour)).toEqual([0xc81e1e, 0x1478c8, 0x1478c8]);
    const m = createModel('a', 'a', bake(r), place({ unit: r.unit! }), () => flat);
    near(m.size(), [16, 8, 9]);
    near([m.model.base(), m.model.top()], [32, 41]);
    // The cubes stand 1 m away from the walls: three outlines.
    expect(m.model.footprint().map((s) => Math.round(area(s.ring)))).toEqual([80, 4, 4]);
    expect(r.notes.join(' ')).toMatch(/1 objet de l’export Polis non repris.*1 objet masqué/);
  });
  it('names the objects saved without a render mesh, and says how to save them', () => {
    expect(read3dm(rhino, sample({ brep: true }), ['Terrain - maillage 3D']).notes[0]).toMatch(/Manque 1 objet sans maillage de rendu : polysurface « Escalier »\. Dans Rhino/);
    expect(() => read3dm(rhino, sample({ building: false, brep: true }), ['Terrain - maillage 3D'])).toThrow(/Aucun volume lisible : 1 objet/);
    expect(() => read3dm(rhino, sample({ building: false }), ['Terrain - maillage 3D'])).toThrow(/calques de l’export Polis/);
  });
  it('refuses a cut file', () => {
    expect(() => read3dm(rhino, sample().slice(0, 900))).toThrow();
    expect(() => read3dm(rhino, new Uint8Array(500))).toThrow();
  });
});
