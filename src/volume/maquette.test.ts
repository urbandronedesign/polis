import { describe, expect, it } from 'vitest';
import { makeFrame } from './frame';
import { merge } from '../data/trees/merge';
import { readOsm } from '../data/trees/osm';
import type { Pt } from './frame';
import { decorNote, heightOf, PEG, treesOf } from './maquette';
import { TREE_GROUPS } from '../map-layers/tree-style';
import { bareSeason, codesOf, isBare, isUnsure, joined, oneInk, paler, roadsOf, rootOf, runsOf, silhouette, speciesList, treeMarks } from './tree-draw';
import { N, cellAt, type Survey } from './roofs';
import type { Ground } from './site3d';
import { INK } from '../context/classes';
import { planMasse, siteSection, treeCodes, type DrawingInput } from './drawings';
import { oneBlock } from './model';

const frame = makeFrame(2.379, 48.859);
const ground: Ground = { z: new Float32Array(4).fill(40), n: 2, half: 200, source: 'test' };
const survey = (tops: [number, number, number][]): Survey => {
  const s: Survey = { z: new Float32Array(N * N).fill(40), own: new Uint16Array(N * N), roof: new Float32Array(N * N), trees: new Uint8Array(N * N), flown: null };
  for (const [x, y, h] of tops) for (let a = -1; a <= 1; a += 0.5) for (let b = -1; b <= 1; b += 0.5) {
    const i = cellAt([x + a, y + b]);
    s.z[i] = 40 + h - Math.hypot(a, b);
    s.trees[i] = 1;
  }
  return s;
};

const tree = (at: Pt, tags: Record<string, string> = {}) => {
  const [lon, lat] = frame.toLonLat(at);
  return merge(frame, [], readOsm({ elements: [{ type: 'node', id: 1, lon, lat, tags: { natural: 'tree', ...tags } }] })).trees[0];
};

describe('trees of the card model', () => {
  it('gives a mapped tree the height measured there, once', () => {
    const t = treesOf([tree([10, 10], { height: '14' })], survey([[10.5, 10, 15]]), ground);
    expect(t).toHaveLength(1);
    expect(t[0].height).toBeCloseTo(15, 0);
    expect(t[0].crown?.basis).toBe('estimated');
  });
  it('does not give a sapling the height of the crown above it', () => {
    const sapling = tree([10, 10], { height: '5', circumference: '0.2' });
    const [t] = treesOf([sapling], survey([[10.5, 10, 18]]), ground);
    expect(t.height).toBe(5);
    expect(t.lidar).toBeCloseTo(18, 0);
    // A plane tree of avenue Parmentier: 60 cm of girth, 8 m noted, 18 m measured under its neighbour.
    expect(heightOf({ girth: { value: 60, source: 'registre', basis: 'declared' }, height: { value: { min: 8, max: 8 }, source: 'registre', basis: 'declared' } }, 18)).toBe(8);
    expect(heightOf({ ...sapling, girth: { value: 150, source: 'registre', basis: 'declared' } }, 18)).toBe(18);
  });
  it('adds measured trees nobody mapped, without a species', () => {
    const t = treesOf([tree([10, 10], { species: 'Acer campestre' })], survey([[-50, 30, 9], [80, -20, 3]]), ground);
    expect(t).toHaveLength(2);
    expect(t[1].at[0]).toBeCloseTo(-50, 0);
    expect(t[1].record).toBeNull();
    expect(speciesList(t, codesOf(t)).map((s) => [s.code, s.count])).toEqual([['Ace.cam', 1], ['', 1]]);
  });
  it('never makes a second tree from the edge of a wide crown', () => {
    const wide = survey([]);
    for (let x = -9; x <= 9; x += 0.5) for (let y = -9; y <= 9; y += 0.5) if (Math.hypot(x, y) <= 9) { const i = cellAt([x, y]); wide.trees[i] = 1; wide.z[i] = 40 + 16 - Math.hypot(x, y) * 0.8; }
    expect(treesOf([tree([0, 0], { species: 'Platanus x hispanica', height: '15' })], wide, ground)).toHaveLength(1);
    expect(treesOf([], wide, ground)).toHaveLength(1);
  });
  it('marks a tree of unknown size with a peg, never a usual height', () => {
    const [t] = treesOf([tree([10, 10])], null, ground);
    expect(t).toMatchObject({ height: PEG, known: false, crown: null });
  });
  it('says how many heights are not known, and what is missing', () => {
    const d = { streets: [], water: [], greens: [], trees: [], forest: null, missing: ['eau (IGN)'] };
    const text = decorNote(d, treesOf([tree([0, 0]), tree([300, 0])], null, ground), false);
    expect(text).toContain('1 arbres');
    expect(text).toContain('1 sans hauteur connue');
    expect(text).toContain('Non récupéré : eau (IGN)');
    expect(text).not.toContain('LiDAR');
  });
});

