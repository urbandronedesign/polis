import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFrame, type Pt } from '../../../volume/frame';
import type { Poly } from '../../geo';
import type { ThemeRequest, ThemeTools } from '../../theme';
import { maps } from '../risques';
import { drawing, facts, features, plain, readDrawing, readFacts, zones, type Zone } from './brgm';
import { INDICATIVE, NOTHING, paint, say } from './common';
import { atPlace, atPoint, fromPlace, fromPoint, groundwaterAnswer, hazardAnswer, ofFlood, planAnswer, PPRI, toFloods, type GroundwaterData, type HazardData, type PlanData } from './eau';
import { city, communes, envelopes, topicOf } from './others';
import { covered, nest, share } from './shapes';
import { adrift, placed, plantAnswer, regimeOf, soilAnswer, toPlant } from './sites';
import { clayAnswer, groundAnswer, toClay, type GroundData } from './sol';

const sq = (x: number, y: number, s: number): Poly => ({ ring: [[x, y], [x + s, y], [x + s, y + s], [x, y + s]] as Pt[], holes: [] });
const view = { x0: -100, y0: -100, x1: 100, y1: 100 };
const everywhere = [sq(-1000, -1000, 2000)];
const frame = makeFrame(2.3722, 48.8437);
const request: ThemeRequest = { frame, lon: 2.3722, lat: 48.8437, view, parcel: [sq(-5, -5, 10)], codeInsee: '75112' };
const path = (polys: Poly[]) => polys.map((p) => [p.ring, ...p.holes].map((r) => `M${r.map((q) => q.join(' ')).join('L')}Z`).join('')).join('');
const tools: ThemeTools = {
  view, scale: 2000, k: 1, mm: 0.5, put: (p) => p, path, line: () => '', label: (_at, _size, text) => `<text>${text}</text>`,
  areas: (c, polys) => (polys.length ? `<g id="${c.id}"/>` : ''),
};
const lonLatRing = (p: Poly) => [...p.ring, p.ring[0]].map((q) => frame.toLonLat(q));
const geo = (all: { p?: Poly; at?: Pt; v?: Record<string, unknown> }[], more = {}) => JSON.stringify({
  type: 'FeatureCollection', ...more,
  features: all.map(({ p, at, v }) => ({ type: 'Feature', properties: v ?? {}, geometry: p ? { type: 'Polygon', coordinates: [lonLatRing(p)] } : { type: 'Point', coordinates: frame.toLonLat(at!) } })),
});

type Route = (url: string) => string | { status: number; body: string };
const serve = (route: Route) => vi.stubGlobal('fetch', vi.fn(async (u: string | URL) => {
  const r = route(decodeURIComponent(String(u)));
  return typeof r === 'string' ? new Response(r) : new Response(r.body, { status: r.status });
}));
afterEach(() => vi.unstubAllGlobals());

const CLOSED = '<!DOCTYPE html><html lang="fr"><body>Site en maintenance</body></html>';
const EMPTY = '<?xml version="1.0"?><wfs:FeatureCollection timeStamp="x" numberMatched="0" numberReturned="0"></wfs:FeatureCollection>';

