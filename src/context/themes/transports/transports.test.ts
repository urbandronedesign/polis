import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFrame, type Pt } from '../../../volume/frame';
import { groundBox, toSheet } from '../../geo';
import type { ThemeTools } from '../../theme';
import { maps } from '../transports';
import { facility, readCycling } from './cycle';
import { badgeRows, badges, inkOn, pieces, Room } from './draw';
import { idfmAll, idfmGroups, osmAnswer, overpass, type OsmAnswer } from './http';
import { readIdfm, type IdfmRaw } from './idfm';
import { byName, describeStop, groupStops, lineNames, nearest, type Network, type Platform } from './network';
import { modesOf, readOsm } from './osm';
import { passageClass, passages, readService, waitClass } from './service';
import { bandOf, holds, metres, readIsochrone, reached } from './walk';

const frame = makeFrame(2.37896, 48.85911);
const at = (lon: number, lat: number) => ({ lon, lat });

// Rows as answered by data.iledefrance-mobilites.fr on 2026-12-27, shortened.
const raw = (): IdfmRaw => ({
  served: [
    { id: 'IDFM:C01379', stop_id: 'IDFM:21916', stop_name: 'Voltaire', mode: 'Metro', shortname: '9', pointgeo: at(2.380208, 48.857735) },
    { id: 'IDFM:C01379', stop_id: 'IDFM:463325', stop_name: 'Voltaire', mode: 'Metro', shortname: '9', pointgeo: at(2.380031, 48.857662) },
    { id: 'IDFM:C01742', stop_id: 'IDFM:monomodalStopPlace:473875', stop_name: 'Nation', mode: 'RapidTransit', shortname: 'A', pointgeo: at(2.3958, 48.8483) },
    { id: 'IDFM:C01371', stop_id: 'IDFM:22080', stop_name: 'Nation', mode: 'Metro', shortname: '1', pointgeo: at(2.3959, 48.8484) },
    { id: 'IDFM:C01399', stop_id: 'IDFM:1', stop_name: 'Voltaire - Léon Blum', mode: 'Bus', shortname: 'N16', pointgeo: at(2.3801, 48.8581) },
  ],
  platforms: [{ arrid: '21916', zdaid: '45065' }, { arrid: '463325', zdaid: '45065' }, { arrid: '22080', zdaid: '462358' }, { arrid: '1', zdaid: '7' }],
  lines: [
    { id_line: 'C01379', transportsubmode: null, colourweb_hexa: 'd5c900', textcolourweb_hexa: '000000' },
    { id_line: 'C01399', transportsubmode: 'nightBus', colourweb_hexa: null, textcolourweb_hexa: null },
  ],
  running: [{ mode: 'Metro', shortname: '9' }, { mode: 'Metro', shortname: '3B' }, { mode: 'Tramway', shortname: 'T3a' }],
  rails: [{ mode: 'METRO', indice_lig: '9', res_com: 'METRO 9', geo_shape: { type: 'Feature', geometry: { type: 'LineString', coordinates: [[2.38, 48.857], [2.381, 48.858]] } } }],
  buses: [{ route_id: 'IDFM:C09999', route_short_name: 'P', shape: { geometry: { type: 'MultiLineString', coordinates: [[[2.38, 48.857], [2.381, 48.858]]] } } }],
  doors: [
    { accid: '50148317', accisentry: 'true', accgeopoint: at(2.3795, 48.8582) },
    { accid: '50148316', accisentry: 'false', accgeopoint: at(2.3899, 48.8582) },
  ],
  doorOf: [{ zdaid: '45065', accid: '50148317' }, { zdaid: '45065', accid: '50148316' }],
});

