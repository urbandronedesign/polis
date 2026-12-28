// Samples: a few lines cut from the publishers' real answers of 27/12/2026, around 93 rue Sedaine (Paris 11e).
import { describe, expect, it } from 'vitest';
import { makeFrame } from '../../../volume/frame';
import { areaIn, type Poly } from '../../geo';
import { maps } from '../environnement';
import { between, lambert2e, readGrid } from './air';
import { crown, readClasses, unseen, winter } from './canopy';
import { kindOf, readGreens } from './green';
import { BANDS, loudest, readBands, readZones } from './noise';
import { at, contour, gridOver, paint, percent, rank, share, simplify } from './shared';
import { classOf, commonest, describe as tell, readTrees } from './trees';

const frame = makeFrame(2.37896, 48.85911);
const everywhere = { x0: -9999, y0: -9999, x1: 9999, y1: 9999 };
const square = (x0: number, y0: number, x1: number, y1: number): Poly => ({ ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes: [] });

describe('Grand Paris noise (GML)', () => {
  const PARIS = '48.859811 2.377287 48.859826 2.377204 48.859866 2.377263 48.859811 2.377287 ';
  const zone = (id: string, legend: string, list = PARIS, tag = (s: string) => s) => `<wfs:member><ms:Z><ms:geometry><gml:Polygon gml:id=".2"><gml:exterior><gml:LinearRing>
<gml:posList srsDimension="2">${list}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></ms:geometry>
<ms:${tag('idzonbruit')}>${id}</ms:${tag('idzonbruit')}><ms:${tag('legende')}>${legend}</ms:${tag('legende')}></ms:Z></wfs:member>`;
  const answer = (members: string[], matched = members.length) => `<?xml version='1.0' encoding="UTF-8" ?>
<wfs:FeatureCollection timeStamp="2026-12-27T02:51:33" numberMatched="${matched}" numberReturned="${members.length}">${members.join('')}
</wfs:FeatureCollection>\n\n`;

  it('reads level and outline, latitude first', () => {
    const [z] = readZones(answer([zone('ZBR2022075130029325.R-000-A-LD55', '55')]), frame, 'LD');
    expect(z.from).toBe(55);
    expect(z.poly.ring).toHaveLength(3);
    // 1.68 thousandths of a degree west, 0.7 north.
    expect(z.poly.ring.every(([x, y]) => x < -115 && x > -135 && y > 70 && y < 90)).toBe(true);
    expect(areaIn(z.poly, everywhere)).toBeCloseTo(16, -1);
  });
  it('reads Seine-Saint-Denis, whose names are in capitals', () => {
    const gml = answer([zone('ZBR2022093130029325.R-000-A-LD65', '65', '48.862203 2.414606 48.862226 2.414475 48.862614 2.414570 48.862203 2.414606 ', (s) => s.toUpperCase())]);
    expect(readZones(gml, frame, 'LD').map((z) => z.from)).toEqual([65]);
  });
  it('takes the A4 motorway’s level from its name, not from its code', () => {
    const gml = answer([zone('ZBR2022093130029325.R-A04-A-LD45', '02'), zone('ZBR2022093130029325.R-A04-A-LD60', '05'), zone('ZBR2022093130029325.R-A04-A-LD70', '07')]);
    expect(readZones(gml, frame, 'LD').map((z) => z.from)).toEqual([60, 70]);
  });
  it('leaves out the slivers of level 0', () => {
    expect(readZones(answer([zone('ZBR2022075130029325.R-000-A-LD0', '0')]), frame, 'LD')).toEqual([]);
  });
  it('accepts "nothing here" only when the service says so', () => {
    expect(readZones(answer([]), frame, 'LD')).toEqual([]);
    expect(() => readZones('', frame, 'LD')).toThrow('incomplète');
    expect(() => readZones('<html>503</html>', frame, 'LD')).toThrow('incomplète');
    expect(() => readZones(answer([zone('X-LD55', '55')], 2), frame, 'LD')).toThrow('incomplète');
    expect(() => readZones(answer([zone('X-LD55', '55')]).slice(0, -30), frame, 'LD')).toThrow('incomplète');
  });
  it('refuses another index, an unknown level, or two that disagree', () => {
    for (const [id, legend] of [['X-LN55', '55'], ['X-LD57', '57'], ['X-LD55', '60'], ['X', '55']]) {
      expect(() => readZones(answer([zone(id, legend)]), frame, 'LD')).toThrow('inattendue');
    }
  });
  it('refuses an unreadable outline', () => {
    expect(() => readZones(answer([zone('X-LD55', '55', '48.8 2.3 x y')]), frame, 'LD')).toThrow('illisible');
  });
});

