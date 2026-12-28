import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { areaPathsD } from 'clipper2-ts';
import { makeFrame } from '../../volume/frame';
import { merged } from '../../map-layers/geometry';
import { layerById } from '../../map-layers/registry';
import { fromTheme } from '../../map-layers/themes';
import type { Box } from '../geo';
import { renderSheet } from '../sheet';
import { doubtfulForm, FORMS, form, formsIn, type FormData } from '../themes/environnement/form';
import { prices, pricesIn, sectionName, type PriceData } from '../themes/logement';
import { residents, squares2021 } from '../themes/population/squares';
import { NotCovered, type ThemeTools } from '../theme';
import { beyond, beyondShapes, prepared, type Forms, type Limits, type Prices, type Squares } from '.';
import { fromLaea } from './laea';

const file = <T>(name: string) => JSON.parse(readFileSync(new URL(`./${name}.json`, import.meta.url), 'utf8')) as T & { licence: string; source: string };
const [limits, forms, squares, sales] = [file<Limits>('limites'), file<Forms>('formes'), file<Squares>('population-2021'), file<Prices>('prix')];
const box = (r: number): Box => ({ x0: -r, y0: -r, x1: r, y1: r });
const sedaine = makeFrame(2.37896, 48.85911);
const bellamy = makeFrame(-1.5585, 47.2256);
const tools = (view: Box): ThemeTools => ({
  view, scale: 5000, k: 1, mm: 0.2, put: ([x, y]) => [x / 5, -y / 5], path: (p) => (p.length ? 'M0 0' : ''), line: () => '',
  areas: (c, p) => (p.length ? `<areas id="${c.id}" n="${p.length}"/>` : ''), label: (_at, _size, text) => `<text>${text}</text>`,
});

describe('extracts for Paris and Nantes Métropole', () => {
  it('stay light, and say their source and licence', () => {
    const bytes = ['limites', 'formes', 'population-2021', 'prix'].reduce((s, n) => s + readFileSync(new URL(`./${n}.json`, import.meta.url)).length, 0);
    expect(bytes).toBeLessThan(6e6);
    for (const f of [limits, forms, squares, sales]) { expect(f.licence).toBe('Licence Ouverte 2.0'); expect(f.source.length).toBeGreaterThan(20); }
  });
  it('are for 25 towns', () => {
    expect(['75111', '75056', '44109', '44162', '69123', '93100', '44184', null].map(prepared)).toEqual([true, true, true, true, false, false, false, false]);
  });
  it('know where they stop', () => {
    expect(beyond(limits, sedaine, box(500))).toEqual([]);
    // Montreuil town hall: outside. Porte de Montreuil: on the limit.
    const out = beyond(limits, makeFrame(2.4434, 48.8617), box(300));
    expect(Math.abs(areaPathsD(merged(out)))).toBeCloseTo(360_000, -3);
    const edge = Math.abs(areaPathsD(merged(beyond(limits, makeFrame(2.4135, 48.8535), box(500)))));
    expect(edge).toBeGreaterThan(50_000);
    expect(edge).toBeLessThan(950_000);
    expect(beyondShapes([], box(10))).toHaveLength(1);
  });
});

describe('INSEE squares of 2021', () => {
  it('fall on the very squares IGN serves', () => {
    // The square of IGN's answer around 2.3785, 48.8585 (population.test.ts), corner by corner.
    const s = squares2021(squares, sedaine, box(300)).find((q) => { const c = sedaine.toLonLat(q.poly.ring[0]); return Math.hypot(c[0] - 2.37711372, c[1] - 48.8575438) < 1e-4; });
    expect(s).toBeDefined();
    for (const p of s!.poly.ring) {
      const [lon, lat] = sedaine.toLonLat(p);
      const near = [[2.37711372, 48.8575438], [2.37683784, 48.85933176], [2.37955078, 48.85951762], [2.37982657, 48.85772965]].map(([x, y]) => Math.hypot((x - lon) * 73_000, (y - lat) * 111_000));
      expect(Math.min(...near)).toBeLessThan(0.5);
    }
  });
  it('bear the order of size of the two cities', () => {
    // Filosofi leaves out those living in homes and hostels: a little under the 2.13 million of the census.
    const e = squares.squares.map((q) => ({ q, at: fromLaea((q[0] + 0.5) * 200, (q[1] + 0.5) * 200) }));
    const inner = e.filter(({ at }) => Math.hypot((at[0] - 2.347) * 73, (at[1] - 48.859) * 111) < 3).reduce((s, { q }) => s + q[3], 0);
    expect(inner / (Math.PI * 900)).toBeGreaterThan(150);
    expect(inner / (Math.PI * 900)).toBeLessThan(350);
    for (const q of squares.squares) { expect(q).toHaveLength(squares.fields.length); expect(q[4]).toBeLessThanOrEqual(q[3] + 0.11); expect([0, 1]).toContain(q[2]); }
  });
  it('refuses columns in another order', () => {
    expect(() => squares2021({ ...squares, fields: [...squares.fields].reverse() }, sedaine, box(300))).toThrow();
  });
  it('counts about 20,000 people around rue Sedaine', () => {
    const n = residents(squares2021(squares, sedaine, box(500)), box(500));
    expect(n).toBeGreaterThan(20_000);
    expect(n).toBeLessThan(50_000);
  });
});

