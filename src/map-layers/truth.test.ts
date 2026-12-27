/** Things the map once said that were false. */
import { describe, expect, it } from 'vitest';
import { BANDS } from '../context/themes/environnement/noise';
import { AGES, DENSITIES, HEIGHTS } from '../context/classes';
import { creditLine, QUIET } from '../map/map';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import type { Poly } from '../context/geo';
import { around } from './around';
import { clayWord, factsOf } from './facts';
import { actOf, COLOR, onlyOn, readItems } from './plu';
import { creditOf, defaults, existsIn, LAYERS, layerById } from './registry';
import { drawContours } from './relief';
import { firstZoom, VEIL } from './render';
import { SLOPES } from './roofs';
import { VEILS } from './sets';
import { sourceAt } from './themes';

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
    const got = await around.load({ frame: { lat0: 48.86, lon0: 2.38 }, site: site({ sun: { winterSolsticeNoonAltitudeDeg: 18, summerSolsticeNoonAltitudeDeg: 65 } }) } as never, { x0: -1, y0: -1, x1: 1, y1: 1 });
    expect(got.drawing.marks.length).toBeGreaterThan(0);
    expect(got.drawing.marks.every((m) => !m.always && firstZoom(m) === 17)).toBe(true);
    expect(firstZoom({ always: true, from: 17 })).toBe(17);
  });
  it('states the interval, the source and the drop of contour lines', () => {
    const line = (z: number) => ({ z, closed: false, pts: [[0, z], [60, z]] as [number, number][] });
    const r = drawContours([10, 11, 12, 13, 14, 15, 16, 17].map(line), 1, { z: Float32Array.from([9.6, 17.4]), source: 'LiDAR HD' });
    expect(r.legend).toContain('tous les 1 m');
    expect(r.marks.map((m) => m.svg.id).join()).toMatch(/10 m.*15 m/);
    expect(r.notes[0]).toContain('LiDAR HD');
    expect(r.fills).toEqual([]);
  });
});