describe('national noise (picture)', () => {
  const px = (...c: number[][]) => new Uint8ClampedArray(c.flat());
  const [none, y, o] = [[0, 0, 0, 0], [255, 255, 0, 128], [255, 169, 0, 128]];
  it('turns colours into bands, by index', () => {
    expect([...readBands(px(none, y, o), 3, 'LD')]).toEqual([0, 1, 2]);
    expect([...readBands(px(none, y, o), 3, 'LN')]).toEqual([0, 2, 3]);
  });
  it('gives a softened edge the mean of its neighbours', () => {
    expect([...readBands(px(y, [255, 212, 0, 128], o), 3, 'LD')]).toEqual([1, 1.5, 2]);
  });
  it('refuses a picture whose colours have changed', () => {
    expect(() => readBands(new Uint8ClampedArray(4000).fill(130), 50, 'LD')).toThrow('inattendues');
  });
  it('finds the loudest band touching the parcel', () => {
    const g = gridOver({ x0: 0, y0: 0, x1: 40, y1: 40 }, 1);
    paint(g, [square(0, 0, 10, 40)], 1);
    paint(g, [square(0, 0, 5, 40)], 3);
    expect(loudest([square(8, 10, 20, 20)], g)).toBe(1);
    expect(loudest([square(4, 10, 20, 20)], g)).toBe(3);
    expect(loudest([square(20, 10, 30, 20)], g)).toBe(0);
  });
});

describe('nitrogen dioxide (Airparif)', () => {
  const FILE = `NCOLS 3\nNROWS 2\nXLLCORNER 603075.0\nYLLCORNER 2428950.0\nCELLSIZE 12.5\nNODATA_VALUE -9999\n21.25 21.8125 22.375\n21.1875 -9999 22.1875\n`;
  it('converts to Lambert II étendu, datum shift included', () => {
    // Values of PROJ (EPSG:4326 to EPSG:27572).
    const [x, y] = lambert2e(2.37896, 48.85911);
    expect(x).toBeCloseTo(603116.894, 1);
    expect(y).toBeCloseTo(2428975.884, 1);
  });
  it('reads the grid, holes included', () => {
    const g = readGrid(FILE);
    expect([g.w, g.h, g.x0, g.y0]).toEqual([3, 2, 603081.25, 2428968.75]);
    expect(g.z[0]).toBe(21.25);
    expect(g.z[4]).toBeNaN();
    expect(between({ ...g, z: Float32Array.of(20, 22, 0, 20, 22, 0) }, g.x0 + 6.25, g.y0 - 3)).toBeCloseTo(21, 5);
    expect(between(g, g.x0 + 6, g.y0 - 6)).toBeNaN();
    expect(between(g, g.x0 - 1, g.y0)).toBeNaN();
  });
  it('refuses errors, cuts and impossible values', () => {
    expect(() => readGrid('<?xml version="1.0"?><ows:ExceptionReport/>')).toThrow('inattendue');
    expect(() => readGrid(FILE.replace(' 22.1875', ''))).toThrow('incomplète');
    expect(() => readGrid(FILE.replace('22.1875', '-3'))).toThrow('impossible');
    expect(() => readGrid(FILE.replace('22.1875', 'abc'))).toThrow('impossible');
  });
});

