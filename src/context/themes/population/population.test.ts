import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFrame, signedArea } from '../../../volume/frame';
import { groundBox } from '../../geo';
import { renderSheet, type Sheet } from '../../sheet';
import { maps } from '../population';
import { covered, parseSquares, ratio, residents, shown, squareAt, type PopData } from './squares';

// Real answers of the service, 27/12/2026: two neighbours in Paris 11e, and an estimated square in Billom (63).
const HERE = { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[[2.37711372, 48.8575438], [2.37683784, 48.85933176], [2.37955078, 48.85951762], [2.37982657, 48.85772965], [2.37711372, 48.8575438]]]] }, properties: { ind: 1449.5, men: 735, ind_0_3: 60, ind_4_5: 31.5, ind_6_10: 64, ind_11_17: 89, ind_65_79: 160, ind_80p: 47, men_5ind: 42, men_1ind: 398, men_prop: 289, log_av45: 667, log_45_70: 0, log_70_90: 0, log_ap90: 68, ind_snv: 41813405.4, i_car_est: 0 } };
const EAST = { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[[2.38253943, 48.85791544], [2.38226374, 48.85970342], [2.38497672, 48.85988914], [2.38525231, 48.85810116], [2.38253943, 48.85791544]]]] }, properties: { ind: 1473.5, men: 799, ind_0_3: 58.5, ind_4_5: 30, ind_6_10: 75, ind_11_17: 75, ind_65_79: 163, ind_80p: 76, men_5ind: 30, men_1ind: 427, men_prop: 176, log_av45: 526, log_45_70: 111, log_70_90: 120, log_ap90: 42, ind_snv: 41956211.2, i_car_est: 0 } };
const RURAL = { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[[[3.32663558, 45.72704491], [3.32641566, 45.72883858], [3.3289735, 45.72899984], [3.32919334, 45.72720616], [3.32663558, 45.72704491]]]] }, properties: { ind: 19, men: 7.4, ind_0_3: 0.8, ind_4_5: 0.1, ind_6_10: 0.6, ind_11_17: 1.2, ind_65_79: 3.6, ind_80p: 0.5, men_5ind: 0.6, men_1ind: 0.8, men_prop: 7.3, log_av45: 0, log_45_70: 0, log_70_90: 5.9, log_ap90: 1.5, ind_snv: 497806.5, i_car_est: 1 } };

