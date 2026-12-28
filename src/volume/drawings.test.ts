import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { capMeshes } from './maquette-scene';
import { planMasse, reliefLines, sectionBody, siteSection, wallAt, type DrawingInput } from './drawings';
import { axes, crossings, facing, firstCut, onBoard, sliceSite } from './section';
import { buildingAt, joined, standingOn } from './groups';
import type { Pt } from './frame';
import { oneBlock } from './model';
import { cast, castOnGround, onGround, onRoof, runOf, type Solid } from './shade';
import { pathsArea } from './shape';

const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const solid = (r: Pt[], base: number, top: number, holes: Pt[][] = []): Solid => ({ rings: [r, ...holes], base, top, own: false, box: [r[0][0], r[0][1], r[2][0], r[2][1]] });
const south45: [number, number, number] = [0, -Math.SQRT1_2, Math.SQRT1_2];

describe('shadows in plan', () => {
  it('runs north, one metre a metre, when the sun is due south at 45°', () => {
    const run = runOf(south45)!;
    expect(run[0]).toBeCloseTo(0);
    expect(run[1]).toBeCloseTo(1);
    // 10 × 10 block, 6 m high: itself plus 6 m to the north.
    expect(pathsArea(onGround([solid(sq(0, 0, 10), 40, 46)], run, null))).toBeCloseTo(160, 1);
  });
  it('lights a wide courtyard and fills a narrow one', () => {
    const run = runOf(south45)!;
    const hole = (s: number): Pt[] => [...sq(5, 5, s)].reverse();
    const lit = (s: number, top: number) => 26 * 26 - pathsArea(onGround([solid(sq(0, 0, 20), 0, top, [hole(s)])], run, null)) - (26 * 26 - 20 * (20 + top));
    expect(lit(10, 4)).toBeCloseTo(60, 1);
    expect(lit(3, 4)).toBeCloseTo(0, 1);
  });
  it('falls on lower roofs only, shortened by their height', () => {
    const run = runOf(south45)!;
    const [low, high] = [solid(sq(0, 10, 10), 0, 6), solid(sq(0, 0, 10), 0, 10)];
    expect(pathsArea(onRoof(low, [low, high], run))).toBeCloseTo(40, 1);
    expect(onRoof(high, [low, high], run)).toEqual([]);
  });
  it('gives no shadow under the horizon nor for a flat thing', () => {
    expect(runOf([0, -1, 0.02])).toBeNull();
    expect(cast(solid(sq(0, 0, 10), 5, 5), [0, 1], 5)).toEqual([]);
  });
});