describe('vegetation (LiDAR HD)', () => {
  it('tells plants, other things and nothing apart', () => {
    expect([...readClasses(new Uint8ClampedArray([70, 150, 60, 255, 200, 80, 60, 255, 0, 0, 0, 0]))]).toEqual([1, 0, -1]);
  });
  it('calls unseen a whole empty square, not a small gap', () => {
    const cls = new Int8Array(200).fill(-1);
    for (let r = 0; r < 10; r++) cls[r * 20] = 0; // left half: at least one point a square
    const out = unseen(cls, new Float32Array(200), 20, 10, 3);
    expect([out[0], out[5], out[10], out[19]]).toEqual([0, 0, 1, 1]);
    expect(unseen(new Int8Array(4), Float32Array.of(1, -9999, NaN, 2), 2, 2, 15).join()).toBe('0,1,1,0');
  });
  it('keeps crowns and drops crumbs and low plants', () => {
    const cls = new Int8Array(25).fill(1);
    expect(crown(cls, new Float32Array(25).fill(9), 5, 5, 8)[12]).toBe(1);
    expect(crown(cls, new Float32Array(25).fill(7), 5, 5, 8)[12]).toBe(0);
    const one = new Int8Array(25);
    one[12] = 1;
    expect(crown(one, new Float32Array(25).fill(9), 5, 5, 8)[12]).toBeLessThan(0.5);
  });
  it('knows a winter flight', () => {
    expect(['03/03/2023', '24/09/2021', '15/11/2022', '16/04/2022'].map(winter)).toEqual([true, false, true, false]);
  });
});

describe('trees of Paris', () => {
  const row = (o: object = {}) => ({
    geo_point_2d: { lon: 2.3794109299721935, lat: 48.859428591225615 }, hauteurenm: 6, circonferenceencm: 60, libellefrancais: 'Poirier à fleurs',
    genre: 'Pyrus', espece: 'calleryana', stadedeveloppement: 'Jeune (arbre)', domanialite: 'Alignement', remarquable: 'NON', ...o,
  });
  it('reads species, height, trunk and place', () => {
    const [t] = readTrees([row()], frame);
    expect(t.at[0]).toBeCloseTo(33, 0);
    expect(t.at[1]).toBeCloseTo(35.4, 0);
    expect(tell(t)).toBe('Poirier à fleurs (Pyrus calleryana) · 6 m de haut · tronc de 19 cm de diamètre · jeune');
  });
  it('keeps "not measured" apart from "small"', () => {
    const list = readTrees([row({ hauteurenm: 0 }), row({ hauteurenm: 112 }), row({ hauteurenm: null }), row({ hauteurenm: 4 })], frame);
    expect(list.map((t) => classOf(t.height))).toEqual([5, 5, 5, 0]);
    expect(tell(list[0])).toContain('hauteur non renseignée');
    expect([5, 9, 10, 15, 20].map(classOf)).toEqual([1, 1, 2, 3, 4]);
  });
  it('refuses an error page and a tree without a place', () => {
    expect(() => readTrees({ error_code: 'ODSQLError' }, frame)).toThrow('inattendue');
    expect(() => readTrees([row({ geo_point_2d: null })], frame)).toThrow('sans position');
  });
  it('counts species', () => {
    const list = readTrees([row(), row({ libellefrancais: 'Cedrele' }), row({ libellefrancais: 'Cedrele' }), row({ libellefrancais: null })], frame);
    expect(commonest(list)).toEqual([['Cedrele', 2], ['Poirier à fleurs', 1]]);
  });
});