describe('answers of the services', () => {
  it('refuses a closing page sent with HTTP 200, on every map', async () => {
    serve(() => CLOSED);
    for (const m of maps) await expect(m.load(request), m.id).rejects.toThrow();
    await expect(features('risques', 'REMNAPPE', frame, view)).rejects.toThrow('page web');
  });
  it('refuses an HTTP error, a cut answer and an error message in XML or JSON', async () => {
    for (const r of [{ status: 503, body: '' }, '{"type":"FeatureCollection","features":[', '<?xml version="1.0"?><ows:ExceptionReport/>', '{"error":"x"}', '{"type":"FeatureCollection","features":[{"geometry":null}]}']) {
      serve(() => r);
      await expect(features('risques', 'REMNAPPE', frame, view)).rejects.toThrow();
      await expect(envelopes(frame, view)).rejects.toThrow();
      await expect(communes(frame, view)).rejects.toThrow();
    }
  });
  it('takes an empty body for "nothing" only once confirmed', async () => {
    serve((u) => (u.includes('OUTPUTFORMAT') ? '' : EMPTY));
    await expect(features('risques', 'MVT_LOCALISE', frame, view)).resolves.toEqual([]);
    for (const second of ['', EMPTY.replace('numberReturned="0"', 'numberReturned="3"'), EMPTY.slice(0, -5)]) {
      serve((u) => (u.includes('OUTPUTFORMAT') ? '' : second));
      await expect(features('risques', 'MVT_LOCALISE', frame, view)).rejects.toThrow('non confirmée');
    }
  });
  it('refuses a City dataset that is emptied, or an export shorter than its count', async () => {
    const paris = (records: number, count: number, got: string): Route => (u) =>
      (u.includes('/exports/') ? got : u.includes('/records') ? `{"total_count":${count}}` : `{"metas":{"default":{"records_count":${records}}}}`);
    const one = geo([{ p: sq(0, 0, 10), v: { zonage: 'BS' } }]);
    serve(paris(200, 1, one));
    expect((await city('plub_pprizone', frame, view))[0].v.zonage).toBe('BS');
    serve(paris(200, 0, geo([])));
    expect(await city('plub_pprizone', frame, view)).toEqual([]);
    serve(paris(0, 0, geo([])));
    await expect(city('plub_pprizone', frame, view)).rejects.toThrow('vide');
    serve(paris(200, 2, one));
    await expect(city('plub_pprizone', frame, view)).rejects.toThrow('incomplète');
  });
  it('refuses fewer plan limits than announced', async () => {
    const act = [{ p: sq(0, 0, 10), v: { nomsuplitt: '', nomass: 'PM1_PPRI_Val_ass', fichier: 'PM1_PPRI_20160718_act.pdf' } }];
    serve(() => geo(act, { numberMatched: 1 }));
    expect((await envelopes(frame, view))[0]).toMatchObject({ name: 'PPRI Val', date: '2016-07-18', topic: 'eau' });
    serve(() => geo(act, { numberMatched: 2 }));
    await expect(envelopes(frame, view)).rejects.toThrow('incomplète');
  });
  it('keeps a plan whose subject is unclear', () => {
    expect(['PPRI Seine', 'PPRIF du Var', 'PPR carrières', 'PPRN de Machin'].map(topicOf)).toEqual(['eau', 'autre', 'sol', 'inconnu']);
  });
});

