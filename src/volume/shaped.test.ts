import { describe, expect, it } from 'vitest';
import { readProject, writeProject } from '../library/container';
import type { ProjectFile } from '../project/file';
import { prismTriangles, projectSolidsOf } from '../simulation/shapes';
import { slabsOf, remove, addBlock, areaOf, byId, carve, floorsOf, isolate, refusal, resize, summitOf, type Block } from './blocks';
import { copyOf, courtyard, dig, mirror, moveBy, moveCorner, offset, setBack, split, stretch, turn, unite } from './edits';
import { edgeKey, edgesOf, loopCut, move, solidOf, volumeOf, wrong, type Solid } from './forme/solid';
import type { Pt } from './frame';
import { createModel, floorAreaOf, footprintOf, heightOf, testLevels, type Project } from './model';
import { sliceSite } from './section';
import { cast, projectSolids } from './shade';
import { overlapArea, unionArea } from './shape';
import { SHAPE_KEPT, fits, floorRings, groundOf, shapeOf, simple, withShape } from './shaped';
import { shapesGone } from '../project/file';
import { readVariants } from './variants-part';

const BOX: Pt[] = [[0, 0], [18, 0], [18, 12], [0, 12]];
const ELL: Pt[] = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
const COURT: Pt[] = [[0, 0], [20, 0], [20, 20], [0, 20]];
const block = (outline: Pt[], holes: Pt[][] = [], from = 0): Block => ({ id: 1, outline, holes, from, levels: 3, floorH: 3 });
const project = (blocks: Block[], more: Partial<Project> = {}): Project => ({ blocks, baseZ: 40, testRule: false, testSides: [], ...more });
const at = (s: Solid, x: number, y: number, z: number) => { const i = s.v.findIndex((p) => Math.hypot(p[0] - x, p[1] - y, p[2] - z) < 1e-3); if (i < 0) throw new Error(`no corner at ${x} ${y} ${z}`); return i; };
/** A ridge along the middle of the box, 4 m above its flat roof. */
function ridged(from = 0): Block {
  const b = block(BOX, [], from);
  const s = solidOf(b);
  const c = loopCut(s, edgeKey(at(s, 18, 0, from + 9), at(s, 18, 12, from + 9)), 0.5);
  if (typeof c === 'string') throw new Error(c);
  return withShape(b, move(c.solid, [at(c.solid, 0, 6, from + 9), at(c.solid, 18, 6, from + 9)], [0, 0, 4]));
}
/** One top edge pushed 3 m out: the wall leans over the limit. */
function leaning(): Block {
  const b = block(BOX);
  const s = solidOf(b);
  return withShape(b, move(s, [at(s, 18, 0, 9), at(s, 18, 12, 9)], [3, 0, 0]));
}
const file = (blocks: Block[], more: Partial<ProjectFile> = {}): string => writeProject({ project: { format: 'polis', version: 1, savedAt: '', parcel: { id: '75111 AP 0015', at: [2.35, 48.85] }, drawing: { corners: '', project: project(blocks) }, brief: null, streetWidthM: null, ...more }, models: [], assets: [] });

