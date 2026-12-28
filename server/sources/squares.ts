/**
 * Questions asked for a parcel, put to the service for a square of ground instead, and cut back here to what was
 * asked: the houses of a street share the answer. The page gets the same objects, in the same form, as from the service.
 *
 * `null` everywhere means "not a question we know how to widen": it is then asked as it is.
 */

import { HERE, squareOf, type Near } from '../../src/data/square';
import { apart, boxOf, meets, polygonOf, ringOf, within, type Box, type Shape, type Spot } from './clip';

export { NEAR, squareOf } from '../../src/data/square';

export interface Question { url: URL; body?: string }
export interface Wider {
  ask: Question;
  /** The next page, if the last answer says there is one. */
  next?(answers: Buffer[]): Question | null;
  cut(answers: Buffer[]): Buffer | null;
  type: string;
}

const LAT = 111_320;
const json = <T>(b: Buffer): T => JSON.parse(b.toString('utf8')) as T;
const out = (v: unknown): Buffer => Buffer.from(JSON.stringify(v));

// --- Opendatasoft portals ----------------------------------------------------------

const wkt = (b: Box): string => `POLYGON((${ringOf(b).map((p) => p.join(' ')).join(',')}))`;
/** "POLYGON((x y,…),(…))" and "MULTIPOLYGON(…)" as this app writes them. */
export function readWkt(s: string): Shape | null {
  const m = /^(MULTI)?POLYGON ?(\([-\d.e ,()]+\))$/i.exec(s.trim());
  if (!m) return null;
  try {
    const nested = m[2].replace(/\(/g, '[').replace(/\)/g, ']').replace(/(-?[\d.]+(?:e-?\d+)?) +(-?[\d.]+(?:e-?\d+)?)/gi, '[$1,$2]');
    return { type: m[1] ? 'MultiPolygon' : 'Polygon', coordinates: JSON.parse(nested) as unknown };
  } catch {
    return null;
  }
}

type Row = Record<string, unknown>;
const isPoint = (v: unknown): v is { lon: number; lat: number } => typeof (v as { lon?: unknown } | null)?.lon === 'number';
const shapeIn = (v: unknown): Shape | null => {
  const g = (v as { geometry?: Shape } | null)?.geometry ?? (v as Shape | null);
  return g && typeof g.type === 'string' && (Array.isArray(g.coordinates) || g.type === 'GeometryCollection') ? g : null;
};

/** The portals compare places as whole numbers, a few millimetres apart: a tree 2 mm out of the box is in it. */
const indexSpot = ([lon, lat]: Spot): Spot => [Math.floor(lon / (360 / 2 ** 32)), Math.floor(lat / (180 / 2 ** 32))];

const CELL_LIGHT = 500;
const CELL = 250;