describe('drawings', () => {
  it('cuts a building with a courtyard in two', () => {
    expect(crossings([sq(0, 0, 20), [...sq(5, 5, 10)].reverse()], [-5, 10], [1, 0])).toEqual([[5, 10], [20, 25]]);
  });
  const input: DrawingInput = {
    format: 'A3', scale: 500, label: '75111 BL 0012', parcel: [sq(-6, -6, 12)], project: { blocks: oneBlock(sq(-5, -5, 10), 4, 3), baseZ: 38, testRule: false, testSides: [] },
    solids: [solid(sq(10, -5, 10), 38, 55), solid(sq(-30, -5, 10), 38, 38)], decor: null, trees: [], ground: null, sun: south45, hour: '21/06/2026 à 12:00',
  };
  it('draws at scale, with its limits written on it', () => {
    const svg = planMasse(input);
    expect(svg).toContain('width="420mm"');
    expect(svg).toContain('matrix(2 0 0 -2');
    for (const t of ['Échelle 1:500', '+12,00', '50,00 NGF', 'non vérifié au PLU', '1 bâtiment sans', 'Rues, parcs et arbres : non']) expect(svg.replace(/<\/text><text[^>]*>/g, ' ')).toContain(t);
    expect(svg).not.toContain('OpenStreetMap'); // nothing of it is drawn here: only sources that answered are named
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
  });
  it('writes the title block typed, readable on a wall, and leaves empty what was not typed', () => {
    const typed = { ...input, place: '93 rue Sedaine', title: 'Atelier', author: 'A. Martin', group: 'G2, mars' };
    for (const format of ['A3', 'A4'] as const) {
      const k = format === 'A3' ? 1.15 : 1;
      for (const svg of [planMasse({ ...typed, format }), siteSection({ ...typed, format }, firstCut([0, 0], [0, -20]), 1)]) {
        for (const t of ['>93 rue Sedaine<', '>Atelier<', '>A. Martin<', '>G2, mars<']) expect(svg).toContain(t);
        const words = svg.slice(svg.indexOf('<g id="textes">'));
        const sizes = [...words.matchAll(/font-size="([\d.]+)"/g)].map((m) => +m[1]);
        expect(Math.min(...sizes)).toBeGreaterThanOrEqual(+(2.62 * k).toFixed(2));
      }
    }
    expect(planMasse(input)).not.toContain('>A. Martin<');
  });
  it('puts the street on the left of the first section, and says where one looks', () => {
    const svg = siteSection(input, firstCut([0, 0], [0, -20]), 1).replace(/<\/text><text[^>]*>/g, ' ');
    expect(svg).toContain('A au sud, A’ au nord, regard vers l’ouest');
    expect(svg).toContain('12,00 m');
    expect(svg).not.toContain('MULTIPLIÉES');
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    expect(siteSection(input, firstCut([0, 0], [0, -20]), 5)).toContain('HAUTEURS MULTIPLIÉES PAR 5');
  });
  it('marks the cut and what was taken away, and names the shadows it draws', () => {
    const cut = firstCut([0, 0], [20, 0]);
    expect(cut.a[0]).toBeLessThan(cut.b[0]);
    const more = { ...input, cut, gone: [solid(sq(-6, -6, 11), 38, 50)], hour: null };
    const svg = planMasse(more).replace(/<\/text><text[^>]*>/g, ' ');
    for (const t of ['trait-de-coupe', 'supprimé dans ce dessin', 'conventionnelles', 'Trait de coupe', 'Auteur']) expect(svg).toContain(t);
    expect(planMasse(input)).not.toContain('supprimé');
    expect(siteSection(more, cut, 1)).toContain('supprimé dans');
  });
  const street = { name: 'Rue X', nature: null, line: [[-10, -50], [-10, 50]] as Pt[], width: 6 };
  const decor = { streets: [street], greens: [], water: [], trees: [], missing: [] } as unknown as DrawingInput['decor'];
  const across = { a: [-40, 0] as Pt, b: [40, 0] as Pt };
  const facingFront = [solid(sq(-30, -5, 10), 38, 50)];
  const at = (x: number, more: Partial<DrawingInput> = {}) => siteSection({ ...input, solids: facingFront, decor, project: { ...input.project, blocks: oneBlock(sq(x, -5, 10), 4, 3) }, ...more }, across, 1);
  it('measures a street from the limit of the parcel, whatever the project does, and the setback apart', () => {
    // Opposite front at -20, limit of the parcel at -6.
    for (const [x, own] of [[-6, null], [-5, 'Retrait 1,0 m'], [-3.1, 'Retrait 2,9 m'], [-7.5, 'Débord 1,5 m']] as const) {
      const svg = at(x);
      expect(svg).toContain('>Rue X<');
      expect(svg).toContain('>14,0 m<');
      if (own) expect(svg).toContain(`>${own}<`);
      else expect(svg).not.toMatch(/Retrait|Débord/);
    }
    // Also with the street on the right.
    const right = siteSection({ ...input, solids: [solid(sq(20, -5, 10), 38, 50)], decor: { ...decor!, streets: [{ ...street, line: [[10, -50], [10, 50]] }] } }, across, 1);
    expect(right).toContain('>14,0 m<');
    expect(right).toContain('>Retrait 1,0 m<');
  });
  it('says what the distance is measured between, garden or not, and never calls it the street’s width', () => {
    expect(at(-5)).toContain('>entre façade et limite<');
    expect(at(-5).replace(/<\/text><text[^>]*>/g, ' ')).toContain('Ce n’est pas la largeur légale de la rue');
    // Two neighbours face each other, the parcel is further on.
    const both = siteSection({ ...input, solids: [solid(sq(-60, -5, 10), 38, 50), solid(sq(-30, -5, 10), 38, 50)], decor: { ...decor!, streets: [{ ...street, line: [[-40, -50], [-40, 50]] }] } }, { a: [-70, 0], b: [40, 0] }, 1);
    expect(both).toContain('>entre façades<');
    expect(both).toContain('>20,0 m<');
  });
  it('gives no distance across two streets, even when the other has no name', () => {
    const streets = (name: string | null) => ({ decor: { ...decor!, streets: [street, { ...street, name, line: [[-16, -50], [-16, 50]] as Pt[] }] } });
    for (const name of ['Rue Y', null]) {
      const svg = at(-5, streets(name));
      expect(svg).toContain('Rue X<');
      expect(svg).not.toContain('>14,0 m<');
    }
    expect(at(-5, streets('Rue X'))).toContain('>14,0 m<'); // the two sides of one street
  });
  it('says so when the cut meets the street, or the limit, at a slant', () => {
    const slant = { a: [-40, -20] as Pt, b: [40, 20] as Pt };
    const svg = siteSection({ ...input, solids: [solid(sq(-40, -28, 20), 38, 50)], decor, project: { ...input.project, blocks: oneBlock(sq(-3, -5, 10), 4, 3) } }, slant, 1);
    expect(svg).toContain('>entre façade et limite, le long de la coupe<');
    expect(svg).toMatch(/>Retrait \d,\d m le long de la coupe</);
    expect(at(-5)).not.toContain('le long de la coupe<');
  });
  it('gives no width when the limit is not met on the side of the project', () => {
    const svg = at(-5, { parcel: [sq(-6, 20, 12)] });
    expect(svg).toContain('>Rue X<');
    expect(svg).not.toMatch(/>\d+,\d m</);
    expect(svg).not.toContain('Retrait');
  });
  it('keeps the names of the trees off the height of the project', () => {
    const tree = (x: number) => ({ at: [x, 8] as Pt, height: 5, known: true, lidar: 5, crown: { radius: 2, basis: 'given' } }) as unknown as DrawingInput['trees'][number];
    const words = (svg: string) => [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*>(5 m|12,00 m)</g)].map((m) => ({ x: +m[1], y: +m[2], s: m[3] }));
    const seen = words(at(-5, { trees: Array.from({ length: 12 }, (_, i) => tree(4 + i)), project: { ...input.project, blocks: oneBlock(sq(-5, -5, 10), 4, 3) } }));
    const h = seen.find((w) => w.s === '12,00 m')!;
    expect(h).toBeDefined();
    expect(seen.filter((w) => w.s === '5 m').length).toBeGreaterThan(0);
    // The height starts at its x and is about 9.7 mm long; a tree's name is centred on its own, 3 mm long.
    expect(seen.filter((w) => w.s === '5 m' && Math.abs(w.y - h.y) < 1.7 && w.x + 1.5 > h.x && w.x - 1.5 < h.x + 9.7)).toEqual([]);
  });
  it('says so when the line is off the loaded land', () => {
    expect(onBoard({ a: [-300, 250], b: [300, 250] })).toBeNull();
    expect(siteSection(input, { a: [-300, 250], b: [300, 250] }, 1)).toContain('hors du terrain');
  });
});

