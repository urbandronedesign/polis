/** Things the map once said that were false. */
import { describe, expect, it } from 'vitest';
import { BANDS } from '../context/themes/environnement/noise';
import { AGES, DENSITIES, HEIGHTS } from '../context/classes';
import { creditLine, QUIET } from '../map/map';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import type { Poly } from '../context/geo';
import { sunPath, windAndSlope } from './around';
import { clayWord, factsOf } from './facts';
import { onceEach } from './geometry';
import { actOf, changes, COLOR, filetName, heightsHere, heightsSaid, lineOf, lineStyle, onlyOn, readItems } from './plu';
import { creditOf, defaults, existsIn, LAYERS, layerById } from './registry';
import { drawContours } from './relief';
import { firstZoom, VEIL } from './render';
import { SLOPES } from './roofs';
import { VEILS } from './sets';
import { sourceAt, undated } from './themes';

const plot: Poly = { ring: [[-10, -10], [10, -10], [10, 10], [-10, 10]], holes: [] };
const wide: Poly = { ring: [[-90, -90], [90, -90], [90, 90], [-90, 90]], holes: [] };

describe('PLU: whose rule, and from which act', () => {
  it('names the act of each shape, and never calls a version an approval', () => {
    expect(actOf({ idurba: '244400404_PLUI_20261203', datappro: null })).toBe('PLUi, version du 03/12/2026');
    expect(actOf({ idurba: '244400404_PSMV_20231206' })).toBe('PSMV, version du 06/12/2023');
    expect(actOf({ idurba: '75056_PLU_20260616', datappro: '' })).toBe('PLU, version du 16/06/2026');
    expect(actOf({ idurba: '75056_PLU_20260616', datappro: '20241120' })).toBe('PLU, approuvé le 20/11/2024');
  });
  it('does not cite the PLU for a public-utility servitude', () => {
    expect(actOf({ partition: '172014607_SUP_44_AC1' })).toContain('acte de servitude');
    expect(actOf({})).toBe('document non précisé par le GPU');
  });
  it('answers on the studied parcel only, and says so next door', () => {
    const items = [{ label: 'EVP', key: 'EVP', acts: new Set(['PLUi, version du 03/12/2026']), polys: [wide], lines: [], points: [] }];
    const read = onlyOn([plot], 'Prescriptions', (p) => readItems(items, p, 1));
    expect(read([0, 0])).toMatchObject({ text: 'EVP', date: 'Document : PLUi, version du 03/12/2026' });
    expect(read([50, 0])).toEqual({ text: 'Prescriptions connues pour la parcelle étudiée seulement.', aside: true });
  });
  it('says both heights when the street line and the area differ, as in Nantes', () => {
    expect(heightsHere(['R+1+C'], ['R+3+C'])).toBe('Au contact de la parcelle : R+1+C (zone) et R+3+C (ligne du plan). À vérifier.');
    expect(heightsHere(['31 m'], [])).toBe('Au contact de la parcelle : 31 m. À vérifier.');
    expect(heightsHere(['8 m'], [], ['12 m'])).toContain('Au coin seulement : 12 m');
    expect(heightsHere([], [])).toBeUndefined();
  });
  it('says the parcel’s heights in the words of the panel', () => {
    const d = (codeInsee: string, planFacts: object[], more = {}) => ({ parcel: { codeInsee }, tierA: { documentType: 'PLU' }, planFacts, ...more }) as unknown as ParcelDossier;
    const f = (label: string, value: string) => ({ label, value });
    const n = heightsSaid(d('44109', [f('Hauteur au plan, construction sur rue', 'R+3+C, ligne du plan (épannelage) sur 28 m'), f('Hauteur au plan, reste de l’îlot', 'R+1+C (toute la parcelle)'), f('Lire la hauteur sur rue', 'x')]));
    expect(n.total).toBe('Construction sur rue : R+3+C, ligne du plan (épannelage) sur 28 m. Reste de l’îlot : R+1+C (toute la parcelle). À vérifier.');
    expect(n.how).toContain('Hauteur sur rue : x');
    const p = heightsSaid(d('75111', [f('Plafond des hauteurs', '31 m'), f('Filet de couleur', 'noir, trait continu : verticale 20 m — sur 9 m'), f('OAP sectorielle', 'non')], { paris: { filets: [{}] } }));
    expect(p.total).toBe('Plafond des hauteurs : 31 m. Filet de couleur : noir, trait continu : verticale 20 m — sur 9 m. À vérifier.');
    expect(p.how).toMatch(/UG\.3\.2\.4, p\. 72 à 74/);
    expect(heightsSaid(d('44109', [])).total).toBe('Hauteurs de la parcelle : non récupérées');
  });
  it('draws a higher level darker and thicker, and a tick where it changes', () => {
    const w = ['R+C', 'R+1+C', 'R+2+C', 'R+3+C', 'R+5+C'].map((t) => lineStyle(t).width);
    expect([...w].sort((a, b) => a - b)).toEqual(w);
    expect(new Set(w).size).toBe(5);
    expect(lineStyle('7').dash).toBeDefined();
    const run = (text: string, x: number): { text: string; lines: [number, number][][] } => ({ text, lines: [[[x, 0], [x + 20, 0]]] });
    expect(changes([run('R+3+C', 0), run('R+5+C', 20)])).toHaveLength(1);
    expect(changes([run('R+3+C', 0), run('R+3+C', 20)])).toHaveLength(0);
  });
  it('draws a limit shared by two zones once, even when one has a corner more', () => {
    const got = onceEach([[[0, 0], [10, 0], [10, 10]], [[10, 10], [10, 4], [10, 0], [20, 0]]]);
    const long = got.reduce((m, l) => m + l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0), 0);
    expect(long).toBeCloseTo(30, 5);
  });
  it('names a filet by its colour, an unknown code by a question', () => {
    expect(filetName('noir, trait continu : verticale 20 m, couronnement selon la largeur de voie')).toBe('Filet noir');
    expect(filetName('code Z/? non reconnu, à lire au plan')).toBe('Filet ?');
  });
  it('tells the Paris protections apart by the line', () => expect(new Set(['plub_evp', 'plub_elpv', 'plub_srv_mce', 'plub_surf_pvp', 'plub_vec', 'plub_batmodrn', 'plub_res_equi', 'plub_hmc', 'plub_oap_perim'].map((x) => JSON.stringify(lineOf(x)))).size).toBe(9));
  it('has a colour of its own', () => {
    for (const c of [...BANDS.LD, ...BANDS.LN]) expect(c.fill.toLowerCase()).not.toBe(COLOR.prescription);
  });
});