function portal(q: Question, near: Near): Wider | null {
  const m = /^(.*\/datasets\/[\w@.-]+)\/(records|exports\/json|exports\/geojson)$/.exec(q.url.pathname);
  if (!m) return null;
  const p = q.url.searchParams;
  if ([...p.keys()].some((k) => !['where', 'select', 'limit'].includes(k))) return null;
  const [where, select, limit] = [p.get('where') ?? '', p.get('select'), p.get('limit')];
  const records = m[2] === 'records';
  const geo = m[2] === 'exports/geojson';
  const counting = records && limit === '0';

  let field: string;
  let widened: string;
  let holds: (row: Row) => boolean | null;
  const around = /^(?:(.+) and )?intersects\((geo_shape), geom'([^']+)'\)$/.exec(where);
  const boxed = /^in_bbox\((\w+), ?([-\d.]+), ?([-\d.]+), ?([-\d.]+), ?([-\d.]+)\)$/.exec(where);
  const parcel = /^c_asp="(\d\d-[0-9A-Z]{2}-)(\d{4})"$/.exec(where);
  if (around) {
    const place = readWkt(around[3]);
    if (!place) return null;
    field = around[2];
    const square = squareOf(boxOf(place), CELL_LIGHT, near);
    if (!square) return null;
    widened = `${around[1] ? `${around[1]} and ` : ''}intersects(${field}, geom'${wkt(square)}')`;
    holds = (row) => { const g = shapeIn(row[field]); return g && meets(g, place); };
  } else if (boxed) {
    const b: Box = { s: +boxed[2], w: +boxed[3], n: +boxed[4], e: +boxed[5] };
    field = boxed[1];
    // Points only: the portals' own reading of "in the box" is not the same for lines and areas.
    if (!['geo_point_2d', 'geom_x_y', 'pointgeo', 'arrgeopoint', 'accgeopoint'].includes(field)) return null;
    const [[west, south], [east, north]] = [indexSpot([b.w, b.s]), indexSpot([b.e, b.n])];
    const s = squareOf(b, CELL, near);
    if (!s) return null;
    widened = `in_bbox(${field},${s.s},${s.w},${s.n},${s.e})`;
    holds = (row) => { const v = row[field]; return isPoint(v) ? within(indexSpot([v.lon, v.lat]), { w: west, s: south, e: east, n: north }) : null; };
  } else if (parcel && !counting && !geo && near === HERE) {
    // What the plan attaches to one parcel: asked for the whole section of the cadastre.
    field = 'c_asp';
    widened = `startswith(c_asp,"${parcel[1]}")`;
    holds = (row) => (typeof row.c_asp === 'string' ? row.c_asp === `${parcel[1]}${parcel[2]}` : null);
  } else return null;

  if (geo && select) return null;
  const fields = select?.split(',') ?? [];
  const given = counting || geo || fields.includes(field);
  // Shapes left out on purpose (some weigh megabytes): asked as it is.
  if (!given && field === 'geo_shape') return null;
  const url = new URL(`${m[1]}/exports/${geo ? 'geojson' : 'json'}`, q.url);
  url.searchParams.set('where', widened);
  if (counting) url.searchParams.set('select', field);
  else if (select) url.searchParams.set('select', given ? select : `${select},${field}`);

  return {
    ask: { url }, type: 'application/json; charset=utf-8',
    cut([answer]) {
      const got = json<Row[] | { type: string; features: (Row & { geometry: Shape | null })[] }>(answer);
      const rows = Array.isArray(got) ? got : got.features.map((f): Row => ({ [field]: f.geometry, f }));
      const kept: Row[] = [];
      for (const row of rows) {
        const is = holds(row);
        if (is === null) return null; // an object without its place: the service alone can tell
        if (!is) continue;
        if (!given) delete row[field];
        kept.push(row);
      }
      if (counting) return out({ total_count: kept.length, results: [] });
      if (records) return out({ total_count: kept.length, results: kept.slice(0, Number(limit ?? 10)) });
      return out(Array.isArray(got) ? kept : { ...got, features: kept.map((r) => r.f) });
    },
  };
}

// --- Map servers (WFS) ---------------------------------------------------------------

const get = (p: URLSearchParams, name: string): string | null => [...p].find(([k]) => k.toUpperCase() === name)?.[1] ?? null;
function set(p: URLSearchParams, name: string, value: string | null): void {
  const key = [...p.keys()].find((k) => k.toUpperCase() === name) ?? name;
  if (value === null) p.delete(key); else p.set(key, value);
}
const PAGE = 5000;
/** PostGIS keeps a box in 32-bit figures, rounded outwards: up to 0.4 m of latitude more on each side. */
export function indexBox(b: Box): Box {
  const round = (v: number, up: boolean): number => {
    const f = new Float32Array([v]);
    if (up ? f[0] >= v : f[0] <= v) return f[0];
    const bits = new Int32Array(f.buffer);
    bits[0] += up === v > 0 ? 1 : -1;
    return f[0];
  };
  return { w: round(b.w, false), s: round(b.s, false), e: round(b.e, true), n: round(b.n, true) };
}
interface Collection { type: string; features: { geometry: Shape | null; properties?: Record<string, unknown> | null }[]; numberMatched?: number; numberReturned?: number; totalFeatures?: number }

