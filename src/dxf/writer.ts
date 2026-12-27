/**
 * A small DXF writer. Version AC1021 (AutoCAD 2007): the first one whose text is
 * UTF-8, so accents in layer names and notes need no code page. Older versions
 * would need escapes that not every reader undoes in layer names.
 */

import type { Pt } from '../volume/frame';

export type P3 = [number, number, number];

export interface Layer {
  name: string;
  /** AutoCAD colour index. */
  color: number;
  /** Present, but switched off when the file opens. */
  off?: boolean;
}

export interface Dxf {
  /** A closed or open flat line at one altitude. */
  polyline(layer: Layer, pts: Pt[], z?: number, closed?: boolean): void;
  line(layer: Layer, a: P3, b: P3): void;
  text(layer: Layer, at: Pt, height: number, text: string, centred?: boolean): void;
  /** One object made of faces (corner numbers from 0, 3 or 4 per face). A corner given as ~i hides the edge that starts there. */
  faces(layer: Layer, pts: P3[], faces: number[][]): void;
  /** One surface of rows × cols points, row after row. */
  grid(layer: Layer, rows: number, cols: number, pts: P3[]): void;
  toString(): string;
}

/** Text on one line, without the signs that DXF reads as commands (%%c, ^J, \U+…). */
const clean = (s: string) => [...s].map((c) => (c < ' ' ? ' ' : c)).join('').replace(/%%/g, '% %').replace(/\^/g, ' ').replace(/\\/g, '/');
/** Signs forbidden in layer names. */
const layerName = (s: string) => clean(s).replace(/[<>/\\":;?*|=`,]/g, '-').trim();

const num = (v: number) => {
  if (!Number.isFinite(v)) throw new Error('DXF : coordonnée invalide');
  const s = v.toFixed(4);
  return s === '-0.0000' ? '0.0000' : s;
};

// Fixed handles of the file's skeleton; drawn objects start after them.
const H = {
  vport: '8', ltype: '2', layer: '1', style: '5', view: '7', ucs: '6', appid: '3', dimstyle: '4', record: '9',
  root: 'A', group: 'C', layouts: 'D', plotNames: '12', plotNormal: '13',
  model: '17', modelLayout: '1A', paper: '1B', paperLayout: '1E',
} as const;

export function createDxf(properties: [string, string][]): Dxf {
  const ent: string[] = [];
  const layers = new Map<string, { layer: Layer; handle: string }>();
  let next = 0x100;
  const handle = () => (next++).toString(16).toUpperCase();
  const lo: P3 = [Infinity, Infinity, Infinity];
  const hi: P3 = [-Infinity, -Infinity, -Infinity];

  const put = (...pairs: (string | number)[]) => void ent.push(...pairs.map(String));
  const point = (x: number, y: number, z?: number, code = 10) => {
    [x, y, z ?? 0].forEach((v, i) => {
      lo[i] = Math.min(lo[i], v);
      hi[i] = Math.max(hi[i], v);
    });
    put(code, num(x), code + 10, num(y));
    if (z !== undefined) put(code + 20, num(z));
  };
  const begin = (type: string, layer: Layer, ...classes: string[]) => {
    const name = layerName(layer.name);
    if (!layers.has(name)) layers.set(name, { layer, handle: handle() });
    const h = handle();
    put(0, type, 5, h, 330, H.model, 100, 'AcDbEntity', 8, name, ...classes.flatMap((c) => [100, c]));
    return h;
  };
  const mesh = (layer: Layer, kind: string, m: number, n: number, flag: number, body: () => void) => {
    const h = begin('POLYLINE', layer, kind);
    put(66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, flag, 71, m, 72, n);
    body();
    put(0, 'SEQEND', 5, handle(), 330, h, 100, 'AcDbEntity', 8, layerName(layer.name));
  };

  return {
    polyline(layer, pts, z = 0, closed = true) {
      begin('LWPOLYLINE', layer, 'AcDbPolyline');
      put(90, pts.length, 70, closed ? 1 : 0, 38, num(z));
      lo[2] = Math.min(lo[2], z);
      hi[2] = Math.max(hi[2], z);
      for (const [x, y] of pts) point(x, y);
    },
    line(layer, a, b) {
      begin('LINE', layer, 'AcDbLine');
      point(...a);
      point(...b, 11);
    },
    text(layer, at, height, text, centred = false) {
      begin('TEXT', layer, 'AcDbText');
      point(at[0], at[1], 0);
      put(40, num(height), 1, clean(text));
      if (centred) {
        put(72, 1);
        point(at[0], at[1], 0, 11);
      }
      put(100, 'AcDbText');
      if (centred) put(73, 2);
    },
    faces(layer, pts, faces) {
      if (pts.length > 32767) throw new Error('DXF : volume trop détaillé');
      mesh(layer, 'AcDbPolyFaceMesh', pts.length, faces.length, 64, () => {
        for (const p of pts) {
          begin('VERTEX', layer, 'AcDbVertex', 'AcDbPolyFaceMeshVertex');
          point(...p);
          put(70, 192);
        }
        for (const f of faces) {
          begin('VERTEX', layer, 'AcDbFaceRecord');
          put(10, '0.0', 20, '0.0', 30, '0.0', 70, 128, ...f.flatMap((k, i) => [71 + i, k < 0 ? -(~k + 1) : k + 1]));
        }
      });
    },
    grid(layer, rows, cols, pts) {
      if (rows > 256 || cols > 256 || pts.length !== rows * cols) throw new Error('DXF : maillage invalide');
      mesh(layer, 'AcDbPolygonMesh', rows, cols, 16, () => {
        for (const p of pts) {
          begin('VERTEX', layer, 'AcDbVertex', 'AcDbPolygonMeshVertex');
          point(...p);
          put(70, 64);
        }
      });
    },
    toString() {
      const empty = lo[0] === Infinity;
      const [a, b]: [P3, P3] = empty ? [[0, 0, 0], [1, 1, 1]] : [lo, hi];
      const out = [
        section('HEADER', [
          9, '$ACADVER', 1, 'AC1021', 9, '$DWGCODEPAGE', 3, 'ANSI_1252',
          9, '$EXTMIN', 10, num(a[0]), 20, num(a[1]), 30, num(a[2]), 9, '$EXTMAX', 10, num(b[0]), 20, num(b[1]), 30, num(b[2]),
          9, '$LUNITS', 70, 2, 9, '$LUPREC', 70, 3, 9, '$HANDSEED', 5, next.toString(16).toUpperCase(),
          9, '$MEASUREMENT', 70, 1, 9, '$INSUNITS', 70, 6,
          ...properties.flatMap(([k, v]) => [9, '$CUSTOMPROPERTYTAG', 1, clean(k), 9, '$CUSTOMPROPERTY', 1, clean(v)]),
        ]),
        section('CLASSES', [
          ...cls('ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'), ...cls('ACDBPLACEHOLDER', 'AcDbPlaceHolder'), ...cls('LAYOUT', 'AcDbLayout'),
        ]),
        section('TABLES', tables([...layers].map(([name, l]) => ({ name, color: l.layer.off ? -l.layer.color : l.layer.color, handle: l.handle })), a, b)),
        section('BLOCKS', [...block('*Model_Space', H.model, '18', '19'), ...block('*Paper_Space', H.paper, '1C', '1D')]),
        `0\r\nSECTION\r\n2\r\nENTITIES\r\n${ent.join('\r\n')}${ent.length ? '\r\n' : ''}0\r\nENDSEC\r\n`,
        section('OBJECTS', objects()),
      ];
      return `${out.join('')}0\r\nEOF\r\n`;
    },
  };
}

type Pairs = (string | number)[];
const section = (name: string, pairs: Pairs) => `${[0, 'SECTION', 2, name, ...pairs, 0, 'ENDSEC'].join('\r\n')}\r\n`;
const cls = (name: string, cpp: string): Pairs => [0, 'CLASS', 1, name, 2, cpp, 3, 'ObjectDBX Classes', 90, 0, 91, 0, 280, 0, 281, 0];
const block = (name: string, owner: string, h1: string, h2: string): Pairs => [
  0, 'BLOCK', 5, h1, 330, owner, 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockBegin', 2, name, 70, 0, 10, '0.0', 20, '0.0', 30, '0.0', 3, name, 1, '',
  0, 'ENDBLK', 5, h2, 330, owner, 100, 'AcDbEntity', 8, '0', 100, 'AcDbBlockEnd',
];

function tables(layers: { name: string; color: number; handle: string }[], a: P3, b: P3): Pairs {
  const table = (name: string, h: string, records: Pairs[], extra: Pairs = []): Pairs => [
    0, 'TABLE', 2, name, 5, h, 330, 0, 100, 'AcDbSymbolTable', 70, records.length, ...extra, ...records.flat(), 0, 'ENDTAB',
  ];
  const record = (type: string, h: string, owner: string, sub: string, body: Pairs, code = 5): Pairs => [
    0, type, code, h, 330, owner, 100, 'AcDbSymbolTableRecord', 100, sub, ...body,
  ];
  const ltype = (name: string, h: string) => record('LTYPE', h, H.ltype, 'AcDbLinetypeTableRecord', [2, name, 70, 0, 3, '', 72, 65, 73, 0, 40, '0.0']);
  const layer = (name: string, color: number, h: string) =>
    record('LAYER', h, H.layer, 'AcDbLayerTableRecord', [2, name, 70, 0, 62, color, 6, 'Continuous', 370, -3, 390, H.plotNormal]);
  const blockRecord = (name: string, h: string, layout: string) =>
    record('BLOCK_RECORD', h, H.record, 'AcDbBlockTableRecord', [2, name, 340, layout, 70, 0, 280, 1, 281, 0]);
  // The opening view shows the whole drawing from above.
  const height = Math.max(b[1] - a[1], (b[0] - a[0]) / 1.6) * 1.05;
  return [
    ...table('VPORT', H.vport, [record('VPORT', '23', H.vport, 'AcDbViewportTableRecord', [
      2, '*Active', 70, 0, 10, '0.0', 20, '0.0', 11, '1.0', 21, '1.0', 12, num((a[0] + b[0]) / 2), 22, num((a[1] + b[1]) / 2),
      13, '0.0', 23, '0.0', 14, '0.5', 24, '0.5', 15, '0.5', 25, '0.5', 16, '0.0', 26, '0.0', 36, '1.0', 17, '0.0', 27, '0.0', 37, '0.0',
      40, num(height), 41, '1.6', 42, '50.0', 43, '0.0', 44, '0.0', 50, '0.0', 51, '0.0', 71, 0, 72, 1000, 73, 1, 74, 3, 75, 0, 76, 0, 77, 0, 78, 0,
      281, 0, 65, 0, 146, '0.0',
    ])]),
    ...table('LTYPE', H.ltype, [ltype('ByBlock', '24'), ltype('ByLayer', '25'), ltype('Continuous', '26')]),
    ...table('LAYER', H.layer, [layer('0', 7, '27'), ...layers.map((l) => layer(l.name, l.color, l.handle))]),
    // Arial, not AutoCAD's default stroke font: it has every French accent.
    ...table('STYLE', H.style, [record('STYLE', '29', H.style, 'AcDbTextStyleTableRecord', [2, 'Standard', 70, 0, 40, '0.0', 41, '1.0', 50, '0.0', 71, 0, 42, '2.5', 3, 'arial.ttf', 4, ''])]),
    ...table('VIEW', H.view, []),
    ...table('UCS', H.ucs, []),
    ...table('APPID', H.appid, [record('APPID', '2A', H.appid, 'AcDbRegAppTableRecord', [2, 'ACAD', 70, 0])]),
    ...table('DIMSTYLE', H.dimstyle, [record('DIMSTYLE', '2B', H.dimstyle, 'AcDbDimStyleTableRecord', [2, 'Standard', 70, 0], 105)], [100, 'AcDbDimStyleTable']),
    ...table('BLOCK_RECORD', H.record, [blockRecord('*Model_Space', H.model, H.modelLayout), blockRecord('*Paper_Space', H.paper, H.paperLayout)]),
  ];
}

function objects(): Pairs {
  const dict = (h: string, owner: string, items: [string, string][], type = 'DICTIONARY'): Pairs => [
    0, type, 5, h, 330, owner, 100, 'AcDbDictionary', 281, 1, ...items.flatMap(([k, v]) => [3, k, 350, v]),
  ];
  const layout = (name: string, h: string, order: number, record: string): Pairs => [
    0, 'LAYOUT', 5, h, 330, H.layouts, 100, 'AcDbPlotSettings', 1, '', 4, 'A3', 6, '', 40, '7.5', 41, '20.0', 42, '7.5', 43, '20.0', 44, '420.0', 45, '297.0',
    46, '0.0', 47, '0.0', 48, '0.0', 49, '0.0', 140, '0.0', 141, '0.0', 142, '1.0', 143, '1.0', 70, order ? 0 : 1024, 72, 1, 73, 0, 74, 5, 7, '', 75, 16,
    76, 0, 77, 2, 78, 300, 147, '1.0', 148, '0.0', 149, '0.0', 100, 'AcDbLayout', 1, name, 70, 1, 71, order, 10, '0.0', 20, '0.0', 11, '420.0', 21, '297.0',
    12, '0.0', 22, '0.0', 32, '0.0', 14, '1e+20', 24, '1e+20', 34, '1e+20', 15, '-1e+20', 25, '-1e+20', 35, '-1e+20', 146, '0.0', 13, '0.0', 23, '0.0', 33, '0.0',
    16, '1.0', 26, '0.0', 36, '0.0', 17, '0.0', 27, '1.0', 37, '0.0', 76, 1, 330, record,
  ];
  return [
    ...dict(H.root, '0', [['ACAD_GROUP', H.group], ['ACAD_LAYOUT', H.layouts], ['ACAD_PLOTSTYLENAME', H.plotNames]]),
    ...dict(H.group, H.root, []),
    ...dict(H.layouts, H.root, [['Model', H.modelLayout], ['Layout1', H.paperLayout]]),
    ...dict(H.plotNames, H.root, [['Normal', H.plotNormal]], 'ACDBDICTIONARYWDFLT'), 100, 'AcDbDictionaryWithDefault', 340, H.plotNormal,
    0, 'ACDBPLACEHOLDER', 5, H.plotNormal, 330, H.plotNames,
    ...layout('Model', H.modelLayout, 0, H.model),
    ...layout('Layout1', H.paperLayout, 1, H.paper),
  ];
}
