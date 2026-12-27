import { createRequire } from 'node:module';
import type { RhinoModule } from 'rhino3dm';
import { beforeAll, describe, expect, it } from 'vitest';
import { placing } from '../dxf/lambert';
import { makeFrame, type Pt } from '../volume/frame';
import type { Ground } from '../volume/site3d';
import { bake, boxOf } from './bake';
import { readGltf } from './gltf';
import { createModel } from './model';
import { readObj } from './obj';
import { hull } from './outline';
import { firstPlace, lowestGround, readPlacement, type Placement } from './placement';
import { BadModel, type Raw } from './raw';
import { read3dm } from './rhino';

const FACES = [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
type Box6 = [number, number, number, number, number, number];
const corners = ([x0, y0, z0, x1, y1, z1]: Box6) => [z0, z1].flatMap((z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
const solid = (b: Box6, matrix: number[] | null = null, colour = 0xffffff): Raw['parts'][number] => ({
  position: Float64Array.from(corners(b).flat()), index: Uint32Array.from(FACES.flatMap(([a, q, c, d]) => [a, q, c, a, c, d])), normal: null, matrix, colour, opacity: 1,
});
const raw = (...parts: Raw['parts']): Raw => ({ parts, unit: 1, up: 'z', notes: [] });
const place = (more: Partial<Placement> = {}): Placement => ({ at: [0, 0], from: 'projet', up: 0, turn: 0, unit: 1, scale: 1, axis: 'z', card: false, visible: true, ...more });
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
  it('falls back to the convex hull for walls without a roof, and says so', () => {
    const walls = solid([0, 0, 0, 10, 8, 9]);
    walls.index = walls.index!.slice(12);
    const m = model(raw(walls), place());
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