describe('Île-de-France stops', () => {
  const net = readIdfm(raw(), frame);
  it('counts two directions once and never calls a metro station a gare', () => {
    const v = net.stops.filter((s) => s.name === 'Voltaire');
    expect(v).toHaveLength(1);
    expect(describeStop(net, v[0])).toBe('Station de métro « Voltaire » · ligne 9');
    expect(net.stops.filter((s) => s.name === 'Nation').map((s) => s.mode).sort()).toEqual(['fer', 'metro']);
  });
  it('walks to entrances, not to exits only', () => {
    expect(net.stops.find((s) => s.name === 'Voltaire')!.doors).toEqual([frame.toLocal([2.3795, 48.8582])]);
  });
  it('knows night buses and official colours, and leaves out buses that do not stop here', () => {
    expect(net.lines.C01399.night).toBe(true);
    expect(net.lines.C01379.color).toBe('#d5c900');
    expect(net.tracks.map((t) => t.mode)).toEqual(['metro']);
  });
  it('names tracks like stops, and does not draw a line that has not opened', () => {
    const rail = (mode: string, indice_lig: string, res_com: string) => ({ ...raw().rails[0], mode, indice_lig, res_com });
    const n = readIdfm({ ...raw(), rails: [rail('TRAMWAY', '3', 'TRAM 3a'), rail('METRO', '3bis', 'METRO 3bis'), rail('METRO', '18', 'METRO 18'), rail('RER', 'A', 'RER A')] }, frame);
    expect(n.tracks.map((t) => t.name)).toEqual(['T3a', '3B', 'A']);
    expect(n.notes.join()).toContain('aucun arrêt en service dans la région : métro 18');
    expect(() => readIdfm({ ...raw(), running: [] }, frame)).toThrow();
  });
  it('refuses a missing list of platforms', () => {
    expect(() => readIdfm({ ...raw(), platforms: [] }, frame)).toThrow();
    expect(() => readIdfm({ ...raw(), served: [{ error_code: 'x' }] }, frame)).toThrow();
  });
});

describe('grouping', () => {
  const p = (name: string, x: number, more: Partial<Platform> = {}): Platform => ({ zone: null, name, mode: 'bus', at: [x, 0], line: null, ...more });
  it('joins same names nearby, not far away nor of another mode', () => {
    expect(groupStops([p('Mairie', 0), p('mairie', 60), p('Mairie', 900), p('Mairie', 10, { mode: 'tram' })])).toHaveLength(3);
  });
  it('joins platforms in a chain', () => {
    expect(groupStops([p('Gare', 0), p('Gare', 400), p('Gare', 200)])).toHaveLength(1);
  });
  it('puts the stop on a real platform', () => {
    expect(groupStops([p('A', 0, { zone: '1' }), p('A', 30, { zone: '1' }), p('A', 200, { zone: '1' })])[0].at).toEqual([30, 0]);
  });
  it('sorts lines as people read them', () => {
    expect(['10', 'A', '3bis', '2', '3'].sort(byName)).toEqual(['2', '3', '3bis', '10', 'A']);
  });
  it('finds nothing beyond the reach', () => {
    expect(nearest(groupStops([p('A', 0)]), [100, 0], 60)).toBeNull();
  });
});

const osm: OsmAnswer = {
  day: '27/12/2026',
  elements: [
    { type: 'relation', id: 1, tags: { type: 'route', route: 'subway', ref: 'D', network: 'TCL', colour: '#489e43' } },
    { type: 'node', id: 10 }, { type: 'way', id: 20 },
    { type: 'relation', id: 2, tags: { type: 'route', route: 'subway', ref: 'D', network: 'TCL', colour: '#489e43' } },
    { type: 'node', id: 11 },
    { type: 'relation', id: 3, tags: { type: 'route', route: 'trolleybus', ref: 'C14', network: 'TCL' } },
    { type: 'way', id: 21 }, { type: 'way', id: 22 },
    { type: 'relation', id: 4, tags: { type: 'route', route: 'bus', ref: 'Open Tour Lyon', network: 'Open Tour' } },
    { type: 'way', id: 22 },
    { type: 'node', id: 10, lat: 48.859, lon: 2.379, tags: { name: 'Guillotière', subway: 'yes', railway: 'stop', train: 'yes' } },
    { type: 'node', id: 11, lat: 48.8591, lon: 2.3791, tags: { name: 'Guillotière', subway: 'yes', railway: 'stop' } },
    { type: 'node', id: 12, lat: 48.8592, lon: 2.3792, tags: { name: 'Guillotière', railway: 'station', station: 'subway' } },
    { type: 'node', id: 13, lat: 48.8593, lon: 2.3793, tags: { railway: 'subway_entrance' } },
    { type: 'way', id: 20, geometry: [at(2.378, 48.859), at(2.38, 48.859)], tags: { railway: 'subway' } },
    { type: 'way', id: 21, geometry: [at(2.378, 48.8595), at(2.3781, 48.8595)], tags: { public_transport: 'platform', highway: 'platform', name: 'Saxe' } },
    { type: 'way', id: 22, geometry: [at(2.377, 48.8595), at(2.38, 48.8595)], tags: { highway: 'residential', name: 'Rue X' } },
  ],
};

