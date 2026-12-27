import { describe, it, expect } from 'vitest';
import { makeFrame, signedArea, type Pt } from '../volume/frame';
import type { Ground, Neighbour } from '../volume/site3d';
import { contours, labelPoint, solid } from './geometry';
import { placing, toLambert93 } from './lambert';
import { LAYERS, dxfName, siteDxf, type DxfSite } from './site';
import { createDxf, type P3 } from './writer';

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const hole = (...a: [number, number, number, number]) => rect(...a).reverse();

/** Enclosed volume, and edges that are not shared by exactly two faces in opposite directions. */
function check({ pts, faces }: { pts: P3[]; faces: number[][] }) {
  let volume = 0;
  const edges = new Map<string, number>();
  for (const f of faces.map((q) => q.map((k) => (k < 0 ? ~k : k)))) {
    f.forEach((a, i) => {
      const b = f[(i + 1) % f.length];
      const [key, d] = a < b ? [`${a}/${b}`, 1] : [`${b}/${a}`, -1];
      edges.set(key, (edges.get(key) ?? 0) + d);
    });
    for (let i = 1; i + 1 < f.length; i++) {
      const [a, b, c] = [pts[f[0]], pts[f[i]], pts[f[i + 1]]];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  return { volume, open: [...edges.values()].filter(Boolean).length };
}

interface Ent { type: string; layer: string; codes: [number, string][] }
function parse(dxf: string) {
  const lines = dxf.split('\r\n');
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([Number(lines[i]), lines[i + 1]]);
  const from = pairs.findIndex(([c, v]) => c === 2 && v === 'ENTITIES');
  const ents: Ent[] = [];
  for (const [c, v] of pairs.slice(from + 1)) {
    if (c === 0 && v === 'ENDSEC') break;
    if (c === 0) ents.push({ type: v, layer: '', codes: [] });
    else {
      const e = ents[ents.length - 1];
      if (c === 8) e.layer = v;
      e.codes.push([c, v]);
    }
  }
  return { pairs, ents, on: (l: { name: string }, type?: string) => ents.filter((e) => e.layer === l.name && (!type || e.type === type)) };
}
const all = (e: Ent, c: number) => e.codes.filter(([k]) => k === c).map(([, v]) => v);
const ring = (e: Ent): Pt[] => { const y = all(e, 20); return all(e, 10).map((x, i) => [Number(x), Number(y[i])]); };

const slope: Ground = { n: 5, half: 200, source: 'LiDAR HD', z: Float32Array.from({ length: 25 }, (_, k) => 40.5 + (k % 5)) };
const near = (p: Partial<Neighbour>): Neighbour => ({ ring: rect(30, 0, 20, 10), holes: [], height: 15, groundZ: 41, onParcel: false, ...p });
const base: DxfSite = {
  parcelId: '75111 000 AB 0012',
  frame: makeFrame(2.37896, 48.85911),
  parcel: [{ ring: rect(-15, -10, 30, 20), holes: [] }],
  site: { neighbours: [], ground: slope },
  project: { blocks: [{ id: 1, outline: rect(-10, -8, 20, 16), holes: [hole(-4, -3, 8, 6)], from: 0, levels: 4, floorH: 3 }], baseZ: 42.35, testRule: false, testSides: [] },
  date: new Date('2026-12-27T12:00'),
};
const notes = (d: ReturnType<typeof parse>) => d.on(LAYERS.info).map((e) => all(e, 1)[0]).join('\n');

describe('Lambert-93', () => {
  // Reference values: PROJ (pyproj), EPSG:4326 to EPSG:2154.
  it('agrees with PROJ', () => {
    const [e, n] = toLambert93([2.37896, 48.85911]);
    expect(e).toBeCloseTo(654434.6358, 3);
    expect(n).toBeCloseTo(6862298.5753, 3);
    expect(toLambert93([3, 46.5])).toEqual([expect.closeTo(700000, 3), expect.closeTo(6600000, 3)]);
  });
  it('turns true north to grid north, so that a plain move is enough', () => {
    for (const [lon, lat] of [[2.37896, 48.85911], [-4.486, 48.39], [7.75, 48.58], [5.37, 43.3]]) {
      const f = makeFrame(lon, lat);
      const p = placing(f);
      expect(p.origin.every(Number.isInteger)).toBe(true);
      expect(p.convergence).toBeCloseTo((lon - 3) * 0.7256, 2);
      const [x, y] = p.place([0, 100]);
      const [e, n] = toLambert93(f.toLonLat([0, 100]));
      expect(Math.hypot(x + p.origin[0] - e, y + p.origin[1] - n)).toBeLessThan(0.11);
      expect(p.error).toBeLessThan(0.3);
      const [a, b] = [p.place([0, 0]), p.place([12, 0])];
      expect(Math.hypot(b[0] - a[0], b[1] - a[1])).toBeCloseTo(12, 9);
    }
  });
});

describe('shapes', () => {
  it('closes a volume with courtyards and turns its faces outwards', () => {
    // Courtyards in line with each other, square to the axes and turned.
    for (const angle of [0, 0.1, 0.7853981633974483, 1.234]) {
      const turn = (r: Pt[]) => r.map(([x, y]): Pt => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]);
      for (const holes of [[hole(2, 2, 4, 4), hole(10, 2, 5, 5)], [hole(2, 2, 3, 3), hole(7, 2, 3, 3), hole(12, 2, 3, 3), hole(2, 6, 3, 3), hole(7, 6, 3, 3)]]) {
        const s = solid(turn(rect(0, 0, 20, 10)), holes.map(turn), 3, 9);
        const area = 200 + holes.reduce((a, h) => a + signedArea(h), 0);
        expect(check(s)).toEqual({ volume: expect.closeTo(area * 6, 6), open: 0 });
      }
    }
  });
  it('stays closed when a wall has a point in its middle', () => {
    const s = solid([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]], [], 0, 3);
    expect(check(s)).toEqual({ volume: expect.closeTo(300, 6), open: 0 });
  });
  it('writes labels in the building, not in its courtyard', () => {
    const [x, y] = labelPoint([rect(0, 0, 20, 20), hole(5, 5, 10, 10)]);
    expect(x > 0 && x < 20 && y > 0 && y < 20 && !(x > 5 && x < 15 && y > 5 && y < 15)).toBe(true);
  });
  it('draws contour lines where the slope reaches them', () => {
    const c = contours(slope, 1);
    expect(c.map((l) => l.z)).toEqual([41, 42, 43, 44]);
    for (const l of c) {
      expect(l.closed).toBe(false);
      for (const p of l.pts) expect(p[0]).toBeCloseTo((l.z - 40.5) * 100 - 200, 3);
      const ys = l.pts.map((p) => p[1]);
      expect([Math.min(...ys), Math.max(...ys)]).toEqual([-200, 200]);
    }
  });
  it('closes the contour of a hill', () => {
    const hill: Ground = { ...slope, z: Float32Array.from({ length: 25 }, (_, k) => (k === 12 ? 50 : 40)) };
    const c = contours(hill, 5).filter((l) => l.z === 45);
    expect(c).toHaveLength(1);
    expect(c[0].closed).toBe(true);
  });
});

