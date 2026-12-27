import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeFrame, type Pt } from '../volume/frame';
import { ageClass, densityClass, doubtfulHeight, heightClass, useClass, widthClass, type Building } from './classes';
import { fetchContext, toStreets, wfs, type ContextData } from './data';
import { areaIn, clipSegment, densityGrid, groundBox, hatch, joinLines, layout, lengthIn, scaleBar, straightest, toSheet, type Poly } from './geo';
import { renderSheet, wrap, type Sheet } from './sheet';
import { theme } from './theme';

const b = (o: Partial<Building> = {}): Building => ({ usage1: null, usage2: null, height: null, floors: null, since: null, light: false, ...o });
const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const frame = makeFrame(2.37896, 48.85911);
const box = { x0: -100, y0: -100, x1: 100, y1: 100 };

describe('classes', () => {
  it('keeps missing values apart', () => {
    expect([useClass(b()), useClass(b({ usage1: 'Indifférencié' })), heightClass(b()), heightClass(b({ height: 0 })), ageClass(b()), widthClass(null, 'Route à 1 chaussée'), widthClass(0, null)])
      .toEqual(Array(7).fill('inconnu'));
    expect(widthClass(null, 'Sentier')).toBe('chemin');
  });
  it('reads both uses, whichever comes first', () => {
    expect(useClass(b({ usage1: 'Résidentiel', usage2: 'Commercial et services' }))).toBe('mixte');
    expect(useClass(b({ usage1: 'Commercial et services', usage2: 'Résidentiel' }))).toBe('mixte');
    expect(useClass(b({ usage1: 'Annexe', usage2: 'Résidentiel' }))).toBe('logement');
    expect(useClass(b({ usage1: 'Indifférencié', usage2: 'Industriel' }))).toBe('production');
    expect(useClass(b({ usage1: 'Annexe' }))).toBe('annexe');
  });
  it('puts a limit in the class it opens', () => {
    expect([5.9, 6, 12, 25, 50].map((height) => heightClass(b({ height })))).toEqual(['c0', 'c1', 'c2', 'c4', 'c5']);
    expect(['1849-01-01Z', '1850-01-01Z', '1914-01-01Z', '1915-01-01Z', '2000-01-01Z'].map((since) => ageClass(b({ since })))).toEqual(['c0', 'c1', 'c1', 'c2', 'c5']);
    expect([0, 0.01, 0.2, 0.8, 1].map(densityClass)).toEqual(['vide', 'c0', 'c1', 'c4', 'c4']);
    expect([3.5, 4, 6, 9].map((w) => widthClass(w, null))).toEqual(['c0', 'c1', 'c2', 'c3']);
  });
  it('flags a height that does not fit the floors', () => {
    expect([[8, 5], [18, 6], [20, 1], [18, null]].map(([height, floors]) => doubtfulHeight(b({ height, floors })))).toEqual([true, false, true, false]);
  });
});

describe('true scale', () => {
  it('turns 100 m into 100, 50 and 20 mm', () => {
    for (const [scale, mm] of [[1000, 100], [2000, 50], [5000, 20]] as const) {
      const put = toSheet('A4', scale);
      expect(put([100, 0])[0] - put([0, 0])[0]).toBeCloseTo(mm, 9);
      expect(put([0, 0])[1] - put([0, 100])[1]).toBeCloseTo(mm, 9); // north is up
      const g = groundBox('A4', scale);
      expect(put([g.x0, g.y1])).toEqual([10, 10]);
    }
  });
  it('keeps ground distances from longitude and latitude', () => {
    // 0.01° of longitude, then of latitude, computed apart with Vincenty's formula on GRS80.
    expect(frame.toLocal([2.38896, 48.85911])[0]).toBeCloseTo(733.78, 1);
    expect(frame.toLocal([2.37896, 48.86911])[1]).toBeCloseTo(1112.07, 1);
  });
  it('draws a scale bar of a round length', () => {
    expect(scaleBar(1000, 44)).toEqual({ metres: 20, mm: 20 });
    expect(scaleBar(2000, 44)).toEqual({ metres: 50, mm: 25 });
    expect(scaleBar(5000, 44)).toEqual({ metres: 200, mm: 40 });
  });
  it('leaves room for the text on every sheet', () => {
    for (const f of ['A4', 'A3', 'A2', 'A1'] as const) {
      const l = layout(f);
      expect(l.col.x + l.col.w).toBeCloseTo(l.w - 10, 9);
    }
  });
});