describe('a simple volume written as a shape gives what it gave', () => {
  const run: Pt = [0.8, 0.5];
  for (const [name, b] of [['box', block(BOX)], ['L', block(ELL)], ['courtyard', block(COURT, [[[6, 6], [6, 14], [14, 14], [14, 6]]])], ['lower platform', block(BOX, [], -4.5)]] as const) {
    it(name, () => {
      const f = withShape(b, solidOf(b));
      const [p, q] = [project([b]), project([f])];
      expect(refusal([f])).toBeNull();
      expect(floorsOf(q.blocks).map((x) => [x.name, x.z, x.top, +x.area.toFixed(3)])).toEqual(floorsOf(p.blocks).map((x) => [x.name, x.z, x.top, +x.area.toFixed(3)]));
      expect(footprintOf(q)).toBeCloseTo(footprintOf(p), 3);
      expect(heightOf(q)).toBeCloseTo(heightOf(p), 6);
      for (const z of [30, 40, 43, 46]) {
        const [a, c] = [p, q].map((k) => cast(projectSolids(k)[0], run, z));
        expect(unionArea(c)).toBeCloseTo(unionArea(a), 1);
        expect(overlapArea(a, c)).toBeCloseTo(unionArea(a), 1);
      }
      const [s, t] = [p, q].map((k) => sliceSite({ a: [-10, 3.3], b: [40, 5] }, [0, 50], [], k, null).own);
      expect(t.map((o) => [o.from, o.to, o.z0, o.z1, o.eaves].map((x) => +x.toFixed(3)))).toEqual(s.map((o) => [o.from, o.to, o.z0, o.z1, o.eaves].map((x) => +x.toFixed(3))));
      expect(t.map((o) => o.floors.map((l) => l.map((x) => +x.toFixed(2))))).toEqual(s.map((o) => o.floors.map((l) => l.map((x) => +x.toFixed(2)))));
      // For the sun: closed below ground as the prism is, and as large.
      const size = (tri: ArrayLike<number>) => { let v = 0; for (let i = 0; i < tri.length; i += 9) { const [x, y, z, a, c, d, e, g, h] = Array.from({ length: 9 }, (_, k) => tri[i + k]); v += (x * (c * h - d * g) - y * (a * h - d * e) + z * (a * g - c * e)) / 6; } return v; };
      const flat = (list: Block[]) => projectSolidsOf(list, 0)[0].tri;
      expect(flat([f]).length).toBeGreaterThan(0);
      if (b.from === 0) expect(size(flat([f]))).toBeCloseTo(size(flat([b])), 0);
      expect(prismTriangles([BOX], 0, 1).length).toBe(90);
    });
  }
});

describe('figures of a free shape', () => {
  it('a ridge raises the height, casts its shadow, and adds no floor', () => {
    const b = ridged();
    expect(summitOf(b)).toBeCloseTo(13, 4);
    expect(floorAreaOf(project([b]))).toBeCloseTo(3 * 216, 1);
    const cut = sliceSite({ a: [9, -10], b: [9, 30] }, [0, 40], [], project([b]), null).own;
    expect(cut).toHaveLength(1);
    expect(cut[0].ring.map(([t, z]) => [Math.round(t), Math.round(z)]).sort()).toEqual([[10, 40], [22, 40], [10, 49], [22, 49], [16, 53]].sort());
    expect(cut[0].floors).toHaveLength(4);
    // North of it, at noon in winter: as far as the ridge throws it, not as a block of 13 m would.
    const shade = unionArea(cast(projectSolids(project([b]))[0], [0, 1], 40));
    expect(shade).toBeCloseTo(18 * 21, 0); // eaves 12 + 9 m; ridge 6 + 13 = 19 m
  });
  it('a wall that leans out is measured floor by floor, and its overhang covers ground', () => {
    const b = leaning();
    const floors = floorsOf([b]).map((f) => f.area);
    expect(floors[0]).toBeCloseTo(216, 0);
    expect(floors[1]).toBeCloseTo(12 * 19, 0);
    expect(floors[2]).toBeCloseTo(12 * 20, 0);
    expect(footprintOf(project([b]))).toBeCloseTo(12 * 21, 1);
  });
  it('the setback looks at everything between a floor and the next', () => {
    const parcel: Pt[] = [[-10, -10], [22, -10], [22, 30], [-10, 30]];
    const p = project([leaning()], { testRule: true, testSides: [1] });
    // 3 m are asked at the lowest level, 3 m and 4.5 m above: the wall is at 22 - 21 = 1 m at the very top.
    const [low, , top] = testLevels(p, parcel).map((t) => t.excess);
    expect(low).toBeCloseTo(0, 1); // 19 m at the first ceiling, 3 m from the limit
    expect(top).toBeCloseTo(12 * (21 - 17.5), 0);
  });
  it('a storey the shape does not reach is not there', () => {
    const b = block(BOX);
    const s = solidOf(b);
    const f = withShape(b, move(s, [4, 5, 6, 7], [0, 0, -3.5]));
    expect(refusal([f])).toBeNull();
    expect(floorsOf([f])).toHaveLength(2);
    expect(summitOf(f)).toBeCloseTo(5.5, 5);
  });
});