describe('OpenStreetMap stops', () => {
  const net = readOsm(osm, frame);
  it('makes one metro station of two directions, a station node and an entrance', () => {
    const m = net.stops.filter((s) => s.mode === 'metro');
    expect(m).toHaveLength(1);
    expect(lineNames(net, m[0].lines)).toEqual(['D']);
    expect(m[0].doors).toEqual([frame.toLocal([2.3793, 48.8593])]);
    expect(net.stops.some((s) => s.mode === 'fer')).toBe(false);
  });
  it('reads platforms drawn as lines as stops, streets as tracks, and drops tourist buses', () => {
    expect(net.stops.filter((s) => s.mode === 'bus').map((s) => [s.name, lineNames(net, s.lines)])).toEqual([['Saxe', ['C14']]]);
    expect(net.tracks).toHaveLength(2);
  });
  it('tells modes from tags', () => {
    expect(modesOf({ railway: 'station', station: 'subway' })).toEqual(['metro']);
    expect(modesOf({ railway: 'station', train: 'yes' })).toEqual(['fer']);
    expect(modesOf({ railway: 'stop', train: 'yes' })).toEqual([]);
    expect(modesOf({ highway: 'bus_stop', tram: 'yes' })).toEqual(['tram', 'bus']);
  });
  it('says the source may be incomplete', () => expect(net.notes[0]).toMatch(/bénévoles.*peuvent manquer/));
});

describe('answers that must not pass for "nothing here"', () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
  it('Overpass giving up inside a 200', () => {
    expect(() => osmAnswer({ elements: [], osm3s: { timestamp_osm_base: '2026-12-27T01:00:00Z' }, remark: 'runtime error: Query timed out' })).toThrow(/incomplète/);
    expect(() => osmAnswer({ elements: [] })).toThrow();
    expect(() => osmAnswer(null)).toThrow();
  });
  it('error pages, cut answers and wrong counts', async () => {
    answer('<html>504</html>');
    await expect(overpass('x')).rejects.toThrow(/illisible/);
    answer('[{"id":1},');
    await expect(idfmAll('arrets', '', '')).rejects.toThrow(/coupée/);
    answer('{"error_code":"ODSQLError"}');
    await expect(idfmAll('arrets', '', '')).rejects.toThrow(/inattendue/);
    answer('[]', 429);
    await expect(idfmAll('arrets', '', '')).rejects.toThrow(/429/);
    answer('{"total_count":3,"results":[{}]}');
    await expect(idfmGroups('x', '', '', '')).rejects.toThrow(/incomplète/);
  });
});

describe('walking', () => {
  const square = (r: number) => ({
    profile: 'pedestrian', costType: 'distance',
    geometry: { type: 'Polygon', coordinates: [([[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]] as Pt[]).map((p) => frame.toLonLat(p))] },
  });
  const read = (r: number, m: number) => readIsochrone({ ...square(r), costValue: metres(m) }, frame, m);
  it('is 4 km/h', () => expect([5, 10, 15].map(metres)).toEqual([333, 667, 1000]));
  it('refuses another cost, an error and the tiny shape given far from any street', () => {
    expect(() => readIsochrone({ ...square(200), costValue: 999 }, frame, 5)).toThrow();
    expect(() => readIsochrone({ error: { message: 'x' } }, frame, 5)).toThrow();
    // Real answer at sea, 2026-12-27: about 100 m across for 667 m of walking.
    expect(() => read(65, 10)).toThrow(/aucune rue/);
  });
  it('gives a stop the band of its nearest entrance, and a line its first band', () => {
    const bands = [read(200, 5), read(400, 10), read(700, 15)];
    expect(bandOf(bands, [[600, 0], [150, 0]])).toBe(0);
    expect(bandOf(bands, [[900, 0]])).toBe(-1);
    const net = { ...readOsm(osm, frame), stops: [150, 350, 650].map((x) => ({ zones: [], name: `${x}`, mode: 'bus' as const, at: [x, 0] as Pt, points: [], doors: [[x, 0]] as Pt[], lines: x === 650 ? ['a', 'b'] : ['a'] })) };
    expect(reached(net, bands).map((b) => [b.stops.length, b.lines])).toEqual([[1, ['a']], [1, []], [1, ['b']]]);
  });
  it('leaves courtyards out', () => {
    const p = { ring: [[0, 0], [10, 0], [10, 10], [0, 10]] as Pt[], holes: [[[4, 4], [6, 4], [6, 6], [4, 6]] as Pt[]] };
    expect([holds([p], [2, 2]), holds([p], [5, 5])]).toEqual([true, false]);
  });
});