describe('geometry', () => {
  it('cuts areas and lengths at the map edge, courtyards taken out', () => {
    expect(areaIn({ ring: sq(90, 0, 20), holes: [sq(95, 5, 10)] }, box)).toBeCloseTo(200 - 50, 9);
    expect(areaIn({ ring: sq(200, 0, 20), holes: [] }, box)).toBe(0);
    expect(lengthIn([[-150, 0], [0, 0], [0, 150]], box)).toBe(200);
    expect(clipSegment([-150, 120], [150, 120], box)).toBeNull();
  });
  it('measures built share per square', () => {
    const cells = densityGrid([{ ring: sq(-25, -25, 50), holes: [sq(-5, -5, 10)] }, { ring: sq(25, -25, 25), holes: [] }], box, 50);
    expect(cells).toHaveLength(25);
    const at = (x: number, y: number) => cells.find((c) => c.box.x0 < x && c.box.x1 > x && c.box.y0 < y && c.box.y1 > y)!.share;
    expect(at(0, 0)).toBeCloseTo(0.96, 9);
    expect(at(50, 0)).toBeCloseTo(0.25, 9);
    expect(at(0, 50)).toBe(0);
  });
  it('hatches around a courtyard, at any angle', () => {
    const rings = [sq(0.5, 0.5, 10), sq(3.5, 3.5, 4)];
    const len = (turn: number, pitch: number) => hatch(rings, pitch, turn).reduce((s, [a, c]) => s + Math.hypot(c[0] - a[0], c[1] - a[1]), 0);
    expect(hatch(rings, 1, 0)).toHaveLength(10 + 4);
    expect(len(0, 1)).toBeCloseTo(100 - 16, 9);
    expect(len(-Math.PI / 4, 0.01) * 0.01).toBeCloseTo(84, 0);
  });
  it('joins street pieces and finds where a name fits', () => {
    const joined = joinLines([[[0, 0], [10, 0]], [[30, 0], [20, 0]], [[10, 0], [20, 0]]]);
    expect(joined).toHaveLength(1);
    const s = straightest([[0, 0], [10, 0.1], [40, 0], [40, 15]], box)!;
    expect(Math.hypot(s[1][0] - s[0][0], s[1][1] - s[0][1])).toBeCloseTo(40, 6);
  });
});

const answer = (features: unknown[], numberMatched = features.length) => new Response(JSON.stringify({ features, numberMatched }));
const house = (id: string) => ({
  geometry: { type: 'Polygon', coordinates: [sq(0, 0, 10).map((p) => frame.toLonLat(p))] },
  properties: { cleabs: id, usage_1: 'Résidentiel', hauteur: 9 },
});