describe('what the setback is tested on', () => {
  const slabs = (b: Block) => slabsOf([b]).map((s) => [s.name, +s.z.toFixed(2), +s.top.toFixed(2)]);
  it('a floor lifted off the ground is still tested, and keeps its name', () => {
    const b = block(BOX);
    const s = solidOf(b);
    const f = withShape(b, move(s, [0, 1, 2, 3], [0, 0, 0.5]));
    expect(floorsOf([f]).map((x) => [x.name, Math.round(x.area)])).toEqual([['RDC', 0], ['R+1', 216], ['R+2', 216]]);
    expect(slabs(f)).toEqual([['RDC', 0, 3], ['R+1', 3, 6], ['R+2', 6, 9]]);
    expect(unionArea(slabsOf([f])[0].rings)).toBeCloseTo(216, 1);
  });
  it('down under its foot, and up a spire, each slice at its own height', () => {
    const b = block(BOX, [], 6);
    const s = solidOf(b);
    expect(slabs(withShape(b, move(s, [0, 1, 2, 3], [0, 0, -4]))).map((x) => x.slice(1))).toEqual([[0, 3], [3, 6], [6, 9], [9, 12], [12, 15]]);
    const one = { ...block(BOX), levels: 1 };
    const t = solidOf(one);
    const spire = slabs(withShape(one, move(t, [4, 5, 6, 7], [0, 0, 20])));
    expect(spire).toHaveLength(8);
    expect(spire[7].slice(1)).toEqual([21, 23]);
  });
  it('simple volumes are tested as before', () => {
    const list = [block(ELL), { ...block(BOX), id: 2, from: 9 }];
    expect(slabsOf(list)).toEqual(floorsOf(list));
  });
});

describe('faces and openings', () => {
  const hole: Pt[] = [[6, 6], [6, 14], [14, 14], [14, 6]];
  it('refuses a courtyard moved out of its volume, a corner moved onto another, a face of no surface', () => {
    const c = solidOf(block(COURT, [hole]));
    const inner = c.v.flatMap(([x, y], i) => (x > 1 && x < 19 && y > 1 && y < 19 ? [i] : []));
    expect(wrong(c)).toBeNull();
    expect(wrong(move(c, inner, [2, 0, 0]))).toBeNull();
    expect(wrong(move(c, inner, [30, 0, 0]))).toBeTruthy();
    const l = solidOf(block(ELL));
    expect(wrong(move(l, [at(l, 8, 8, 0), at(l, 8, 8, 9)], [12, -8, 0]))).toBeTruthy();
    const s = solidOf(block(BOX));
    const flat = move(s, [2, 6], [0, -12, 9]);
    expect(wrong(flat)).toBeTruthy();
    expect(() => move(flat, [1], [-1.2, -2.4, 0])).not.toThrow();
  });
  it('a section through a leaning courtyard leaves the void open', () => {
    const b = block(COURT, [[[9, 9], [9, 11], [11, 11], [11, 9]]]);
    const s = solidOf(b);
    const f = withShape(b, move(s, s.v.flatMap((p, i) => (p[2] > 1 ? [i] : [])), [5, 0, 0]));
    const cut = (x: number) => sliceSite({ a: [x, -10], b: [x, 40] }, [0, 50], [], project([f]), null).own;
    const own = cut(12.5);
    expect(own).toHaveLength(1);
    expect(own[0].holes).toHaveLength(1);
    // Two stretches of slab on each side of the void where it is crossed.
    expect(own[0].floors.length).toBeGreaterThan(4);
  });
});