describe('frequency', () => {
  const row = (zone: string, stop: string, line: string, n: number, mode = 1) => ({ id_zone_arret: zone, id_arret: stop, id_ligne_commerciale: line, code_mode_ligne: mode, lundi: n, mardi: n, mercredi: n, jeudi: n, vendredi: n, dimanche: n / 2 });
  // Voltaire, metro 9: 381 trains a day on each platform.
  const s = readService(
    [row('45065.0', '21916', 'C01379', 381), row('45065', '463325', 'C01379', 381), row('474151', '482774', 'C74', 160)],
    [row('45065', '21916', 'C01379', 240), row('9', 'x', 'C01379', 240), row('474151', '482774', 'C74', 163, 3), ...[80, 82, 83, 83].map((n, i) => row(`${i}`, `${i}`, 'C74', n, 3)), row('45065', 'z', 'RER', 240, 2)],
    '2025',
  );
  it('adds both directions of a stop', () => {
    const stop = { zones: ['45065'], name: 'Voltaire', mode: 'metro' as const, at: [0, 0] as Pt, points: [], doors: [], lines: [] };
    expect(passages(stop, s.day)).toBe(762);
    expect(passages({ ...stop, zones: ['0'] }, s.day)).toBeNull();
  });
  it('gives the interval in one direction, terminus and train stops corrected', () => {
    expect(s.wait.C01379).toBe(3);
    expect(s.wait.C74).toBeCloseTo(720 / 81.5);
    expect(s.wait.RER).toBe(6);
  });
  it('classes', () => {
    expect([null, 0, 49, 50, 300, 900].map(passageClass)).toEqual([-1, 0, 0, 1, 3, 4]);
    expect([3, 5.2, 5.3, 10, 30, 45].map(waitClass)).toEqual([0, 0, 1, 1, 3, 4]);
  });
  it('refuses unreadable numbers', () => expect(() => readService([{ ...row('1', '1', 'a', 1), lundi: 'x' }], [], null)).toThrow());
});