const svg = (body: string, w = 100, h = 50) => `<?xml version="1.0"?>\n<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const square = (style: string, d = 'M 0 0 L 10 0 L 10 10 L 0 10 Z') => `<path style="${style}" d="${d}"/>`;
const blue = 'stroke:none;fill-rule:evenodd;fill:rgb(0%,0%,100%);fill-opacity:1;';

describe('outlines read from drawings', () => {
  const id = (p: Pt) => p;
  it('reads colour, outline and courtyard', () => {
    const [d] = readDrawing(svg(square(blue, 'M 0 0 L 30 0 L 30 30 L 0 30 Z M 10 10 L 20 10 L 20 20 L 10 20 Z')), 100, 50, 'fill', id);
    expect(d.color).toBe('0,0,255');
    expect([d.polys.length, d.polys[0].holes.length]).toEqual([1, 1]);
    expect(readDrawing(svg(square(blue)), 100, 50, 'stroke', id)).toEqual([]);
  });
  it('refuses another size, a cut drawing, an error and curves', () => {
    for (const bad of [svg('', 90), svg(square(blue)).slice(0, -9), '<ServiceExceptionReport/>', '', svg(square(blue, 'M 0 0 C 1 1 2 2 3 3 Z'))]) {
      expect(() => readDrawing(bad, 100, 50, 'fill', id)).toThrow();
    }
  });
  it('refuses a colour it does not know rather than dropping the area', () => {
    const drawn = [{ color: '1,2,3', polys: [sq(0, 0, 10)] }];
    expect(() => toFloods(drawn, 'x')).toThrow('inconnu');
    expect(() => toClay(drawn)).toThrow('inconnu');
    expect(toFloods([{ ...drawn[0], color: '80,190,155' }], 'x')[0].scenario).toBe('moyen');
    expect(toClay([{ ...drawn[0], color: '255,165,0' }])[0].level).toBe('moyen');
  });
  it('reads attributes, repairs accents and refuses a cut answer', () => {
    const xml = '<msGMLOutput><A_feature><gml:Box srsName="EPSG:3857"><gml:coordinates>0,0 111319.49,111325.14</gml:coordinates></gml:Box><libelle_zone>Zone inondÃ©e &amp; bÃ¢tie</libelle_zone></A_feature></msGMLOutput>';
    const [f] = readFacts(xml);
    expect(f.v.libelle_zone).toBe('Zone inondée & bâtie');
    expect(f.box![2]).toBeCloseTo(1, 4);
    expect(f.box![3]).toBeCloseTo(1, 4);
    expect(() => readFacts(xml.slice(0, -4))).toThrow();
    expect(plain('déjà')).toBe('déjà');
  });
  it('ties each zone to its name, and leaves it unnamed when in doubt', async () => {
    const size = (u: string) => [/WIDTH=(\d+)/.exec(u)![1], /HEIGHT=(\d+)/.exec(u)![1]].map(Number);
    const fact = (name: string) => `<A_feature><code_zone_reglement>${name}</code_zone_reglement><libelle_zone>Zone ${name}</libelle_zone><libelle_reglement_standardise>Prescriptions</libelle_reglement_standardise></A_feature>`;
    const answer = (names: string[]): Route => (u) => (u.includes('REQUEST=GetMap')
      ? svg(square(blue, 'M 10 10 L 300 10 L 300 300 L 10 300 Z'), ...(size(u) as [number, number])) : `<msGMLOutput>${names.map(fact).join('')}</msGMLOutput>`);
    serve(answer(['B1']));
    expect((await zones('PPRN_ZONE_INOND', frame, view)).map((z) => [z.code, z.type])).toEqual([['B1', 'Prescriptions']]);
    serve(answer(['B1', 'B2']));
    const [unsure] = await zones('PPRN_ZONE_INOND', frame, view);
    expect([unsure.name, unsure.type]).toEqual(['', 'Prescriptions']);
    expect(planAnswer({ ...plan, zones: [{ ...unsure, polys: [sq(-9, -9, 18)] }] }, atPoint([0, 0]), fromPoint([0, 0]))).toMatchObject({ is: 'zone', text: expect.stringContaining('nom non récupéré') });
    serve(() => CLOSED);
    await expect(drawing('X', frame, view)).rejects.toThrow('page web');
    await expect(facts('X', frame, view)).rejects.toThrow('page web');
  });
});

describe('areas', () => {
  it('counts overlapping shapes once and ignores what lies beside the sheet', () => {
    expect(covered([sq(-100, -100, 100), sq(-100, -100, 100)], view)).toBeCloseTo(0.25, 3);
    // Once cut to the sheet, a shape to its right must neither add nor take away.
    expect(covered([sq(-100, -100, 100), sq(150, -100, 200)], view)).toBeCloseTo(0.25, 3);
    // A slanted zone that leaves the sheet by the right, like the Seine in Paris 13e.
    expect(covered([{ ring: [[0, 100], [200, -100], [400, -100], [400, 100]], holes: [] }], view)).toBeCloseTo(0.125, 2);
    expect(covered([sq(-300, -100, 50), sq(200, 0, 50)], view)).toBe(0);
  });
  it('never calls a small area absent', () => {
    expect([share([sq(0, 0, 0.8)], view), share([], view), share(everywhere, view)]).toEqual(['< 1 %', 'absente', '100 %']);
  });
  it('keeps an island inside a courtyard', () => {
    const r = (s: number): Pt[] => sq(-s, -s, 2 * s).ring;
    expect(nest([r(10), r(50), r(30)]).map((p) => p.holes.length)).toEqual([1, 0]);
  });
  it('fills the overlap of two shapes instead of leaving a hole', () => {
    const turned = { ring: [...sq(0, 0, 10).ring].reverse(), holes: [] };
    const out = paint(tools, { id: 'x', label: '', fill: '#000000' }, [sq(0, 0, 10), turned]);
    expect(out).toContain('fill-rule="nonzero"');
    const [a, b] = out.match(/M[^Z]*Z/g)!;
    expect(a).toBe(`M${sq(0, 0, 10).ring.map((p) => p.join(' ')).join('L')}Z`);
    expect(b.slice(1, 5)).not.toBe('10 0');
  });
});

const plan: PlanData = { view, parcel: [], paris: [], outside: true, city: [], zones: [], limits: [], subject: [] };
const hazard: HazardData = { view, parcel: [], floods: [], studied: [], names: [], rough: [] };
const water: GroundwaterData = { view, parcel: [], cells: [], cellars: null };
const ground: GroundData = { view, parcel: [], paris: [], outside: true, quarries: [], gypsum: [], zones: [], limits: [], spots: [] };
const zone = (o: Partial<Zone> = {}): Zone => ({ id: '37', plan: 'PPRI Val de Tours', state: 'Approuvé', date: '18/07/2016', name: 'Zone C', code: 'C', type: 'Prescriptions', url: 'http://x/reglement.pdf', polys: [sq(-10, -10, 20)], ...o });
const o: Pt = [0, 0];
const flood = (d: Partial<PlanData>, p = o) => planAnswer({ ...plan, ...d }, atPoint(p), fromPoint(p));
const risk = (d: Partial<HazardData>, p = o) => hazardAnswer({ ...hazard, ...d }, atPoint(p), fromPoint(p));

describe('the four answers', () => {
  it('regulatory plan: names the zone, and its règlement', () => {
    const a = flood({ city: [{ code: 'BS', polys: [sq(-10, -10, 20)] }], paris: everywhere });
    expect(a).toMatchObject({ is: 'zone', text: expect.stringMatching(/« Zone bleu sombre » du PPRI de Paris.*Lire le règlement/) });
    expect(flood({ zones: [zone()] }).text).toContain('PPRI Val de Tours, approuvé le 18/07/2016');
    expect(ofFlood.plan.read!({ ...plan, zones: [zone()] }, o)).toContain('Règlement : http://x/reglement.pdf');
  });
  it('regulatory plan: "outside" only in Paris, and never beside a zone', () => {
    const far = [{ code: 'BC', polys: [sq(80, 0, 20)] }];
    expect(flood({ paris: everywhere, city: far })).toMatchObject({ is: 'hors', text: expect.stringContaining('étudié') });
    expect(flood({ paris: everywhere, city: far }, [60, 10])).toMatchObject({ is: 'non-couvert', text: expect.stringContaining('à 20 m de') });
    expect(flood({})).toEqual({ is: 'non-couvert', text: NOTHING });
    expect(say(flood({}))).toBe('Aucune zone cartographiée par cette source ici, cela ne veut pas dire aucun risque.');
  });
  it('regulatory plan: says that a plan exists when its zones are not published', () => {
    expect(flood({ subject: [{ commune: { code: '37261', polys: everywhere }, plan: 'PPRI X', state: 'approuvé' }] })).toMatchObject({ is: 'non-couvert', text: expect.stringContaining('plan inondation approuvé (PPRI X)') });
    expect(flood({ paris: everywhere, limits: [{ name: 'PPRI Y', date: null, file: '', topic: 'eau', polys: everywhere }] })).toMatchObject({ is: 'zone', text: expect.stringContaining('zone précise non publiée') });
  });
  it('regulatory plan: names every plan of the commune, nearest zones first', () => {
    const commune = { code: '44109', polys: everywhere };
    const subject = [{ commune, plan: 'PPRi-Sèvre Nantaise', state: 'approuvé' as const }, { commune, plan: 'PPRi-Loire aval dans l’agglomération nantaise', state: 'approuvé' as const }, { commune, plan: 'PPRi-Sèvre Nantaise', state: 'approuvé' as const }];
    const zones = [zone({ plan: 'PPRI Loire aval dans l’agglomération nantaise', polys: [sq(300, 0, 20)] }), zone({ plan: 'PPRI Sèvre nantaise', polys: [sq(2000, 0, 20)] })];
    const { is, text } = flood({ subject, zones });
    expect(is).toBe('non-couvert');
    expect(text).toMatch(/2 plans inondation.*Loire aval.*300 m.*Sèvre/);
    expect(text.match(/Sèvre/g)).toHaveLength(1);
    // Without zones in sight the order says nothing: both are still named.
    expect(flood({ subject }).text).toMatch(/Sèvre.*Loire/);
  });
  it('regulatory plan: a parcel beside a zone is next to it, not in it', () => {
    const answer = (x: number) => { const parcel = [sq(x, 0, 9.5)]; return planAnswer({ ...plan, zones: [zone()] }, atPlace(parcel), fromPlace(parcel)); };
    expect(answer(-20)).toMatchObject({ is: 'non-couvert', text: expect.stringMatching(/hors des zones colorées, mais à 1 m de/) });
    expect(answer(-19).is).toBe('non-couvert'); // drawn half a metre over the edge
    expect(answer(-17).is).toBe('zone');
    // A small zone and a parcel one metre wide are not lost.
    expect(atPlace([sq(0, 0, 60)])([sq(30.2, 30.2, 0.3)])).toBe(true);
    expect(atPlace([{ ring: [[0, 0], [30, 0], [30, 1], [0, 1]], holes: [] }])([sq(10, -5, 10)])).toBe(true);
  });
  it('hazard studies', () => {
    const f = [{ scenario: 'moyen', cause: 'débordement de cours d’eau', polys: [sq(-10, -10, 20)] }];
    const tri = { studied: everywhere, names: ['Tours'] };
    expect(risk({ ...tri, floods: f })).toMatchObject({ is: 'zone', text: expect.stringContaining('moyenne ou centennale') });
    expect(risk({ ...tri, floods: f }, [90, 90])).toMatchObject({ is: 'hors', text: expect.stringMatching(/TRI Tours.*Tout n’y est pas étudié/) });
    expect(risk({ ...tri, floods: f }, [30, 0]).text).toContain('une surface inondable est à 20 m');
    expect(risk({ rough: [{ cause: 'mer', polys: everywhere }] })).toMatchObject({ is: 'zone', text: expect.stringContaining('2011 (mer)') });
    expect(risk({})).toEqual({ is: 'non-couvert', text: NOTHING });
  });
  it('groundwater: a cell of class 0 is studied, no cell is not', () => {
    const cell = (code: string) => ({ cells: [{ code, name: 'Classe', trust: 'forte', polys: everywhere }] });
    const w = (d: Partial<GroundwaterData>) => groundwaterAnswer({ ...water, ...d }, atPoint(o)).is;
    expect([w(cell('1')), w(cell('autre')), w(cell('0')), w({}), w({ ...cell('0'), cellars: everywhere }), w({ cellars: everywhere })]).toEqual(['zone', 'zone', 'hors', 'non-couvert', 'zone', 'zone']);
  });
  it('ground', () => {
    const g = (d: Partial<GroundData>) => groundAnswer({ ...ground, ...d }, atPoint(o), (p) => Math.hypot(...p));
    expect(g({ paris: everywhere, quarries: everywhere })).toMatchObject({ is: 'zone', text: expect.stringContaining('anciennes carrières') });
    expect(g({ paris: everywhere }).is).toBe('hors');
    expect(g({ paris: everywhere, spots: [{ at: [30, 0], what: 'cavite', name: 'cavité : cave' }] }).is).toBe('zone');
    expect(g({ spots: [{ at: [90, 0], what: 'cavite', name: 'cavité : cave' }] })).toEqual({ is: 'non-couvert', text: NOTHING });
  });
  it('clay: low exposure is a zone, a blank is not covered', () => {
    const c = (zs: { level: string; polys: Poly[] }[]) => clayAnswer({ view, parcel: [], paris: [], zones: zs }, atPoint(o));
    expect(c([{ level: 'faible', polys: everywhere }])).toMatchObject({ is: 'zone', text: expect.stringContaining('exposition faible') });
    expect(c([])).toEqual({ is: 'non-couvert', text: NOTHING });
    expect(clayAnswer({ view, parcel: [], paris: everywhere, zones: [] }, atPoint(o)).text).toMatch(/Paris n’est pas cartographié/);
  });
  it('sites: never "outside", and counts those without a position', () => {
    const away = (p: Pt) => Math.hypot(...p);
    expect(soilAnswer({ view, parcel: [], areas: [], dots: [], unplaced: 5 }, atPoint(o), away, 50)).toMatchObject({ is: 'non-couvert', text: expect.stringMatching(/pas dire aucun risque\. 5 sites/) });
    expect(soilAnswer({ view, parcel: [], areas: [{ kind: 'sis', name: 'Usine', polys: everywhere }], dots: [], unplaced: 0 }, atPoint(o), away, 50)).toMatchObject({ is: 'zone', text: expect.stringContaining('(SIS) : Usine') });
    expect(plantAnswer({ view, parcel: [], dots: [], unplaced: 44 }, away, 100, false)).toMatchObject({ is: 'non-couvert', text: expect.stringContaining('44 autres') });
  });
  it('sites: records piled on one point are set apart', () => {
    const at = (x: number) => ({ at: [x, 0] as Pt });
    const { sure, unplaced } = placed([at(1), at(1), at(1), at(1), at(5), at(5)]);
    expect([sure.length, unplaced.length]).toEqual([2, 4]);
    const says = (v: string) => adrift({ nature_localisation: v });
    expect(['Site non gélocalisé - Centroïde commune', 'Site non géolocalisé - Centroïde de commune', 'Géocodage non vérifié', 'Manuel vérifié', 'Non renseigné'].map(says)).toEqual([true, true, false, false, false]);
    expect(placed([{ ...at(9), adrift: true }]).unplaced).toHaveLength(1);
    expect([regimeOf('A'), regimeOf('zzz'), toPlant({ cd_regime: 'NEANT' }, o)]).toEqual(['icpe-a', 'icpe-autre', null]);
  });
});

describe('sheets', () => {
  const data: Record<string, unknown> = {
    'inondation-plan': plan, 'inondation-alea': hazard, 'inondation-nappe': water, 'sol-carrieres': ground, 'sol-argiles': { view, parcel: [], paris: [], zones: [] },
    'sols-pollues': { view, parcel: [], areas: [], dots: [], unplaced: 0 }, 'installations-classees': { view, parcel: [], dots: [], unplaced: 0 },
  };
  it('carry the warning, and never read as "no risk" when nothing is known', () => {
    expect(maps.map((m) => m.id)).toEqual(Object.keys(data));
    for (const m of maps) {
      const d = m.draw(data[m.id], tools);
      expect(d.notes[0], m.id).toBe(INDICATIVE);
      expect(d.total, m.id).toMatch(/cela ne veut pas dire aucun risque/);
      expect(m.read!(data[m.id], o), m.id).toMatch(/cela ne veut pas dire aucun risque/);
      expect(m.missing, m.id).toMatch(/non récupér.*Cela ne veut pas dire/);
    }
  });
  it('says where Paris is not mapped for clay, and what white means on its flood plan', async () => {
    serve((u) => (u.includes('BDTOPO') ? geo([{ p: everywhere[0], v: { code_insee: '75056' } }], { numberMatched: 1, numberReturned: 1, totalFeatures: 1 }) : ''));
    await expect(maps.find((m) => m.id === 'sol-argiles')!.load(request)).rejects.toThrow(/s’arrête aux limites de Paris/);
    const near = { view, parcel: [], paris: everywhere, outside: false, city: [{ code: 'BS', polys: [{ ring: [[10, -5], [20, -5], [20, 5], [10, 5]], holes: [] }] }], zones: [], limits: [], subject: [] } as never;
    expect(ofFlood.plan.read!(near, o)).toMatch(/bleu clair jusqu’à leur axe.*zone rouge/);
    expect(ofFlood.plan.draw(near, tools).notes.join()).toMatch(/pourcentages ne les comptent pas/);
  });
  it('knows the six zones of the Paris plan and refuses a seventh', async () => {
    expect(PPRI.map((c) => c.id)).toEqual(['V', 'BC', 'BCH', 'BS', 'BSH', 'R']);
    const paris = (code: string): Route => (u) => {
      if (u.includes('BDTOPO')) return geo([{ p: everywhere[0], v: { code_insee: '75056' } }], { numberMatched: 1, numberReturned: 1, totalFeatures: 1 });
      if (u.includes('wfs_sup')) return geo([], { numberMatched: 0 });
      if (u.includes('/exports/')) return geo([{ p: sq(-10, -10, 20), v: { zonage: code } }]);
      return u.includes('/records') ? '{"total_count":1}' : '{"metas":{"default":{"records_count":200}}}';
    };
    serve(paris('BS'));
    const d = await ofFlood.plan.load(request);
    expect(ofFlood.plan.draw(d, tools).total).toContain('Zone bleu sombre');
    expect(ofFlood.plan.read!(d, o)).toContain('Zone bleu sombre');
    serve(paris('XX'));
    await expect(ofFlood.plan.load(request)).rejects.toThrow('zone inconnue');
  });
});