describe('the shape goes with its volume', () => {
  const b = ridged();
  const top = (o: Block) => { const s = shapeOf(o)!; const z = Math.max(...s.v.map((p) => p[2])); return s.v.filter((p) => p[2] > z - 1e-6); };
  const good = (list: Block[]) => { expect(refusal(list)).toBeNull(); for (const o of list) if (o.shape) expect(wrong(shapeOf(o)!, -50)).toBeNull(); };
  it('moved, lifted, turned, stretched', () => {
    const far = moveBy([b], [1], 7, -3, 2);
    good(far);
    expect(top(far[0]).map((p) => p.map((x) => +x.toFixed(3))).sort()).toEqual([[25, 3, 15], [7, 3, 15]]);
    const round = turn([b], [1], [0, 0], 90);
    good(round);
    expect(top(round[0]).map((p) => p.map((x) => Math.round(x) || 0)).sort()).toEqual([[-6, 0, 13], [-6, 18, 13]].sort());
    const wide = stretch([b], [1], [0, 0], [1, 0], 2, 1)!;
    good(wide);
    expect(volumeOf(shapeOf(wide[0])!)).toBeCloseTo(2 * volumeOf(shapeOf(b)!), 1);
  });
  it('a hundred moves and turns leave no drift', () => {
    let list = [b];
    for (let i = 0; i < 100; i++) list = turn(moveBy(list, [1], 1.37, -0.81), [1], [3, 4], 17.3);
    good(list);
    expect(volumeOf(shapeOf(list[0])!)).toBeCloseTo(volumeOf(shapeOf(b)!), 2);
  });
  it('mirrored: the right side is the left one, and the outside stays outside', () => {
    const one = leaning();
    const { blocks } = mirror([one], [1], [0, 0], [0, 1], true);
    good(blocks);
    const twin = blocks.find((o) => o.id !== 1)!;
    expect(volumeOf(shapeOf(twin)!)).toBeCloseTo(volumeOf(shapeOf(one)!), 3);
    expect(Math.min(...groundOf(twin).flat().map((p) => p[0]))).toBeCloseTo(-21, 3);
    // And again, on the copy moved: the shape was written anew.
    good(moveBy(mirror(blocks, [twin.id], [0, 0], [1, 0], false).blocks, [twin.id], 3, 3));
  });
  it('copied', () => {
    const c = copyOf([b], [1]);
    good(moveBy(c.blocks, c.ids, 30, 0));
  });
  it('anything else is refused, never lost or squeezed', () => {
    const refused = (list: Block[] | null | undefined) => { expect(list).toBeTruthy(); expect(refusal(list!, [b])).toBe(SHAPE_KEPT); };
    refused(resize([b], 1, { levels: 4 }));
    refused(resize([b], 1, { floorH: 3.2 }));
    refused(isolate([b], 1, 1));
    refused(moveCorner([b], 1, 0, 1, [19, -1]));
    refused(courtyard([b], 1, 4));
    refused(setBack([b], 1, 1, 2)?.blocks);
    // Half of a rectangle is a rectangle: it would fit by chance.
    refused(split([b], [1], [9, -5], [9, 20])?.blocks);
    refused(offset([b], 1, 1));
    refused(carve([b], [[[9, -5], [30, -5], [30, 20], [9, 20]]], 0, 9));
    refused([{ ...b, roof: { slopes: 2, way: 0, by: 'angle', value: 30 } }]);
    const two = addBlock([b], [[18, 0], [30, 0], [30, 12], [18, 12]], 0, 3, 3).blocks;
    expect(unite(two, [1, 2])).toBe(SHAPE_KEPT);
    expect(unite(two, [2, 1])).toBe(SHAPE_KEPT);
    const over = addBlock([b], [[9, 0], [30, 0], [30, 12], [9, 12]], 0, 3, 3).blocks;
    expect(dig(over, [1])).toBe(SHAPE_KEPT);
    expect(dig(over, [2])).toBe(SHAPE_KEPT);
  });
  it('going back to the simple volume is allowed, and « Annuler » brings the shape again', () => {
    const m = createModel(project([b]));
    expect(m.edit({ blocks: resize([b], 1, { levels: 5 })! })).toBe(false);
    expect(m.why()).toBe(SHAPE_KEPT);
    expect(m.edit({ blocks: [simple(b)] })).toBe(true);
    expect(m.edit({ blocks: resize(m.project.blocks, 1, { levels: 5 })! })).toBe(true);
    m.undo(); m.undo();
    expect(shapeOf(byId(m.project.blocks, 1)!)).toBeTruthy();
    // Drawn anew under the same number: nothing to do with it.
    expect(m.edit({ blocks: [block(ELL)] })).toBe(true);
  });
});