describe('the DXF file', () => {
  it('is in metres, near the origin, and says where it belongs', () => {
    const text = siteDxf(base);
    const d = parse(text);
    const at = d.pairs.findIndex(([, v]) => v === '$INSUNITS');
    expect(d.pairs[at + 1]).toEqual([70, '6']);
    expect(d.pairs.every(([c]) => Number.isInteger(c))).toBe(true);
    const far = d.ents.flatMap((e) => ring(e)).flat().filter((v) => Math.abs(v) > 400);
    expect(far).toEqual([]);
    expect(notes(d)).toContain('E 654435  N 6862299');
    expect(notes(d)).toContain('42,35 m NGF');
    expect(notes(d)).toContain('0,45° à droite de Y');
    expect(notes(d)).toContain('Cadastre indicatif');
    expect(notes(d)).toContain('Licence Ouverte');
    expect(notes(d)).toContain('27/12/2026');
    expect(text).toContain('$CUSTOMPROPERTYTAG\r\n1\r\nOrigine Lambert-93 E (m)\r\n9\r\n$CUSTOMPROPERTY\r\n1\r\n654435\r\n');
  });
  it('keeps every handle unique', () => {
    const { pairs } = parse(siteDxf({ ...base, site: { ...base.site, neighbours: [near({})] } }));
    const seed = pairs.findIndex(([, v]) => v === '$HANDSEED');
    const h = pairs.filter(([c], i) => i !== seed + 1 && (c === 5 || c === 105)).map(([, v]) => v);
    expect(new Set(h).size).toBe(h.length);
    expect(Math.max(...h.map((v) => parseInt(v, 16)))).toBeLessThan(parseInt(pairs[seed + 1][1], 16));
  });
  it('draws the project with its courtyard, at real size and height', () => {
    const d = parse(siteDxf(base));
    expect(signedArea(ring(d.on(LAYERS.projectFootprint)[0]))).toBeCloseTo(320, 1);
    expect(Math.abs(signedArea(ring(d.on(LAYERS.projectYard)[0])))).toBeCloseTo(48, 1);
    const z = new Set(d.on(LAYERS.projectFloors).map((e) => Number(all(e, 38)[0])));
    expect([...z]).toEqual([0, 3, 6, 9, 12]);
    expect(d.on(LAYERS.projectVolume, 'POLYLINE')).toHaveLength(1);
  });
  it('never gives a height to a building without one', () => {
    const d = parse(siteDxf({ ...base, site: { ...base.site, neighbours: [near({ height: null }), near({ height: 0, ring: rect(60, 0, 10, 10) })] } }));
    expect(d.on(LAYERS.volume)).toHaveLength(0);
    expect(d.on(LAYERS.footprint)).toHaveLength(2);
    const flat = d.on(LAYERS.noHeight, 'LWPOLYLINE');
    expect(flat.map((e) => Number(all(e, 38)[0]))).toEqual([-1.35, -1.35]);
    expect(all(d.on(LAYERS.noHeight, 'TEXT')[0], 1)).toEqual(['hauteur inconnue']);
    expect(notes(d)).toContain('2 sans hauteur connue');
  });
  it('puts a building without altitude on the terrain, or says it cannot', () => {
    const neighbours = [near({ groundZ: NaN, ring: rect(0, 0, 100, 10) })];
    const on = parse(siteDxf({ ...base, site: { ...base.site, neighbours } }));
    const z = on.on(LAYERS.volume, 'VERTEX').filter((e) => all(e, 70)[0] === '192').map((e) => Number(all(e, 30)[0]));
    expect([Math.min(...z), Math.max(...z)]).toEqual([expect.closeTo(0.15, 3), expect.closeTo(15.15, 3)]);
    const off = parse(siteDxf({ ...base, site: { neighbours, ground: null } }));
    expect(off.on(LAYERS.volume)).toHaveLength(0);
    expect(off.on(LAYERS.noGround).length).toBeGreaterThan(0);
    expect(notes(off)).toContain('Terrain : non reçu');
  });
  it('switches the existing building off, apart from the neighbours', () => {
    const d = parse(siteDxf({ ...base, site: { ...base.site, neighbours: [near({ onParcel: true })] } }));
    expect(d.on(LAYERS.volume)).toHaveLength(0);
    expect(d.on(LAYERS.ownVolume, 'POLYLINE')).toHaveLength(1);
    const k = d.pairs.findIndex(([c, v]) => c === 2 && v === LAYERS.ownVolume.name);
    expect(d.pairs.slice(k, k + 3)).toContainEqual([62, '-30']);
  });
  it('admits an unknown altitude, an empty drawing and missing neighbours', () => {
    const d = parse(siteDxf({ ...base, site: { neighbours: [], ground: null }, project: { ...base.project, blocks: [], baseZ: 0 } }));
    expect(notes(d)).toContain('altitude NGF inconnue');
    expect(notes(d)).toContain('aucun bâtiment reçu');
    expect(notes(d)).toContain('aucun volume dessiné');
  });
  it('refuses a broken coordinate and cleans what DXF would read as a command', () => {
    expect(() => createDxf([]).polyline({ name: 'a', color: 1 }, [[NaN, 0]])).toThrow();
    const d = createDxf([]);
    d.text({ name: 'é/à', color: 1 }, [0, 0], 1, 'a\n%%c\\P^J²');
    const e = parse(d.toString()).ents.filter((x) => x.type === 'TEXT')[0];
    expect(e.layer).toBe('é-à');
    expect(all(e, 1)[0]).toBe('a % %c/P J²');
    expect(dxfName('75111 000 AB 0012')).toBe('polis-75111-000-AB-0012.dxf');
  });
});