describe('data', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refuses a partial or odd answer instead of drawing false voids', async () => {
    vi.stubGlobal('fetch', async () => answer([house('a')], 3));
    await expect(wfs('batiment', 'x', frame, box)).rejects.toThrow('incomplète');
    vi.stubGlobal('fetch', async () => new Response('<ExceptionReport/>'));
    await expect(wfs('batiment', 'x', frame, box)).rejects.toThrow('inattendue');
  });
  it('asks page after page', async () => {
    const starts: string[] = [];
    vi.stubGlobal('fetch', async (u: string) => {
      const start = new URL(u).searchParams.get('STARTINDEX')!;
      starts.push(start);
      return answer(start === '0' ? Array.from({ length: 5000 }, (_, i) => house(`p${i}`)) : [house('last')], 5001);
    });
    expect(await wfs('batiment', 'x', frame, box)).toHaveLength(5001);
    expect(starts).toEqual(['0', '5000']);
  });
  it('forgets a failure and keeps a success', async () => {
    let calls = 0;
    vi.stubGlobal('fetch', async () => { calls++; return new Response('', { status: 503 }); });
    expect((await fetchContext(frame, box, 10)).buildings).toMatchObject({ ok: false });
    vi.stubGlobal('fetch', async () => { calls++; return answer([]); });
    expect((await fetchContext(frame, box, 10)).buildings).toMatchObject({ ok: true, items: [] });
    await fetchContext(frame, { x0: -50, y0: -50, x1: 50, y1: 50 }, 10); // inside what is kept
    expect(calls).toBe(6);
  });
  it('leaves tunnels out', () => {
    const road = (pos: string) => ({ geometry: { type: 'LineString', coordinates: [[2.379, 48.859], [2.38, 48.859]] }, properties: { cleabs: pos, position_par_rapport_au_sol: pos } });
    expect(toStreets([road('0'), road('-1'), road('1')], frame)).toHaveLength(2);
  });
});

describe('sheet', () => {
  const poly = (r: Pt[]): Poly => ({ ring: r, holes: [] });
  const at = new Date(2026, 11, 27);
  const data: ContextData = {
    buildings: { ok: true, at, items: [{ ...b({ usage1: 'Résidentiel' }), polys: [poly(sq(0, 0, 100))] }] },
    streets: { ok: false, error: 'HTTP 503' },
    water: { ok: false, error: 'HTTP 503' },
  };
  const s: Sheet = { kind: 'usage', format: 'A4', scale: 1000, data, parcel: [poly(sq(0, 0, 10))], label: '<b>93 & co</b>' };

  it('is a real-size drawing: 100 m measure 100 mm at 1:1000', () => {
    const svg = renderSheet(s)!;
    expect(svg).toContain('width="297mm" height="210mm" viewBox="0 0 297 210"');
    const xs = [.../<g id="logement"[^>]*><path d="M([^Z]+)Z/.exec(svg)![1].matchAll(/([\d.]+) [\d.]+/g)].map((m) => Number(m[1]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(100, 1);
  });
  it('carries scale, north, source, licence and what is missing, and escapes the label', () => {
    const svg = renderSheet(s)!;
    for (const t of ['id="echelle"', 'id="nord"', 'BD TOPO', 'Licence', '27/12/2026', 'non récupérés', 'Non renseigné']) expect(svg).toContain(t);
    expect(svg).not.toContain('<b>');
  });
  it('draws nothing when its own data failed', () => {
    expect(renderSheet({ ...s, kind: 'rues' })).toBeNull();
  });
  it('draws a themed map with its own legend, notes and sources, over pale buildings', () => {
    const map = theme<Poly[]>({
      id: 't', title: 'Essai <1>', legend: 'Zones', source: 'Producteur, 2026, licence.', missing: 'Essai : non récupéré', load: async () => [],
      draw: (zones, t) => ({ body: t.areas({ id: 'z', label: 'Zone', fill: '#123456' }, zones), rows: [{ c: { id: 'z', label: 'Zone', fill: '#123456' }, value: '1' }], notes: ['Note de lecture.'] }),
    });
    const zone = { ring: [[0, 0], [20, 0], [20, 20], [0, 20]] as [number, number][], holes: [] };
    const svg = renderSheet({ ...s, kind: 'theme', theme: { map, data: [zone], at: new Date(2026, 11, 28) } })!;
    for (const x of ['Essai &#60;1&#62;', 'id="z"', 'Producteur, 2026, licence.', 'Note de lecture.', 'id="batiments"', 'id="parcelle"']) expect(svg).toContain(x);
    expect(renderSheet({ ...s, kind: 'theme' })).toBeNull();
  });
  it('wraps text', () => expect(wrap('un deux trois', 2, 10)).toEqual(['un deux', 'trois']));
});