describe('trees on drawings', () => {
  const row = (x: number, species: string) => tree([x, 0], { species, height: '12' });
  const trees = treesOf([row(0, 'Tilia cordata'), row(8, 'Tilia cordata'), row(16, 'Tilia cordata'), row(60, 'Tilia cordata'), row(24, 'Quercus ilex'), tree([90, 0])], null, ground);
  it('labels a row once, with its number, and never the unknown', () => {
    expect(runsOf(trees).map((r) => [r.key, r.trees.length])).toEqual([['tilia cordata', 3], ['tilia cordata', 1], ['quercus ilex', 1]]);
  });
  it('keeps each side of a carriageway to itself, and one label for a row with a gap', () => {
    const at = (p: [number, number][]) => treesOf(p.map(([x, y]) => tree([x, y], { species: 'Tilia cordata' })), null, ground);
    const both = at([[0, 0], [9, 0], [0, 10], [9, 10]]);
    const street = { line: [[-30, 5], [40, 5]] as Pt[], nature: 'Route à 1 chaussée' };
    expect(runsOf(both).map((r) => r.trees.length)).toEqual([4]);
    expect(runsOf(both, roadsOf([street])).map((r) => r.trees.length)).toEqual([2, 2]);
    expect(runsOf(both, roadsOf([{ ...street, nature: 'Sentier' }])).map((r) => r.trees.length)).toEqual([4]);
    const cross = roadsOf([{ line: [[5, -9], [5, 9]], nature: 'Rond-point' }]);
    expect(joined(both, cross).lines.every(([a, b]) => Math.sign(a[0] - 5) === Math.sign(b[0] - 5) || Math.min(a[1], b[1]) > 9)).toBe(true);
    const gap = at([[0, 0], [8, 0], [24, 0], [32, 0]]);
    expect(runsOf(gap).map((r) => r.trees.length)).toEqual([4]);
    expect(runsOf(gap, roadsOf([{ line: [[16, -9], [16, 9]], nature: null }])).map((r) => r.trees.length)).toEqual([2, 2]);
    // Two rows of a median, 9 m apart, with trees missing: two labels. A grove: one.
    const rows = at([0, 6, 12, 18, 36, 42, 48].flatMap((x): [number, number][] => [[x, 0], [x + 3, 9]]));
    expect(runsOf(rows).map((r) => r.trees.length)).toEqual([7, 7]);
    expect(runsOf(at([[0, 0], [7, 3], [2, 9], [10, 11], [15, 4], [6, 16], [14, 17]])).map((r) => r.trees.length)).toEqual([7]);
    // Not in line: another row.
    expect(runsOf(at([[0, 0], [8, 0], [16, 16], [16, 24]])).map((r) => r.trees.length)).toEqual([2, 2]);
  });
  it('gives a root circle of 15 m at most, and none to a coppiced tree', () => {
    const [t] = treesOf([tree([0, 0], { circumference: '6' })], null, ground);
    expect(rootOf(t)).toBe(15);
    expect(rootOf({ ...t, record: { ...t.record!, form: { label: 'semi libre, cépée', cut: false } } })).toBeNull();
    expect(rootOf({ ...t, record: { ...t.record!, doubtful: true } })).toBeNull();
  });
  it('makes no codes where no species is known', () => {
    expect(codesOf(treesOf([tree([0, 0]), tree([9, 0])], null, ground)).size).toBe(0);
  });
  it('fades the others when a species is pointed at', () => {
    const svg = treeMarks(trees, { line: 1, thin: { line: 0.6 }, dot: 0.2, pick: 'quercus ilex' });
    expect(svg.match(/opacity="0\.25"/g)).toHaveLength(2); // limes, and the unknown one
  });
  it('drops the leaves of deciduous trees only, from mid-November to the end of March', () => {
    expect(['2026-12-27', '2026-03-31', '2026-04-01', '2026-11-14', '2026-11-15'].map(bareSeason)).toEqual([true, true, false, false, true]);
    expect(trees.map((t) => isBare(t, true))).toEqual([true, true, true, true, false, false]);
    // Unknown foliage, and known size: neither bare nor in leaf.
    const [some] = treesOf([tree([0, 0], { height: '9' })], null, ground);
    expect([isBare(some, true), isUnsure(some, true), isUnsure(some, false), isUnsure(trees[4], true)]).toEqual([false, true, false, false]);
  });
  it('joins the trunks of a run by its shortest line, open at both ends', () => {
    const { lines, ends } = joined(trees.slice(0, 3));
    expect(lines).toHaveLength(2);
    expect(ends.slice(0, 2).map((e) => e.at[0]).sort((a, b) => a - b).map(Math.round)).toEqual([0, 16]);
  });
  it('draws a class of heights between its two limits', () => {
    const t = { ...trees[0], record: { ...trees[0].record!, height: { value: { min: 6, max: 10 }, source: 'registre' as const, basis: 'declared' as const } }, height: 8 };
    const s = silhouette(t);
    expect([s.low, s.high, Math.max(...s.crown.map((p) => p[1]))]).toEqual([6, 10, 6]);
  });
});