describe('prices of flats', () => {
  it('never give a price, nor the number, under 11 sales', () => {
    for (const [id, price, n] of sales.sections) {
      expect(price === null ? n === 0 || n === -1 : n >= 11, id).toBe(true);
      if (price !== null) { expect(price).toBeGreaterThan(1000); expect(price).toBeLessThan(30_000); }
    }
    const none = (p: string) => sales.sections.filter((s) => s[0].startsWith(p) && s[1] === null).length;
    expect([none('75'), none('44109'), sales.sections.filter((s) => s[0].startsWith('75')).length]).toEqual([353, 59, 1388]);
    expect([sales.from, sales.to]).toEqual(['2023-01-02', '2025-12-31']);
  });
  const d = pricesIn(sales, sedaine, box(500), '75111');
  it('draw one class per section, the empty ones apart', () => {
    const got = prices.draw(d, tools(box(500)));
    expect(d.out).toEqual([]);
    expect(got.period).toBe('ventes de janvier 2023 à décembre 2025');
    expect(got.total).toMatch(/^Section [A-Z]{2}, celle de la parcelle : 1?\d?\s?\d[\s\u202f]\d{3} €\/m², médiane de \d+ ventes/);
    expect(got.notes.join(' ')).toContain('ni un prix du terrain');
    const few: PriceData = { ...d, sections: d.sections.map((s) => ({ ...s, price: null, sales: -1 })) };
    const blank = prices.draw(few, tools(box(500)));
    expect(blank.body).toContain('id="peu"');
    expect(blank.body).not.toMatch(/id="c\d"|<text/);
    expect(blank.total).toContain('de 1 à 10 ventes, prix non donné');
  });
  it('says the section, never an address', () => {
    expect(prices.read!(d, [0, 0])).toMatch(/^Section cadastrale [A-Z]{2} · .* médiane de \d+ ventes d’appartements$/);
    expect(prices.read!(d, [5000, 0])).toBe('Hors du territoire préparé');
    expect([sectionName('75111000AB'), sectionName('440180000A'), sectionName('44194123ZH')]).toEqual(['AB', 'A', '123 ZH']);
  });
  it('keeps to its territory', async () => {
    await expect(prices.load({ frame: sedaine, lon: 0, lat: 0, view: box(1), parcel: [], codeInsee: '69123' })).rejects.toThrow(NotCovered);
  });
});

describe('urban form', () => {
  it('has a name for every class of the file', () => {
    const codes = new Set(FORMS.map((c) => c.id));
    for (const [code, h, ...rest] of forms.items) { expect(codes.has(code)).toBe(true); expect(h).toBeLessThan(330); for (const v of rest.slice(0, 4) as number[]) expect(v >= 0 && v <= 100).toBe(true); }
  });
  it('flags a class its own figures contradict', () => {
    expect([doubtfulForm({ code: '9', built: 45 }), doubtfulForm({ code: '9', built: 30 }), doubtfulForm({ code: '2', built: 61 }), doubtfulForm({ code: '2', built: 20 }), doubtfulForm({ code: 'A', built: 0 })]).toEqual([true, false, false, true, false]);
  });
  it.each([['Paris', sedaine, '2'], ['Nantes', bellamy, '']])('covers the centre of %s, and says it is no temperature', (_, frame, code) => {
    const d: FormData = formsIn(forms, frame, box(500));
    const missing = Math.abs(areaPathsD(merged(d.out))) / 1e6;
    expect(missing).toBeLessThan(0.03);
    const got = form.draw(d, tools(box(500)));
    expect(got.total).toMatch(/^Autour de la parcelle : /);
    if (code) expect(got.total).toContain(`: ${code} · `);
    expect(form.legend).toContain('pas une température');
    expect(JSON.stringify(got)).not.toMatch(/°|degrés de/);
  });
});

describe('urban form on the live map', () => {
  it('never lays one class over another: the veil would give a colour that is in no legend', async () => {
    const d = formsIn(forms, bellamy, box(400));
    const layer = fromTheme({ ...form, load: async () => d }, { group: 'Environnement' });
    const got = await layer.load({ frame: bellamy, parcel: [], codeInsee: '44109' } as never, box(400));
    const areas = got.drawing.fills.map((f) => Math.abs(areaPathsD(merged(f.polys))));
    const all = Math.abs(areaPathsD(merged(got.drawing.fills.flatMap((f) => f.polys))));
    expect(areas.reduce((a, b) => a + b, 0) / all).toBeCloseTo(1, 2);
    expect(layerById('formes-chaleur')).toBeDefined();
  });
});

describe('printed sheets', () => {
  it.each([[prices, 5000, pricesIn(sales, sedaine, box(700), '75111')], [form, 10000, formsIn(forms, sedaine, box(1100))]] as const)('carry the legend, the source and the reservations of %#', (map, scale, data) => {
    const none = { ok: true as const, items: [], at: new Date(0) };
    const svg = renderSheet({ kind: 'theme', theme: { map, data, at: new Date(0) }, format: 'A4', scale, data: { buildings: none, streets: none, water: none }, parcel: [], label: 'Essai' } as never)!;
    expect(svg).toContain(map.title);
    expect(svg).toContain('Licence Ouverte 2.0');
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});