describe('section and relief', () => {
  // A plane rising 1 m every 20 m eastwards.
  const slope = { n: 41, half: 200, source: 'test', z: Float32Array.from({ length: 41 * 41 }, (_, i) => 40 + ((i % 41) * 10) / 20) };
  it('follows the ground', () => {
    const { earth } = sliceSite({ a: [-100, 0], b: [100, 0] }, [0, 200], [], { blocks: [], baseZ: 0, testRule: false, testSides: [] }, slope);
    expect(earth[0][1]).toBeCloseTo(45);
    expect(earth[earth.length - 1][1]).toBeCloseTo(55);
  });
  it('draws a contour every metre on a real slope, every half metre on flat land', () => {
    expect(reliefLines(slope).step).toBe(1);
    expect(reliefLines({ ...slope, z: slope.z.map((v) => 40 + (v - 40) / 5) }).step).toBe(0.5);
    const l = reliefLines(slope).lines.find((x) => Math.abs(x.z - 50) < 1e-6)!;
    expect(l.main).toBe(true);
    expect(l.pts.every((p) => Math.abs(p[0]) < 0.01)).toBe(true);
  });
});

describe('one lopsided scene, cut along x', () => {
  // Ground rising eastwards; one house north of the line, one south, one on it; the project held above the datum.
  const slope = { n: 41, half: 200, source: 'test', z: Float32Array.from({ length: 41 * 41 }, (_, i) => 40 + ((i % 41) * 10) / 20) };
  const cut = { a: [-60, 0] as Pt, b: [60, 0] as Pt };
  const [north, south, on] = [solid(sq(-40, 10, 8), 48, 61), solid(sq(30, -30, 8), 51, 77), solid(sq(-20, -4, 8), 49, 58)];
  const project = { blocks: oneBlock(sq(10, -5, 10), 2, 3), baseZ: 53, testRule: false, testSides: [] };
  const o: DrawingInput = { format: 'A3', scale: 500, label: 'x', parcel: [sq(8, -8, 16)], project, solids: [north, south, on], decor: null, trees: [], ground: slope, sun: south45, hour: 'x' };
  const area = { x: 0, y: 0, w: 400, h: 300 };
  const heights = (ex: number) => [...sectionBody(o, cut, area, 2, 1, ex).matchAll(/<path d="M([\d.-]+) ([\d.-]+)H([\d.-]+)V([\d.-]+)H/g)].map((m) => ({ x: +m[1], wide: +m[3] - +m[1], tall: +m[2] - +m[4] }));

  it('opens the right faces, at their own altitude, north staying behind', () => {
    const caps = capMeshes(cut, o.solids, project, slope, 50);
    const box = (name: string) => new THREE.Box3().setFromObject(caps.children.find((c) => c.name === name)!);
    expect([box('voisins').min.x, box('voisins').max.x]).toEqual([-20, -12]);
    expect(box('voisins').max.y).toBeCloseTo(8);
    expect([box('projet').min.x, box('projet').max.x, box('projet').min.y, box('projet').max.y]).toEqual([10, 20, 3, 9]);
    const turned = capMeshes({ a: [0, -60], b: [0, 60] }, [solid(sq(-4, 20, 8), 48, 61)], project, slope, 50);
    const t = new THREE.Box3().setFromObject(turned.children.find((c) => c.name === 'voisins')!);
    expect([t.min.z, t.max.z]).toEqual([-28, -20]);
  });
  it('draws beyond only what one looks at, and really multiplies heights', () => {
    // 13 m of the north house; the south one, 26 m tall, stands behind the reader.
    const x = 200 + (-40 - 0) * 2;
    expect(heights(1).some((r) => Math.abs(r.x - x) < 0.1 && Math.abs(r.wide - 16) < 0.1)).toBe(true);
    expect(heights(1).some((r) => Math.abs(r.x - (200 + 60)) < 0.1 && Math.abs(r.wide - 16) < 0.1)).toBe(false);
    // The project's own slice is an outline, whose top follows its roof.
    const mine = (ex: number) => {
      const pts = [.../ d="M([^"HZ]+)Z" stroke-linejoin="round" fill="#dfe8f0"/.exec(sectionBody(o, cut, area, 2, 1, ex))![1].split('L')].map((p) => p.split(' ').map(Number));
      const [xs, ys] = [0, 1].map((k) => pts.map((p) => p[k]));
      expect([Math.min(...xs), Math.max(...xs)]).toEqual([220, 240]);
      return { tall: Math.max(...ys) - Math.min(...ys) };
    };
    expect(mine(1).tall).toBeCloseTo(12);
    expect(mine(2).tall).toBeCloseTo(24);
  });
  it('shows the project standing behind the line', () => {
    const svg = siteSection(o, { a: [-60, -20], b: [60, -20] }, 1);
    expect(svg).toContain('Projet, au-delà');
    expect(svg).toContain('fill="#dfe8f0" stroke');
  });
  it('warns when the sheet is too low', () => {
    expect(siteSection({ ...o, scale: 200 }, cut, 5).replace(/<\/text><text[^>]*>/g, ' ')).toContain('DÉPASSE LA FEUILLE');
    expect(siteSection(o, cut, 1)).not.toContain('DÉPASSE');
  });
  it('lengthens shadows down a slope, whichever corner comes first', () => {
    // Sun in the east at 45°, shadow going west, downhill 5 %: 12 m high gives 12 / 0.95.
    const s = solid(sq(-5, -5, 10), 45, 57);
    const low = { ...slope, z: slope.z.map((v) => v - 5) };
    const end = (r: Solid) => Math.min(...castOnGround(r, [-1, 0], low).flat().map((p) => p[0]));
    expect(end(s)).toBeCloseTo(-5 - 12 / 0.95, 1);
    const first = s.rings[0];
    expect(end({ ...s, rings: [[...first.slice(2), ...first.slice(0, 2)]] })).toBeCloseTo(end(s), 6);
  });
});

describe('buildings taken together', () => {
  const b = (x: number, y: number) => ({ ring: sq(x, y, 10), holes: [], height: 10, groundZ: 0, onParcel: false });
  const all = [b(0, 0), b(10.4, 0), b(20.8, 0), b(40, 0)];
  it('takes a row, and stops at the street', () => expect(joined(all, 0).sort()).toEqual([0, 1, 2]));
  it('takes what stands on a parcel', () => expect(standingOn(all, [sq(9, -5, 23)])).toEqual([1, 2]));
  it('finds the building under a point', () => { expect(buildingAt(all, [45, 5])).toBe(3); expect(buildingAt(all, [35, 5])).toBe(-1); });
});

describe('first section', () => {
  it('crosses the nearest street squarely, wherever its line starts', () => {
    const street: Pt[] = [[-40, -30], [40, 10]];
    const { u } = axes(firstCut([0, 0], facing([0, 0], [[[-50, 80], [50, 80]], street])));
    expect(Math.abs(u[0] * 80 + u[1] * 40)).toBeLessThan(1e-6);
    // A façade line beside the parcel still gives the street's own direction.
    const aside = axes(firstCut([0, 0], facing([0, 0], [[[5, -10], [15, -10]]])));
    expect(Math.abs(aside.u[0])).toBeLessThan(1e-6);
    expect(facing([0, 0], [[[0, 200], [50, 200]]])).toBeUndefined();
  });
});

describe('what stands behind the section line', () => {
  it('an L is not its box: a tree in its corner is before the far wing', () => {
    const l: Pt[] = [[0, -5], [4, -5], [4, 10], [20, 10], [20, 14], [0, 14]];
    expect(wallAt(l, 12)).toBeCloseTo(10);
    expect(wallAt(l, 2)).toBeCloseTo(14); // the cut goes through this wing: only its back wall is behind
    expect(wallAt(l, 30)).toBe(Infinity);
  });
});