/**
 * What the app reads of these layers, all parts together (maps, 3D, analyses): asked for at once, so that one answer
 * serves them all. A part that needs another field: add it here, or its question goes alone.
 */
const FIELDS: Record<string, string[]> = {
  'BDTOPO_V3:batiment': ['cleabs', 'usage_1', 'usage_2', 'hauteur', 'nombre_d_etages', 'date_d_apparition', 'construction_legere', 'etat_de_l_objet', 'altitude_minimale_sol', 'materiaux_de_la_toiture', 'geometrie'],
  'BDTOPO_V3:troncon_de_route': ['cleabs', 'nature', 'largeur_de_chaussee', 'fictif', 'position_par_rapport_au_sol', 'etat_de_l_objet', 'nom_voie_ban_gauche', 'nom_voie_ban_droite', 'acces_pieton', 'geometrie'],
};

function features(q: Question, near: Near): Wider | null {
  const p = q.url.searchParams;
  if (get(p, 'REQUEST') !== 'GetFeature' || get(p, 'CQL_FILTER') || get(p, 'FILTER')) return null;
  const m = /^([-\d.]+),([-\d.]+),([-\d.]+),([-\d.]+),urn:ogc:def:crs:EPSG::4326$/.exec(get(p, 'BBOX') ?? '');
  if (!m) return null;
  const b: Box = { s: +m[1], w: +m[2], n: +m[3], e: +m[4] };
  const [geopf, xml] = [q.url.hostname === 'data.geopf.fr', q.url.hostname.startsWith('ogc.')];
  // The XML that confirms an empty answer (brgm.ts): never needed after a cut one, which says so itself.
  if (!xml && !/json/.test(get(p, 'OUTPUTFORMAT') ?? '')) return null;
  const [count, start, sorted] = [Number(get(p, 'COUNT') ?? Infinity), Number(get(p, 'STARTINDEX') ?? 0), get(p, 'SORTBY')];
  const s = squareOf(b, CELL, near);
  if (!s) return null;
  const names = get(p, 'PROPERTYNAME')?.split(',');
  // The shape decides: without it, asked as it is.
  if (geopf && names && !names.some((n) => /^(geometrie|geom|the_geom)$/.test(n))) return null;
  const type = get(p, 'TYPENAMES') ?? '';
  const usual = geopf && /^application\/json$/.test(get(p, 'OUTPUTFORMAT') ?? '') && get(p, 'SRSNAME') === 'EPSG:4326' && (!sorted || sorted === 'cleabs') && !!names?.includes('cleabs');
  const fields = usual && Object.hasOwn(FIELDS, type) && names!.every((n) => FIELDS[type].includes(n)) ? FIELDS[type] : null;
  const page = (from: number): Question => {
    const url = new URL(q.url);
    // Always written the same way, whoever asks: the address is what tells one answer from another.
    if (fields) url.search = new URLSearchParams({ SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: type, OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326', SORTBY: 'cleabs', PROPERTYNAME: fields.join(',') }).toString();
    set(url.searchParams, 'BBOX', `${s.s},${s.w},${s.n},${s.e},urn:ogc:def:crs:EPSG::4326`);
    if (geopf) {
      set(url.searchParams, 'COUNT', String(PAGE));
      set(url.searchParams, 'STARTINDEX', from ? String(from) : null);
    }
    return { url };
  };
  const place = polygonOf(b);
  if (xml) return { ask: page(0), type: 'text/xml; charset=UTF-8', cut: ([a]) => cutGml(a.toString('utf8'), place) };
  return {
    ask: page(0), type: 'application/json; charset=utf-8',
    next(answers) {
      const { features: list, numberMatched } = json<Collection>(answers[answers.length - 1]);
      return (sorted || fields) && list.length === PAGE && (numberMatched ?? 0) > answers.length * PAGE ? page(answers.length * PAGE) : null;
    },
    cut(answers) {
      const pages = answers.map((a) => json<Collection>(a));
      const all = pages.flatMap((c) => c.features);
      const { numberMatched: said } = pages[0];
      if (said !== undefined && said !== all.length) return null;
      if (all.some((f) => !f.geometry)) return null;
      // The Géoplateforme compares the objects' own boxes with the one asked for, both as its index keeps them; the others, the shapes themselves.
      const asked = indexBox(b);
      const here = all.filter((f) => (geopf ? !apart(indexBox(boxOf(f.geometry!)), asked) : meets(f.geometry!, place)));
      // Which ones the service would have kept is its own choice.
      if (!sorted && here.length > count) return null;
      const list = here.slice(start, start + count);
      if (fields) for (const f of list) f.properties = Object.fromEntries(Object.entries(f.properties ?? {}).filter(([k]) => names!.includes(k)));
      return out({ ...pages[0], features: list, ...(said === undefined ? {} : { numberMatched: here.length, numberReturned: list.length }), ...(pages[0].totalFeatures === undefined ? {} : { totalFeatures: here.length }) });
    },
  };
}

/** API Carto, asked for a rectangle: the parcels around an address, or a whole map. Never a parcel's own outline: its rules are asked for as before. */
function carto(q: Question, near: Near): Wider | null {
  const cadastre = q.url.pathname === '/api/cadastre/parcelle';
  const p = q.url.searchParams;
  if (cadastre ? q.body !== undefined || [...p.keys()].join() !== 'geom' : q.body === undefined || [...p.keys()].length) return null;
  let geom: Shape;
  try {
    const sent = JSON.parse(cadastre ? p.get('geom')! : q.body!) as { geom?: Shape };
    if (!cadastre && Object.keys(sent).join() !== 'geom') return null;
    geom = cadastre ? (sent as unknown as Shape) : sent.geom!;
  } catch {
    return null;
  }
  const rings = geom?.type === 'Polygon' ? (geom.coordinates as [number, number][][]) : [];
  if (rings.length !== 1 || rings[0].length !== 5) return null;
  const b = boxOf(geom);
  if (rings[0].some(([x, y]) => (x !== b.w && x !== b.e) || (y !== b.s && y !== b.n)) || (!cadastre && (b.n - b.s) * LAT < 300)) return null;
  const square = squareOf(b, CELL, near);
  if (!square) return null;
  const wide = polygonOf(square);
  const url = new URL(q.url);
  if (cadastre) url.searchParams.set('geom', JSON.stringify(wide));
  return {
    ask: cadastre ? { url } : { url, body: JSON.stringify({ geom: wide }) }, type: 'application/json; charset=utf-8',
    cut([a]) {
      const got = json<Collection>(a);
      if (got.numberMatched !== got.features.length || got.features.some((f) => !f.geometry)) return null;
      const list = got.features.filter((f) => meets(f.geometry!, geom));
      return out({ ...got, features: list, totalFeatures: list.length, numberMatched: list.length, numberReturned: list.length });
    },
  };
}

/** The DRIEAT's noise zones. Null as soon as the text is not what is expected. */
export function cutGml(gml: string, place: Shape): Buffer | null {
  const parts = gml.split('<wfs:member>');
  const [head, last] = [parts.shift()!, parts.pop()];
  if (!/numberMatched="\d+"/.test(head) || !/numberReturned="\d+"/.test(head)) return null;
  if (last === undefined) return Buffer.from(gml);
  const at = last.lastIndexOf('</wfs:member>') + '</wfs:member>'.length;
  const members = [...parts, last.slice(0, at)];
  if (at < '</wfs:member>'.length || Number(/numberMatched="(\d+)"/.exec(head)![1]) !== members.length) return null;
  const kept: string[] = [];
  for (const m of members) {
    const areas = m.split('<gml:Polygon').slice(1).map((p) => [...p.matchAll(/<gml:posList[^>]*>([^<]+)</g)].map(([, list]) => {
      const v = list.trim().split(/\s+/).map(Number);
      return Array.from({ length: v.length >> 1 }, (_, i): [number, number] => [v[2 * i + 1], v[2 * i]]);
    }));
    if (!areas.length || areas.some((a) => !a.length || a.some((r) => r.length < 3 || r.some(([x, y]) => !Number.isFinite(x + y))))) return null;
    if (meets({ type: 'MultiPolygon', coordinates: areas }, place)) kept.push(m);
  }
  const said = head.replace(/numberMatched="\d+"/, `numberMatched="${kept.length}"`).replace(/numberReturned="\d+"/, `numberReturned="${kept.length}"`);
  return Buffer.from([said, ...kept].join('<wfs:member>') + last.slice(at));
}

// --- Heights on the national grid ------------------------------------------------------

/** Only the images asked cell for cell on the survey's own grid (volume/national.ts): a part of a larger one is the same figures. */
function heights(q: Question, near: Near): Wider | null {
  const p = q.url.searchParams;
  if (near[2] || get(p, 'CRS') !== 'EPSG:2154' || !/x-bil;bits=32/.test(get(p, 'FORMAT') ?? '')) return null;
  const [x0, y0, x1, y1] = (get(p, 'BBOX') ?? '').split(',').map(Number);
  const [w, h] = [Number(get(p, 'WIDTH')), Number(get(p, 'HEIGHT'))];
  const step = (x1 - x0) / w;
  if (!(step > 0) || w !== h || (y1 - y0) / h !== step || w > 1200) return null;
  // The grid's own offset: the same for every image of a layer.
  const off = ((x0 % 5) + 5) % 5;
  if ((((y0 % 5) + 5) % 5) !== off || 5 % step) return null;
  const size = w * step;
  const more = Math.ceil(size / 2 / 50) * 50;
  const corner = (v: number, k: number) => (Math.floor((v + size / 2) / CELL) + k) * CELL - more - 5 + off;
  const [X, Y] = [corner(x0, near[0]), corner(y0, near[1])];
  // The service reads the soil differently as the north edge falls on its 5 m grid: kept where the image asked for has it.
  const n = Math.round((CELL + 2 * more + 10 + (size % 5)) / step);
  const [col, row] = [(x0 - X) / step, (Y + n * step - y1) / step];
  if (n > 3000 || !Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col + w > n || row + h > n) return null;
  const url = new URL(q.url);
  set(url.searchParams, 'BBOX', [X, Y, X + n * step, Y + n * step].join(','));
  set(url.searchParams, 'WIDTH', String(n));
  set(url.searchParams, 'HEIGHT', String(n));
  return {
    ask: { url }, type: 'image/x-bil;bits=32',
    cut([a]) {
      if (a.length !== n * n * 4) return null;
      const got = Buffer.alloc(w * h * 4);
      for (let r = 0; r < h; r++) a.copy(got, r * w * 4, ((row + r) * n + col) * 4, ((row + r) * n + col + w) * 4);
      return got;
    },
  };
}

// --- OpenStreetMap ------------------------------------------------------------------------

interface Place { lat?: number; lon?: number }
interface Element extends Place { type: string; center?: Place; geometry?: (Place | null)[]; members?: { type: string; lat?: number; lon?: number; geometry?: (Place | null)[] }[] }

const FILTERS = String.raw`(?:\[(?:"[^"]*"|[^\]"])*\])+`;
const STATEMENT = new RegExp(String.raw`^(node|way|rel|wr|nwr)${FILTERS}(\([-\d.,]+\))?$`);

/**
 * What a question to Overpass asks for: its box, and whether what it answers can be cut back to it. Null for what is
 * not a plain list of objects with their place (routes and their members, areas, `foreach`…).
 */
function overpass(body: string): { box: Box; written: string } | null {
  const m = /^\s*\[out:json\]\[timeout:\d+\](\[bbox:([-\d.,]+)\])?;/.exec(body);
  if (!m) return null;
  let written = m[2] ?? null;
  let onlyPoints = true;
  let ends = false;
  for (const part of body.slice(m[0].length).match(/(?:"[^"]*"|[^;"])+/g) ?? []) {
    const t = part.trim().replace(/^\(\s*/, '');
    if (!t || t === ')') continue;
    const st = STATEMENT.exec(t);
    if (st) {
      const own = st[2]?.slice(1, -1);
      // One box, written once at the top or the same everywhere.
      if (m[2] ? own : !own || (written !== null && own !== written)) return null;
      written ??= own!;
      onlyPoints &&= st[1] === 'node';
      ends = false;
    } else if (/^out (?:(?:body|meta|tags) )?geom$|^out center tags$/.test(t) || (onlyPoints && /^out (?:body|meta|skel)$/.test(t))) {
      ends = true;
      onlyPoints = true;
    } else return null;
  }
  const v = (written ?? '').split(',').map(Number);
  return ends && v.length === 4 && v.every(Number.isFinite) ? { box: { s: v[0], w: v[1], n: v[2], e: v[3] }, written: written! } : null;
}

/** Did Overpass find it by the box? A way counts by its line, a relation by its members. */
function found(e: Element, b: Box, place: Shape): boolean {
  const at = (p: Place): boolean => p.lat !== undefined && p.lon !== undefined && within([p.lon, p.lat], b);
  const crosses = (g: (Place | null)[]): boolean => {
    const line = g.flatMap((p): Spot[] => (p ? [[p.lon!, p.lat!]] : []));
    return line.length > 1 ? meets({ type: 'LineString', coordinates: line }, place) : line.length === 1 && within(line[0], b);
  };
  if (e.type === 'node') return at(e);
  if (e.geometry) return crosses(e.geometry);
  if (e.members) {
    const known = e.members.filter((m) => m.geometry || m.lat !== undefined);
    // Without the outline of any member the doubt is in its favour: a page draws only what falls in its window.
    return !known.length || known.some((m) => (m.geometry ? crosses(m.geometry) : at(m)));
  }
  // `out center`: a building whose middle is out of the box counts as out. The one question that asks so (« Vivre ici à
  // pied ») looks 1 100 m around for walks of 1 000 m at most: such a place could not be reached.
  return e.center ? at(e.center) : true;
}

function objects(q: Question, near: Near): Wider | null {
  const asked = overpass(q.body ?? '');
  if (!asked) return null;
  const { box: b, written } = asked;
  const s = squareOf(b, CELL, near);
  if (!s) return null;
  const place = polygonOf(b);
  return {
    ask: { url: q.url, body: q.body!.replaceAll(written, [s.s, s.w, s.n, s.e].join(',')).replace(/\n\s*/g, '').trim() }, type: 'application/json',
    cut([a]) {
      const got = json<{ elements: Element[] }>(a);
      return out({ ...got, elements: got.elements.filter((e) => found(e, b, place)) });
    },
  };
}

export function widen(q: Question, near: Near = HERE): Wider | null {
  if (q.url.hostname === 'apicarto.ign.fr') return carto(q, near);
  if (q.body !== undefined) return q.url.pathname === '/api/interpreter' ? objects(q, near) : null;
  if (q.url.pathname.includes('/api/explore/')) return portal(q, near);
  if (/\/wms$/.test(q.url.pathname)) return heights(q, near);
  return features(q, near);
}