const paris = makeFrame(2.37896, 48.85911);
const billom = makeFrame(3.328, 45.728);
const answer = (...features: unknown[]) => ({ features, numberMatched: features.length });
const change = (f: typeof HERE, p: Record<string, unknown>) => ({ ...f, properties: { ...f.properties, ...p } });
const view = groundBox('A4', 10000);
const none = { ok: true as const, items: [], at: new Date(0) };
const base = { buildings: none, streets: none, water: none };
const get = (id: string) => maps.find((m) => m.id === id)!;
const sheet = (id: string, squares: PopData['squares']) => renderSheet({
  kind: 'theme', theme: { map: get(id), data: { squares, base }, at: new Date(0) }, format: 'A4', scale: 10000, data: base, parcel: [], label: 'Essai',
} as Sheet)!;
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]).join(' ').replace(/&#39;/g, "'").replace(/\s/g, ' ');

describe('INSEE squares', () => {
  it('keeps the real shape: 4 hectares, slightly turned', () => {
    const [s] = parseSquares(answer(HERE), paris);
    expect(signedArea(s.poly.ring) / 10_000).toBeCloseTo(4, 1);
    expect(Math.abs(s.poly.ring[0][1] - s.poly.ring[1][1])).toBeGreaterThan(5);
    expect(squareAt([s], [0, 0])).toBe(s);
    expect(squareAt([s], [300, 0])).toBeUndefined();
  });
  it('refuses a partial, odd or incomplete answer', () => {
    const bad = [null, {}, { features: [] }, { features: [HERE], numberMatched: 2 }, answer(change(HERE, { i_car_est: undefined })), answer(change(HERE, { ind: undefined })), answer(change(HERE, { men: '735' })), answer({ ...HERE, geometry: null })];
    for (const b of bad) expect(() => parseSquares(b, paris)).toThrow();
    expect(parseSquares(answer(), paris)).toEqual([]);
  });
  it('knows where INSEE publishes squares', () => {
    expect([covered(2.38, 48.86), covered(9.1, 42), covered(55.5, -21.1), covered(-61, 14.6), covered(-61.5, 16.2), covered(-52.3, 4.9), covered(45.2, -12.8)])
      .toEqual([true, true, true, true, false, false, false]);
  });
  it('counts a cut square for the part shown', () => {
    const [s] = parseSquares(answer(HERE), paris);
    const xs = s.poly.ring.map((p) => p[0]);
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const half = { ...view, x1: mid };
    expect(shown(s, view)).toBe(1);
    expect(shown(s, half)).toBeCloseTo(0.5, 2);
    expect(residents([s], half)).toBeCloseTo(1449.5 / 2, 0);
  });
  it('weights an average by people, and leaves out what is unknown', () => {
    const all = parseSquares(answer(HERE, EAST, change(EAST, { ind_65_79: null })), paris);
    expect(ratio(all, view, ['ind_65_79', 'ind_80p'], 'ind')).toBeCloseTo((160 + 47 + 163 + 76) / (1449.5 + 1473.5), 6);
    expect(ratio([], view, ['ind_80p'], 'ind')).toBeNull();
  });
});

describe('population maps', () => {
  const [here, east] = parseSquares(answer(HERE, EAST), paris);
  const rural = parseSquares(answer(RURAL), billom);

  it('gives the figures of the square of the site', () => {
    const read = (id: string) => get(id).read!({ squares: [here, east], base }, [0, 0]).replace(/\s/g, ' ');
    expect(read('pop-densite')).toContain('362 habitants par hectare');
    expect(read('pop-jeunes')).toContain('17 % de moins de 18 ans'); // IGN's own field says 16.9
    expect(read('pop-ages')).toContain('14 % de 65 ans et plus'); // 14.3
    expect(read('pop-menages')).toContain('54 %'); // 54.1
    expect(read('pop-statut')).toContain('39 %'); // 39.3
    expect(read('pop-niveau')).toContain('28 800 €'); // 28,846.8
    expect(get('pop-densite').read!({ squares: [here], base }, [500, 0])).toContain('Aucun ménage compté');
  });
  it('puts a limit in the class it opens', () => {
    const at = (ind: number) => /<g id="(c\d)"/.exec(sheet('pop-densite', [{ ...here, ind }]))![1];
    expect([39.9, 40, 200, 600, 1200, 1799, 1800].map(at)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c4', 'c5']);
  });
  it('hatches estimated squares, except for the number of residents, which is never estimated', () => {
    expect(sheet('pop-jeunes', rural)).toMatch(/<g id="estime"><path/);
    expect(words(sheet('pop-jeunes', rural))).toContain('estimée');
    expect(words(sheet('pop-jeunes', [here]))).toContain('aucune');
    expect(sheet('pop-densite', rural)).not.toContain('id="estime"');
    expect(get('pop-niveau').read!({ squares: rural, base }, [0, 0])).toContain('estimée par l’INSEE');
  });
  it('gives a missing value its own class', () => {
    const svg = sheet('pop-ages', [{ ...here, ind_80p: null }]);
    expect(svg).toContain('<g id="inconnu"');
    expect(words(svg)).toContain('Non renseigné');
    expect(words(sheet('pop-ages', [here]))).not.toContain('Non renseigné');
  });
  it('says so when nobody is counted', () => {
    for (const m of maps) expect(words(sheet(m.id, []))).toMatch(/Aucun ménage compté sur la carte/);
  });
  it('draws every map with its date, and no broken number', () => {
    for (const m of maps) {
      const svg = sheet(m.id, [here, east]);
      expect(svg).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(words(svg)).toContain('Situation de 2015');
      expect(words(svg)).toContain('Sur la carte : environ');
    }
  });
});

describe('loading', () => {
  afterEach(() => vi.unstubAllGlobals());
  const ask = (lon: number, lat: number) => ({ frame: makeFrame(lon, lat), lon, lat, view, parcel: [], codeInsee: null });
  const reply = (squares: () => unknown) => vi.fn(async (url: string) => (url.includes('FILOSOFI') ? squares() : { ok: true, json: async () => answer() }));

  it('asks once for all the maps, and again after a failure', async () => {
    let ok = false;
    const f = reply(() => (ok ? { ok: true, json: async () => answer(HERE) } : { ok: true, json: async () => { throw new Error('html'); } }));
    vi.stubGlobal('fetch', f);
    const r = ask(2.37896, 48.85911);
    await expect(maps[0].load(r)).rejects.toThrow('réponse inattendue');
    ok = true;
    const got = await Promise.all(maps.map((m) => m.load(r))) as PopData[];
    expect(got.every((d) => d.squares.length === 1)).toBe(true);
    expect(f.mock.calls.filter(([u]) => u.includes('FILOSOFI'))).toHaveLength(2);
  });
  it('fails on an HTTP error and outside INSEE’s field', async () => {
    vi.stubGlobal('fetch', reply(() => ({ ok: false, status: 503 })));
    await expect(maps[0].load(ask(2.3, 48.8))).rejects.toThrow('503');
    await expect(maps[0].load(ask(-61.5, 16.2))).rejects.toThrow('ne publie pas');
  });
});