describe('cycling', () => {
  it('keeps the best protection', () => {
    expect(facility({ highway: 'cycleway', cycleway: 'on_street' })).toBe('piste');
    expect(facility({ highway: 'cycleway', foot: 'designated', segregated: 'no' })).toBe('partagee');
    expect(facility({ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' })).toBe('contresens');
    expect(facility({ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no', 'cycleway:left': 'opposite_lane' })).toBe('bande');
    expect(facility({ highway: 'secondary', 'cycleway:right': 'share_busway' })).toBe('bus');
    expect(facility({ highway: 'residential', cyclestreet: 'yes' })).toBe('velorue');
  });
  it('keeps a bus lane closed to all but buses and bicycles', () => {
    expect(facility({ highway: 'service', access: 'no', bus: 'yes', cycleway: 'share_busway' })).toBe('bus');
    expect(facility({ highway: 'service', access: 'no', bicycle: 'designated' })).toBe('bus');
    expect(facility({ highway: 'service', access: 'no', 'cycleway:both': 'no' })).toBeNull();
  });
  it('sees nothing where nothing is planned or allowed', () => {
    expect(facility({ highway: 'secondary', 'cycleway:both': 'separate' })).toBeNull();
    expect(facility({ highway: 'residential', 'cycleway:both': 'no', 'oneway:bicycle': 'yes', oneway: 'yes' })).toBeNull();
    expect(facility({ highway: 'cycleway', access: 'no' })).toBeNull();
    expect(facility({ highway: 'footway', bicycle: 'yes' })).toBeNull();
  });
  it('drops ways without a shape', () => expect(readCycling({ day: '', elements: [{ type: 'way', id: 1, tags: { highway: 'cycleway' } }] }, frame).rides).toEqual([]));
});

describe('drawing', () => {
  const view = groundBox('A4', 5000);
  const put = toSheet('A4', 5000);
  const line = (r: Pt[]) => `M${r.map((p) => put(p).join(' ')).join('L')}`;
  const tools: ThemeTools = { view, scale: 5000, k: 1, mm: 0.2, put, line, path: (ps) => ps.map((p) => `${line(p.ring)}Z`).join(''), areas: () => '', label: (_p, _s, text) => `<text>${text}</text>` };
  it('cuts lines at the sheet', () => {
    expect(pieces([[-5, 5], [5, 5], [5, 50], [6, 50], [6, 5]], { x0: 0, y0: 0, x1: 10, y1: 10 })).toEqual([[[0, 5], [5, 5], [5, 10]], [[6, 10], [6, 5]]]);
  });
  it('never puts two labels on one spot', () => {
    const room = new Room(tools);
    const got = Array.from({ length: 60 }, () => room.place([100, 100], 2, 20, 5)).filter((p) => p !== null);
    expect(got.length).toBeLessThan(25);
    got.forEach((a, i) => got.slice(i + 1).forEach((b) => expect(Math.abs(a.at[0] - b.at[0]) >= 20 || Math.abs(a.at[1] - b.at[1]) >= 5).toBe(true)));
  });
  it('one badge per line name, readable on its colour', () => {
    const net = readOsm(osm, frame);
    expect(badges(net.lines, Object.keys(net.lines)).map((b) => b.name)).toEqual(['C14', 'D']);
    expect(badgeRows([{ name: '46', color: null }, { name: '56', color: null }], 2, 5)).toHaveLength(2);
    expect([inkOn('#ffff00'), inkOn('#0a0a5a')]).toEqual(['#1c1b16', '#ffffff']);
  });
  it('maps escape names and say when the source has no stop', () => {
    const map = maps.find((m) => m.id === 'transports-arrets')!;
    const none: Network = { from: 'osm', stops: [], lines: {}, tracks: [], notes: [] };
    expect(map.draw(none, tools).notes[0]).toMatch(/aucun arrêt/);
    const net = readOsm({ ...osm, elements: osm.elements.map((e) => (e.tags?.ref === 'C14' ? { ...e, tags: { ...e.tags, ref: '<b>&' } } : e)) }, frame);
    expect(map.draw(net, tools).body).not.toContain('<b>');
    expect(map.read!(net, frame.toLocal([2.379, 48.859]))).toMatch(/^Station de métro « Guillotière » · ligne D/);
  });
});

describe('walking times when the stops do not come', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('still draws the bands, and says what is missing', async () => {
    const f = makeFrame(-1.56, 47.214);
    const ring = (m: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([x, y]) => f.toLonLat([x * m * 0.6, y * m * 0.6]));
    vi.stubGlobal('fetch', vi.fn(async (u: string) => {
      if (String(u).includes('isochrone')) {
        const m = Number(new URL(String(u)).searchParams.get('costValue'));
        return new Response(JSON.stringify({ geometry: { type: 'Polygon', coordinates: [ring(m)] }, costValue: m, costType: 'distance', profile: 'pedestrian' }));
      }
      if (String(u).includes('geo.api.gouv.fr')) return new Response(JSON.stringify([{ codeDepartement: '44' }]));
      return new Response('', { status: 504 });
    }));
    const map = maps.find((m) => m.id === 'transports-a-pied')!;
    const got = await map.load({ frame: f, lon: -1.56, lat: 47.214, view: { x0: -600, y0: -600, x1: 600, y1: 600 }, parcel: [], codeInsee: '44109' }) as { bands: unknown[]; lost?: string };
    expect(got.bands).toHaveLength(3);
    expect(got.lost).toContain('Arrêts : non récupérés');
    expect(map.read!(got, [0, 0])).toBe('Moins de 5 min à pied');
  }, 30_000);
});