describe('species on the sheets', () => {
  const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  const seen = (x: number, y: number, tags: Record<string, string>) => tree([x, y], tags);
  const trees = treesOf([seen(12, 12, { species: 'Tilia cordata', height: '12' }), seen(20, 12, { species: 'Tilia cordata', height: '12' }), seen(-20, 12, { species: 'Platanus x hispanica', height: '16', diameter_crown: '10' }), seen(-30, -12, {})], null, ground);
  const sheet: DrawingInput = {
    format: 'A3', scale: 500, label: 'x', parcel: [sq(-6, -6, 12)], project: { blocks: oneBlock(sq(-5, -5, 10), 4, 3), baseZ: 40, testRule: false, testSides: [] }, solids: [], decor: null, trees, ground: null,
    sun: [0, -Math.SQRT1_2, Math.SQRT1_2], hour: '27/12/2026 à 12:00', winter: true,
  };
  const words = (svg: string) => svg.replace(/<[^>]+>/g, '|');
  it('counts each species in the key, the unknown too', () => {
    const t = words(planMasse(sheet));
    for (const s of ['Arbres existants : 4', 'Til.cor', 'Tilia cordata', 'Tilleul à petites', 'Platanus × hispanica', 'Platane commun', 'Essence non renseignée', 'Caducs']) expect(t).toContain(s);
  });
  it('labels every run at each scale, and counts the code that finds no place', () => {
    const codes = (scale: DrawingInput['scale']) => /<g id="codes-arbres">(.*?)<\/g>/.exec(planMasse({ ...sheet, scale }))?.[1] ?? '';
    expect(words(codes(500))).toContain('Til.cor × 2');
    for (const scale of [200, 500, 1000] as const) expect(words(codes(scale))).toContain('Pla.his');
    const run = treeCodes(trees, codesOf(trees), ([x, y]) => [x, -y], 1, 500, { x: -40, y: -40, w: 80, h: 80 });
    expect(run.missed).toBe(0);
    expect(treeCodes(trees, codesOf(trees), ([x, y]) => [x, -y], 1, 500, { x: -40, y: -40, w: 80, h: 80 }, [[-40, -40, 40, 40]]).missed).toBe(2);
    const three = treesOf([12, 20, 28].map((x) => seen(x, 12, { species: 'Tilia cordata', height: '12' })), null, ground);
    expect(words(planMasse({ ...sheet, trees: three, scale: 1000 }))).toContain('Til.cor × 3');
  });
  it('merges the crowns of a group in one mass at 1:1000', () => {
    const svg = planMasse({ ...sheet, scale: 1000 });
    expect(svg).toContain('<g opacity="0.8">');
    expect(planMasse(sheet)).not.toContain('<g opacity="0.8">');
    expect(words(svg)).toContain('Couronnes réunies');
  });
  it('prints in one ink: greys only', () => {
    for (const c of planMasse({ ...sheet, mono: true }).match(/#[0-9a-f]{6}/g)!) if (c !== INK) expect(c).toMatch(/^#(..)\1\1$/);
    expect(oneInk('<path stroke="#ac7d1b"/>')).not.toContain('ac7d1b');
    // The canopy stays lighter than a shadow, which prints near #c9.
    for (const g of TREE_GROUPS.filter((x) => x.id !== 'inconnu')) expect(parseInt(oneInk(paler(g.light)).slice(1, 3), 16)).toBeGreaterThan(0xdc);
  });
  it('keeps in the section a crown the line cuts from the front', () => {
    const before = (y: number) => words(siteSection({ ...sheet, trees: [{ ...trees[2], at: [-20, y] as Pt }] }, { a: [-40, 5], b: [40, 5] }, 1));
    expect(before(2)).toContain('Pla.his'); // crown of 5 m, 3 m before the line
    expect(before(-2)).not.toContain('Pla.his');
  });
  it('writes code and height over a tree of the section, and h ? when unknown', () => {
    const t = words(siteSection({ ...sheet, trees: [...trees, { ...trees[3], at: [0, 20] as Pt }] }, { a: [-40, 5], b: [40, 5] }, 1));
    expect(t).toContain('Til.cor 12 m');
    expect(t).toContain('? h ?');
  });
  it('neither names nor counts, in a section, a tree hidden by the building that is cut', () => {
    const wall = (top: number) => [{ rings: [sq(8, -4, 16)], base: 40, top, box: [8, -4, 24, 12] }] as unknown as DrawingInput['solids'];
    const cut = (solids: DrawingInput['solids']) => words(siteSection({ ...sheet, scale: 200, solids, trees: trees.map((t) => ({ ...t, at: [t.at[0], 15] as Pt })) }, { a: [-40, 5], b: [40, 5] }, 1));
    expect(cut(wall(43))).toContain('Til.cor 12 m');
    expect(cut(wall(75))).not.toContain('Til.cor');
  });
  it('writes each attribute once: a sheet must open in a drawing program', () => {
    const slope: Ground = { z: Float32Array.from({ length: 81 * 81 }, (_, i) => 40 + (i % 81) * 0.5), n: 81, half: 200, source: 'test' };
    for (const svg of [planMasse({ ...sheet, ground: slope }), siteSection({ ...sheet, ground: slope }, { a: [-40, 5], b: [40, 5] }, 1)]) {
      const twice = [...svg.matchAll(/<\w+([^>]*)>/g)].filter((m) => { const names = [...m[1].matchAll(/([\w:-]+)="/g)].map((x) => x[1]); return new Set(names).size < names.length; });
      expect(twice.map((m) => m[0])).toEqual([]);
      expect(svg.match(/"[a-z-]+=/g)).toBeNull(); // a missing space, and the file no longer opens
    }
  });
});