describe('in the project file', () => {
  it('comes back the same, in the drawing and in the other variant, as version 3', () => {
    const far = turn(moveBy([ridged()], [1], 12.345, 6.789), [1], [0, 0], 33.3)[0];
    const text = file([far], { parts: [{ name: 'variantes', version: 1, data: { on: 0, names: ['A', 'B'], other: [leaning()] } }] });
    expect(JSON.parse(text).version).toBe(3);
    const back = readProject(text);
    expect(back.project.shapesLost).toBeUndefined();
    expect(back.project.drawing!.project.blocks[0]).toEqual(far);
    expect(readVariants(back.project.parts![0].data)!.other[0]).toEqual(leaning());
    expect(writeProject(back)).toBe(text);
    // Only the hidden variant has one: an older Polis must not open it either.
    expect(JSON.parse(file([simple(far)], { parts: [{ name: 'variantes', version: 1, data: { on: 0, names: ['A', 'B'], other: [leaning()] } }] })).version).toBe(3);
    expect(JSON.parse(file([simple(far)])).version).toBe(1);
  });
  it('under ±0,00 too, where the whole drawing is written higher', () => {
    const b = ridged(-4.5);
    expect(readProject(file([b, { ...block(ELL), id: 2, ground: true }])).project.drawing!.project.blocks[0]).toEqual(b);
  });
  it('a damaged one gives the simple volume back and is counted; nothing else is lost', () => {
    const b = ridged();
    const spoil = (f: (s: Record<string, unknown>) => void) => { const v = JSON.parse(file([b])); f(v.drawing.project.blocks[0].shape); return readProject(JSON.stringify(v)).project; };
    const bad: ((s: any) => void)[] = [
      (s) => { s.v[0] = ['x', 0, 0]; }, (s) => { s.f.pop(); }, (s) => { s.f[0][0][0] = 9999; }, (s) => { s.f[0][0].reverse(); },
      (s) => { s.on.levels = 7; }, (s) => { s.on.outline[1] = [40, 3]; }, (s) => { s.folds = ['0-99']; }, (s) => { s.folds = [{}]; }, (s) => { s.v = null; }, (s) => { delete s.on; },
      (s) => { s.v = Array.from({ length: 5000 }, () => [0, 0, 0]); }, (s) => { s.v[0][2] = 1e6; }, (s) => { s.f = s.f.map((f: number[][]) => f.map((r) => [...r].reverse())); },
    ];
    bad.forEach((f, i) => {
      const p = spoil(f);
      expect([i, p.shapesLost]).toEqual([i, 1]);
      expect(p.drawing!.project.blocks[0]).toEqual(simple(b));
    });
    expect(spoil(() => {}).shapesLost).toBeUndefined();
  });
  it('a shape as large as allowed is read in a moment, one larger is refused when drawn', () => {
    let b = block(BOX);
    let s = solidOf(b);
    for (let i = 0; s.v.length < 590; i++) {
      const [k] = [...edgesOf(s).keys()].filter((e) => { const [x, y] = e.split('-').map((n) => s.v[+n]); return Math.abs(x[2] - y[2]) < 1e-6 && Math.abs(x[1] - y[1]) < 1e-6 && Math.abs(x[0] - y[0]) > 0.1; }).sort((x, y) => { const l = (e: string) => { const [p, q] = e.split('-').map((n) => s.v[+n]); return Math.abs(p[0] - q[0]); }; return l(y) - l(x); });
      const c = loopCut(s, k, 0.5);
      if (typeof c === 'string') throw new Error(c);
      s = c.solid;
    }
    b = withShape(b, s);
    expect(refusal([b])).toBeNull();
    const t = performance.now();
    expect(readProject(file([b])).project.shapesLost).toBeUndefined();
    expect(performance.now() - t).toBeLessThan(1500);
    expect(refusal([{ ...b, shape: { ...b.shape!, v: [...b.shape!.v, ...b.shape!.v] } }])).toContain('trop compliquée');
  }, 20_000);
  it('what the model accepts is there when the file is opened again', () => {
    const kept = (list: Block[]) => { expect(refusal(list)).toBeNull(); const p = readProject(file(list)).project; expect(p.shapesLost).toBeUndefined(); expect(p.drawing!.project.blocks).toEqual(list); };
    // Lowered under its foot, then the volume under it goes: said, not lost.
    const high = block(BOX, [], 6);
    const s = solidOf(high);
    const low = withShape(high, move(s, [at(s, 18, 0, 6), at(s, 18, 12, 6)], [0, 0, -3]));
    kept([low]);
    expect(refusal(moveBy([low], [1], 0, 0, -6), [low])).toContain('sous le sol');
    const under: Block = { ...block(BOX), id: 2, levels: 2 };
    expect(refusal(remove([under, low], 2), [under, low])).toContain('sous le sol');
    // Two corners squeezed together by a stretch.
    const b = block(BOX);
    const c = loopCut(solidOf(b), edgeKey(at(solidOf(b), 0, 0, 0), at(solidOf(b), 18, 0, 0)), 0.003) as Exclude<ReturnType<typeof loopCut>, string>;
    const thin = withShape(b, c.solid);
    kept(stretch([thin], [1], [0, 0], [1, 0], 0.5, 1)!);
    kept(stretch([thin], [1], [0, 0], [1, 0], 0.3, 1)!);
    expect(refusal(stretch([thin], [1], [0, 0], [1, 0], 0.06, 1)!, [thin])).toContain('Trop serré');
    // Taken under the ground by a platform that follows the slope: anything but deeper is allowed.
    const sunken = moveBy([low], [1], 0, 0, -6);
    kept(sunken);
    expect(refusal(moveBy(sunken, [1], 5, 0), sunken)).toBeNull();
    expect(refusal(moveBy(sunken, [1], 5, 0, 1), sunken)).toBeNull();
    const deep = shapeOf(sunken[0])!;
    expect(refusal([withShape(sunken[0], move(deep, [at(deep, 18, 0, -3), at(deep, 18, 12, -3)], [0, 0, -1]))], sunken)).toContain('sous le sol');
    expect(refusal(sunken.map((o) => ({ ...o })), [b], sunken)).toBeNull();
    const t = solidOf(b);
    expect(refusal([withShape(b, move(t, [at(t, 18, 0, 9)], [6000, 0, 0]))])).toContain('Trop loin');
    expect(refusal([withShape(b, move(t, [4, 5, 6, 7], [0, 0, 3000]))])).toContain('Trop haut');
  });
  it('random edits, turned and mirrored, all come back', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const b = turn([block(ELL)], [1], [3, 4], rnd() * 360)[0];
      const s = solidOf(b);
      const [p, q] = [Math.floor(rnd() * s.v.length), Math.floor(rnd() * s.v.length)];
      if (p === q) continue;
      // Often brought right onto another corner's place, or over it.
      const d = [0, 1, 2].map((k) => (rnd() < 0.5 ? s.v[q][k] - s.v[p][k] : (rnd() - 0.5) * 8)) as [number, number, number];
      const next = withShape(b, move(s, [p, (p + 6) % 12], d));
      if (wrong(shapeOf(next)!, 0) || refusal([next])) continue;
      n++;
      for (const list of [[next], mirror(turn([next], [1], [1, 1], rnd() * 90), [1], [0, 0], [rnd(), 1], false).blocks]) {
        if (refusal(list)) continue;
        expect(readProject(file(list)).project.shapesLost, `run ${i}`).toBeUndefined();
      }
    }
    expect(n).toBeGreaterThan(80);
  });
  it('a damaged one kept by the browser is counted, so that it is set aside and said', () => {
    const d = { corners: '', project: project([ridged()]) };
    const bad = JSON.parse(JSON.stringify(d));
    bad.project.blocks[0].shape.f.pop();
    expect(shapesGone(d, d)).toBe(0);
    expect(shapesGone(bad, { ...d, project: project([simple(ridged())]) })).toBe(1);
  });
  it('fits only its own volume', () => {
    const b = ridged();
    expect(fits(b)).toBe(true);
    expect(fits({ ...b, outline: ELL })).toBe(false);
    expect(floorRings(b, 0).length).toBe(1);
    expect(areaOf(b)).toBeCloseTo(216, 6);
  });
});