describe('colours over the background', () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lab = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    const [l, m, s] = [0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b, 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b, 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b].map(Math.cbrt);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const gap = (a: number[], b: number[]) => { const [p, q] = [lab(a), lab(b)]; return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  const over = (c: number[], back: number[], veil: number) => c.map((v, i) => v * veil + back[i] * (1 - veil));
  /** Building, public building, school, park, street, water, white and text grey of IGN's plan. */
  const PLAN = ['#ede4cd', '#ffb0b0', '#dcd2ee', '#dde8cf', '#fff2bf', '#bfe0f2', '#ffffff', '#c8c0b0'].map(rgb);
  const quiet = (c: number[], floor: number) => { const g = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; return [0, 1, 2].map(() => floor + (1 - floor) * g); };
  const ramps = { hauteurs: HEIGHTS, epoques: AGES, densites: DENSITIES, pentes: SLOPES, jour: BANDS.LD, nuit: BANDS.LN };
  const wrong = (backs: number[][], veil: number) => Object.entries(ramps).flatMap(([name, all]) => {
    const own = all.filter((c) => !c.unknown && /^#/.test(c.fill)).map((c) => rgb(c.fill));
    const legend = own.map((c) => over(c, [1, 1, 1], veil));
    return backs.flatMap((b) => own.flatMap((c, i) => { const seen = over(c, b, veil); const near = legend.map((l) => gap(l, seen)); return near.indexOf(Math.min(...near)) === i ? [] : [`${name} ${i}`]; }));
  });
  it('was wrong with the lively plan and a thin veil', () => expect(wrong(PLAN, 0.62).length).toBeGreaterThan(20));
  it('at every strength the reader can choose', () => {
    for (const { value } of VEILS) {
      expect(wrong(PLAN.map((c) => quiet(c, QUIET.plan['raster-brightness-min'])), value), `plan ${value}`).toEqual([]);
      expect(wrong([0.1, 0.25, 0.4, 0.6, 0.8, 1].map((v) => quiet([v, v, v], QUIET.photo['raster-brightness-min'])), value), `photo ${value}`).toEqual([]);
    }
  });
  it('and would be wrong with a paler one', () => expect(wrong(PLAN.map((c) => quiet(c, QUIET.plan['raster-brightness-min'])), 0.65).length).toBeGreaterThan(20));
  it('stays nearest its own class over the quiet plan', () => expect(wrong(PLAN.map((c) => quiet(c, QUIET.plan['raster-brightness-min'])), VEIL)).toEqual([]));
  it('and over the quiet aerial photo, from dark roofs to pale ones', () =>
    expect(wrong([0.1, 0.25, 0.4, 0.6, 0.8, 1].map((v) => quiet([v, v, v], QUIET.photo['raster-brightness-min'])), VEIL)).toEqual([]));
});

describe('place and default layers', () => {
  it('lists only what can exist in the city', () => {
    const listed = (code: string) => LAYERS.filter((l) => existsIn(l, code)).map((l) => l.id);
    for (const id of ['plu-filets', 'plu-paris', 'transports-frequence', 'no2']) { expect(listed('75111')).toContain(id); expect(listed('44109')).not.toContain(id); }
    expect(listed('75111').length - listed('44109').length).toBe(4);
  });
  it('starts with zoning, filets in Paris, nearby stops and trees', () => {
    expect(defaults('75111').sort()).toEqual(['arbres', 'arrets-proches', 'plu-filets', 'plu-zones']);
    expect(defaults('44109').sort()).toEqual(['arbres', 'arrets-proches', 'plu-zones']);
  });
  it('does not credit the City of Paris in Nantes', () => {
    const s = layerById('sol-carrieres')!.source;
    expect(sourceAt(s, '75111')).toContain('Ville de Paris');
    expect(sourceAt(s, '44109')).not.toContain('Paris');
    expect(sourceAt(s, '44109')).toContain('Géorisques');
    expect(creditOf(s, '44109')).not.toContain('Ville de Paris');
  });
  it('names the one service that gave the stops', () => {
    for (const id of ['transports-arrets', 'transports-a-pied']) {
      const s = layerById(id)!.source;
      expect(sourceAt(s, '75111')).toContain('Île-de-France Mobilités');
      expect(sourceAt(s, '75111')).not.toContain('OpenStreetMap');
      expect(creditOf(sourceAt(s, '44109'), '44109')).toContain('OpenStreetMap');
      expect(sourceAt(s, '44109')).not.toContain('Île-de-France');
      expect(sourceAt(s, '78646', 'osm')).not.toContain('Mobilités');
    }
    expect(sourceAt(layerById('transports-a-pied')!.source, '44109')).toContain('IGN');
  });
  it('credits each producer once', () => expect(creditLine(['IGN', 'OpenStreetMap', 'IGN', 'OpenStreetMap', 'INSEE'])).toEqual(['IGN', '© contributeurs OpenStreetMap', 'INSEE']));
  it('has one entry for the INSEE maps and one for noise', () => {
    const of = (id: string) => LAYERS.filter((l) => l.family?.id === id);
    expect([of('population').length, of('bruit').length]).toEqual([6, 2]);
  });
});

describe('ground', () => {
  const d = (codeInsee: string) => ({ parcel: { codeInsee }, tierA: { documentType: 'PLU' }, rules: [] }) as unknown as ParcelDossier;
  const site = (over: object) => ({ sun: { winterSolsticeNoonAltitudeDeg: 18, summerSolsticeNoonAltitudeDeg: 65 }, risks: null, transport: null, topography: null, environment: null, wind: null, climate: null, ...over }) as unknown as SiteData;
  const fact = (id: string, code: string, s: SiteData, clay?: string) => factsOf(d(code), s, false, clay).find((f) => f.id === id)!;

  it('gives a slope as approximate, and a direction only when there is one', () => {
    const topo = (steady: boolean) => site({ topography: { elevationM: 40, slope: { slopePct: 3.3, aspectDeg: 135 }, steady, source: 'LiDAR HD' } });
    expect(fact('relief', '75111', topo(true)).value).toBe('40 m · ≈ 3 % SE');
    expect(fact('relief', '75111', topo(false)).value).toBe('40 m · ≈ 3 %');
  });
  it('says clay is not covered in Paris, and reads the map when the point service is down', () => {
    expect(fact('argiles', '75111', site({})).state).toBe('uncovered');
    expect(fact('argiles', '44109', site({})).state).toBe('missing');
    expect(fact('argiles', '44109', site({}), 'Parcelle : Exposition moyenne au retrait-gonflement des argiles.')).toMatchObject({ state: 'known', value: 'moyenne' });
    expect(clayWord('Parcelle : Aucune zone cartographiée par cette source ici, cela ne veut pas dire aucun risque.')).toBe('aucune zone');
  });
  it('labels sun and wind from zoom 17 only, and lets them make room', async () => {
    const got = await sunPath.load({ frame: { lat0: 48.86, lon0: 2.38 }, site: site({ sun: { winterSolsticeNoonAltitudeDeg: 18, summerSolsticeNoonAltitudeDeg: 65 } }) } as never, { x0: -1, y0: -1, x1: 1, y1: 1 });
    expect(got.drawing.marks.length).toBeGreaterThan(0);
    expect(got.drawing.marks.every((m) => !m.always && firstZoom(m) === 17)).toBe(true);
    expect(firstZoom({ always: true, from: 17 })).toBe(17);
    // The question about shade must not bring the wind rose or the slope arrow.
    expect(got.drawing.rows.map((r) => r.c.id)).toEqual(['ete', 'hiver']);
    const other = await windAndSlope.load({ frame: { lat0: 48.86, lon0: 2.38 }, site: site({}) } as never, { x0: -1, y0: -1, x1: 1, y1: 1 });
    expect(other.drawing.rows).toEqual([]);
    expect(other.drawing.notes.join()).toContain('non récupéré');
  });
  it('states the interval, the source and the drop of contour lines', () => {
    const line = (z: number) => ({ z, closed: false, pts: [[0, z], [60, z]] as [number, number][] });
    const r = drawContours([10, 11, 12, 13, 14, 15, 16, 17].map(line), 1, { z: Float32Array.from([9.6, 17.4]), source: 'LiDAR HD' });
    expect(r.legend).toContain('tous les 1 m');
    expect(r.marks.map((m) => m.svg.id).join()).toMatch(/10 m.*15 m/);
    expect(r.notes[0]).toContain('LiDAR HD');
    expect(r.fills).toEqual([]);
  });
  it('draws flat ground thin, with one name per line, and the ground under a building as a guess', () => {
    const line = (z: number) => ({ z, closed: false, pts: [[-100, z - 35], [200, z - 35]] as [number, number][] });
    const house: Poly = { ring: [[0, -10], [20, -10], [20, 10], [0, 10]], holes: [] };
    const r = drawContours([34, 35, 36].map(line), 1, { z: Float32Array.from([33.5, 36.5]), source: 'LiDAR HD' }, [house]);
    expect(Math.max(...r.strokes.filter((s) => s.color !== '#ffffff').map((s) => s.width))).toBeLessThan(1.3);
    expect(r.marks).toHaveLength(3);
    const below = r.strokes.filter((s) => s.dash);
    expect(below.flatMap((s) => s.lines).map((l) => l[l.length - 1][0] - l[0][0])).toEqual([20, 20, 20]);
    expect(drawContours([34, 35, 36].map(line), 1, { z: Float32Array.from([33.5, 36.5]), source: 'LiDAR HD' }, null).notes.join()).toContain('bâtiments non récupérés');
  });
  it('leaves out a pit of the survey under a building, and keeps a real hollow', () => {
    const ring = (x: number, r: number) => ({ z: 35, closed: true, pts: Array.from({ length: 24 }, (_, i) => [x + r * Math.cos((i * Math.PI) / 12), r * Math.sin((i * Math.PI) / 12)] as [number, number]) });
    const house: Poly = { ring: [[-20, -20], [20, -20], [20, 20], [-20, 20]], holes: [] };
    const r = drawContours([ring(0, 12), ring(100, 12), ring(200, 5)], 1, { z: Float32Array.from([33, 41]), source: 'LiDAR HD' }, [house]);
    expect(r.strokes[0].lines).toHaveLength(1);
    expect(r.strokes[0].lines[0][0][0]).toBeCloseTo(112);
  });
  it('says how many buildings have no date', () => {
    const b = (since: string | null) => ({ since }) as never;
    expect(undated([b('1900-01-01Z'), b(null), b(null), b(null)])).toBe('Sans date : 3 bâtiments sur 4, soit 75 %');
    expect(undated([])).toBeUndefined();
  });
});