describe('green spaces (OpenStreetMap)', () => {
  const osm3s = { timestamp_osm_base: '2026-12-27T01:56:36Z' };
  const line = [[48.8593524, 2.3801148], [48.8594087, 2.3802647], [48.8593512, 2.3803137], [48.8593448, 2.3803188], [48.8592886, 2.380163], [48.8593345, 2.3801286], [48.8593524, 2.3801148]]
    .map(([lat, lon]) => ({ lat, lon }));
  const way = { type: 'way', id: 1161829770, geometry: line, tags: { leisure: 'garden' } };
  it('never calls a garden public without being told', () => {
    expect(kindOf({ leisure: 'garden' })).toBe('jardin');
    expect(kindOf({ leisure: 'garden', access: 'yes' })).toBe('public');
    expect(kindOf({ leisure: 'garden', 'garden:type': 'residential' })).toBe('prive');
    expect(kindOf({ leisure: 'park' })).toBe('public');
    expect(kindOf({ leisure: 'park', access: 'private' })).toBe('prive');
    expect(kindOf({ landuse: 'cemetery' })).toBe('cimetiere');
    expect(kindOf({ natural: 'water' })).toBeNull();
  });
  it('reads areas and the day of the data', () => {
    const { greens, day } = readGreens({ osm3s, elements: [way] }, frame);
    expect(day).toBe('27/12/2026');
    expect(greens[0].kind).toBe('jardin');
    expect(areaIn(greens[0].polys[0], everywhere)).toBeGreaterThan(80);
  });
  it('joins the pieces of a relation and keeps its holes', () => {
    const p = (x: number, y: number) => { const [lon, lat] = frame.toLonLat([x, y]); return { lon, lat }; };
    const relation = {
      type: 'relation', id: 1, tags: { leisure: 'park', name: 'Parc' }, members: [
        { type: 'way', role: 'outer', geometry: [p(0, 0), p(100, 0), p(100, 100)] },
        { type: 'way', role: 'outer', geometry: [p(100, 100), p(0, 100), p(0, 0)] },
        { type: 'way', role: 'inner', geometry: [p(40, 40), p(60, 40), p(60, 60), p(40, 60), p(40, 40)] },
      ],
    };
    const [g] = readGreens({ osm3s, elements: [relation] }, frame).greens;
    expect(areaIn(g.polys[0], everywhere)).toBeCloseTo(9600, -1);
  });
  it('refuses an answer given up half-way or without outline', () => {
    expect(() => readGreens({ osm3s, elements: [], remark: 'runtime error: Query timed out' }, frame)).toThrow('incomplète');
    expect(() => readGreens({ elements: [] }, frame)).toThrow('inattendue');
    expect(() => readGreens({ osm3s, elements: [{ ...way, geometry: undefined }] }, frame)).toThrow('contour incomplet');
    expect(() => readGreens({ osm3s, elements: [{ ...way, geometry: [...line.slice(0, 3), null] }] }, frame)).toThrow('contour incomplet');
  });
});

describe('grids and outlines', () => {
  it('paints areas and leaves their courtyards', () => {
    const g = gridOver({ x0: 0, y0: 0, x1: 100, y1: 100 }, 1);
    paint(g, [{ ...square(0, 0, 50, 100), holes: [square(10, 10, 30, 30).ring] }], 1);
    expect(share(g, { x0: 0, y0: 0, x1: 100, y1: 100 }, (v) => v === 1)).toBeCloseTo(0.46, 5);
    expect([at(g, [5, 5]), at(g, [20, 20]), at(g, [80, 5])]).toEqual([1, 0, 0]);
    expect(at(g, [500, 5])).toBeNaN();
  });
  it('outlines what reaches a limit, holes included, up to the edge', () => {
    const g = gridOver({ x0: 0, y0: 0, x1: 60, y1: 60 }, 1);
    paint(g, [{ ...square(0, 0, 40, 40), holes: [square(10, 10, 20, 20).ring] }], 1);
    const p = contour(g, 0.5)!;
    expect(p.holes).toHaveLength(1);
    expect(areaIn(p, everywhere)).toBeGreaterThan(1440);
    expect(areaIn(p, everywhere)).toBeLessThan(1550);
    expect(contour(g, 5)).toBeNull();
  });
  it('drops points on a straight line only', () => {
    expect(simplify([[0, 0], [5, 0], [10, 0], [10, 5], [10, 10], [0, 10]], 0.1)).toEqual([[0, 0], [10, 0], [10, 10], [0, 10]]);
  });
  it('classes a limit with what is above it, and never writes 0 % for a little', () => {
    expect([9.9, 10, 40].map((v) => rank(v, [10, 20, 25, 30, 40]))).toEqual([0, 1, 5]);
    expect([percent(0), percent(0.004)]).toEqual(['0 %', '< 1 %']);
  });
});

describe('the maps', () => {
  it('have their own names, a source and a message when missing', () => {
    expect(maps.map((m) => m.id)).toEqual(['bruit-lden', 'bruit-ln', 'arbres-paris', 'vegetation', 'espaces-verts', 'formes-chaleur', 'no2']);
    for (const m of maps) expect(m.source && m.missing && m.title && m.legend).toBeTruthy();
  });
  it('get darker with the noise, so they read in grey', () => {
    const grey = (hex: string) => [1, 3, 5].reduce((s, i, k) => s + parseInt(hex.slice(i, i + 2), 16) * [0.2126, 0.7152, 0.0722][k], 0);
    for (const list of Object.values(BANDS)) {
      const v = list.map((c) => grey(c.fill));
      for (let i = 1; i < v.length; i++) expect(v[i - 1] - v[i]).toBeGreaterThan(20);
    }
  });
});
