import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MapBuilding } from '../context/data';
import { CATALOG } from '../map-layers/catalog';
import { blankDrawing, square, type Loaded, type MapLayer, type Place } from '../map-layers/model';
import { layerById } from '../map-layers/registry';
import { loadShared } from '../map-layers/shared';
import type { Pt } from '../volume/frame';
import { makeFrame } from '../volume/frame';
import { fetchGround, fetchNeighbours, type Ground, type Neighbour } from '../volume/site3d';
import { describeBuilding } from '../map-layers/themes';
import { blocksOf, facesOf } from './blocks';
import { groundMarks, roundLength } from './export';
import { countRows, dated, LOST, hatchOf, sourceLine, swatchOf, wrapped } from './legend';
import { chosen } from './names';
import { meets } from './paint';
import { CELL, slopeClass, slopes, SLOPES } from './slope';
import { ADVICE, EXTENTS, offered, SLOPE, THEMES } from './themes';

const box = (x: number, y: number, s = 10): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const ground = (half: number, n: number, z: (x: number, y: number) => number): Ground => {
  const step = (2 * half) / (n - 1);
  return { half, n, source: 'essai', z: Float32Array.from({ length: n * n }, (_, i) => z((i % n) * step - half, half - Math.floor(i / n) * step)) };
};
const fiche = (id: string, ring: Pt[], height: number | null = 12): MapBuilding => ({ id, polys: [{ ring, holes: [] }], usage1: null, usage2: null, height, floors: null, since: null, light: false });
const near = (id: string, ring: Pt[], more: Partial<Neighbour> = {}): Neighbour => ({ id, ring, holes: [], height: 12, groundZ: 30, onParcel: false, ...more });

describe('themes', () => {
  it('are layers of the main map, said so in the catalogue in both directions', () => {
    const drawn = THEMES.filter((t) => t.id !== SLOPE).map((t) => t.id).sort();
    for (const id of drawn) expect(layerById(id), id).toBeDefined();
    // Trees are drawn by the model itself.
    expect(Object.keys(CATALOG).filter((id) => id !== 'arbres' && CATALOG[id].drawn.volume === 'same').sort()).toEqual(drawn);
  });
  it('come close only to what bears it', () => {
    for (const t of THEMES) if (t.id !== SLOPE && t.extents.includes('site')) expect(CATALOG[t.id].minScale, t.id).toBeLessThanOrEqual(1000);
  });
  it('put a colour on buildings only when the value is that of a building', () => expect(THEMES.filter((t) => t.form === 'batiments').map((t) => t.id)).toEqual(['bati-usages', 'bati-hauteurs', 'bati-epoques']));
  it('say how fine each one is, and that a square is no building', () => {
    for (const t of THEMES) expect(t.grain.length, t.id).toBeGreaterThan(20);
    for (const t of THEMES) if (t.id.startsWith('pop-')) expect(t.grain).toContain('jamais par immeuble');
  });
  it('carry the advisory line when they come from a plan', () => { for (const id of ['plu-hauteurs', 'inondation-plan']) expect(THEMES.find((t) => t.id === id)!.advice).toBe(ADVICE); });
  it('are offered only where their source exists', () => {
    expect(offered('75111').some((t) => t.id === 'no2')).toBe(true);
    expect(offered('44109').some((t) => t.id === 'no2')).toBe(false);
  });
  it('say in one sentence what would be misread, and send nobody to a closed section', () => {
    for (const t of THEMES) {
      expect(t.warn.length, t.id).toBeGreaterThan(20);
      expect(t.warn.match(/[.]/g), t.id).toHaveLength(1);
      expect(`${t.warn} ${t.grain}`).not.toMatch(/ci-dessous|plus bas/);
    }
  });
  it('fit the shader', () => { for (const t of THEMES) expect(t.classes?.length ?? 0).toBeLessThanOrEqual(10); });
});

describe('slope', () => {
  const at = (g: ReturnType<typeof slopes>, [x, y]: Pt) => g.z[Math.round((g.y0 - y) / CELL) * g.w + Math.round((x - g.x0) / CELL)];
  it('reads an even slope, whatever its direction', () => {
    const g = slopes(ground(50, 41, (x, y) => 40 + 0.03 * x + 0.04 * y), () => false);
    expect(at(g, [0, 0])).toBeCloseTo(5, 1);
    expect(at(g, [48, 48])).toBeCloseTo(5, 1);
  });
  it('knows nothing under a building, and is not misled by the ground IGN makes up there', () => {
    const under = ([x, y]: Pt) => x > 0 && Math.abs(y) < 20;
    const g = slopes(ground(50, 41, (x, y) => (under([x, y]) ? 90 : 40)), under);
    expect(at(g, [10, 0])).toBeNaN();
    expect(at(g, [-5, 0])).toBeCloseTo(0, 3);
  });
  it('has a class for every value, and one of its own for the unknown', () => {
    expect([0, 1.9, 2, 5, 12, 20, 300, NaN].map(slopeClass)).toEqual(['c0', 'c0', 'c1', 'c2', 'c3', 'c4', 'c4', 'inconnu']);
    expect(SLOPES.find((c) => c.id === 'inconnu')!.unknown).toBe(true);
  });
});

describe('buildings', () => {
  const all = { shown: () => true, card: true };
  const far = ground(EXTENTS.quartier, 21, () => 30);
  it('colours those of the workshop, with their record', () => {
    const got = blocksOf({ ...all, neighbours: [near('a', box(0, 0)), near('b', box(50, 0))] }, [fiche('a', box(0, 0))], null);
    expect(got.map((b) => [b.drawn, b.of?.id])).toEqual([[true, 'a'], [true, undefined]]);
  });
  it('leaves out one that was taken away, near and far', () => {
    const got = blocksOf({ ...all, shown: (n) => n.id !== 'a', neighbours: [near('a', box(0, 0))] }, [fiche('a', box(0, 0))], far);
    expect(got).toEqual([]);
  });
  it('adds the district once, cut at its edge', () => {
    const got = blocksOf({ ...all, neighbours: [near('a', box(0, 0))] }, [fiche('a', box(0, 0)), fiche('b', box(300, 0)), fiche('c', box(495, 0)), fiche('d', box(520, 0))], far);
    expect(got.map((b) => [b.of?.id, b.drawn])).toEqual([['a', true], ['b', false], ['c', false]]);
    expect(Math.max(...got[2].ring.map((p) => p[0]))).toBe(500);
  });
  it('stops at the board on the site, and draws the whole building in the district', () => {
    const cut = [near('a', box(195, 0))];
    expect(Math.max(...blocksOf({ ...all, neighbours: cut }, [], null)[0].ring.map((p) => p[0]))).toBe(200);
    const wide = blocksOf({ ...all, neighbours: cut }, [fiche('a', box(195, 0))], far);
    expect(wide).toHaveLength(1);
    expect([wide[0].drawn, Math.max(...wide[0].ring.map((p) => p[0]))]).toEqual([false, 205]);
  });
  it('keeps true heights, and never guesses one', () => {
    const top = (height: number | null) => {
      const f = facesOf({ ring: box(0, 0), holes: [], base: 30, height, roof: null, of: null, drawn: false }, 28).faces[0];
      return Math.max(...Array.from(f).filter((_, i) => i % 3 === 1));
    };
    expect(top(12)).toBeCloseTo(14, 5);
    expect(top(null)).toBeCloseTo(2.2, 5);
  });
});

describe('legend', () => {
  it('keeps the empty steps of a scale, not an empty "unknown"', () => {
    expect(countRows(SLOPES, new Map([['c1', 1200]])).map((r) => r.value.replace(/\s/g, ' '))).toEqual(['0', '1 200', '0', '0', '0']);
  });
  it('never shows what is missing as a plain colour', () => {
    const lost = SLOPES[SLOPES.length - 1];
    expect(hatchOf(lost)).toEqual(LOST);
    expect(swatchOf({ c: lost, value: '' }, 0.8)).toContain('<pattern');
    expect(swatchOf({ c: SLOPES[0], value: '' }, 0.8)).not.toContain('<pattern');
  });
  it('cuts long sentences without losing a word', () => {
    const rows = wrapped('un deux trois quatre cinq', 10, (s) => s.length);
    expect(rows.join(' ')).toBe('un deux trois quatre cinq');
    expect(Math.max(...rows.map((r) => r.length))).toBeLessThanOrEqual(10);
  });
  it('gives source and day', () => expect(sourceLine({ source: 'IGN, Licence Ouverte 2.0.', at: new Date(2026, 11, 27) } as never)).toBe('Source : IGN, Licence Ouverte 2.0. Reçu le 27/12/2026.'));
});

describe('what falls on the model', () => {
  const d = (ring: Pt[]) => ({ ...blankDrawing(), fills: [{ color: '#123456', polys: [{ ring, holes: [] }] }] });
  it('sees what crosses it, covers it or lies in it', () => {
    expect(meets(d(box(-10, -10, 20)), 200)).toBe(true);
    expect(meets(d(box(-900, -900, 1800)), 200)).toBe(true);
    expect(meets(d([[-500, 10], [500, 10], [500, 20], [-500, 20]]), 200)).toBe(true);
  });
  it('does not claim what stands around it', () => expect(meets(d(box(250, 250, 100)), 200)).toBe(false));
});

describe('one answer for the map and the model', () => {
  const place = (id: string) => ({ frame: { lon0: 2, lat0: 48 }, dossier: { parcel: { id } } }) as unknown as Place;
  const got = (lost?: string): Loaded => ({ drawing: { ...blankDrawing(), lost }, at: new Date() });
  const layer = (load: MapLayer['load'], usesSite = false) => ({ id: 'x', usesSite, load }) as unknown as MapLayer;
  it('asks once for a place, again for another', async () => {
    const load = vi.fn(async () => got());
    const l = layer(load);
    await Promise.all([loadShared(l, place('p1'), square(600)), loadShared(l, place('p1'), square(600))]);
    expect(load).toHaveBeenCalledTimes(1);
    await loadShared(l, place('p2'), square(600));
    expect(load).toHaveBeenCalledTimes(2);
  });
  it('keeps neither a failure nor half an answer', async () => {
    const load = vi.fn<() => Promise<Loaded>>().mockRejectedValueOnce(new Error('non')).mockResolvedValueOnce(got('en partie')).mockResolvedValue(got());
    const l = layer(load);
    await expect(loadShared(l, place('p3'), square(600))).rejects.toThrow();
    await loadShared(l, place('p3'), square(600));
    await loadShared(l, place('p3'), square(600));
    await loadShared(l, place('p3'), square(600));
    expect(load).toHaveBeenCalledTimes(3);
  });
});

describe('a server that does not answer', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('is given up after a while: every request can be dropped', async () => {
    const signals: (AbortSignal | undefined)[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_: string, init?: RequestInit) => { signals.push(init?.signal ?? undefined); throw new DOMException('', 'TimeoutError'); }));
    const f = makeFrame(2.38, 48.86);
    expect(await fetchGround(f, 500, 21)).toBeNull();
    await expect(fetchNeighbours(f, [])).rejects.toThrow();
    expect(signals.length).toBeGreaterThan(1);
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true);
  });
});

describe('texts of the plan on the model', () => {
  const t = (text: string, x: number, rank: number, y = 100) => ({ text, w: 40, h: 16, rank, at: [x, y] as Pt });
  const lay = (all: ReturnType<typeof t>[], taken: { x: number; y: number; w: number; h: number }[] = []) => chosen(all, (x) => x.at, { w: 400, h: 200 }, taken).map((x) => `${x.text} ${x.at[0]}`);
  it('keeps the best of two in one place, and says one zone once', () => {
    expect(lay([t('R+1+C', 100, 2), t('R+3+C', 110, 1)])).toEqual(['R+3+C 110']);
    expect(lay([t('R+1+C', 100, 1), t('R+1+C', 160, 2), t('R+1+C', 300, 3)])).toEqual(['R+1+C 100', 'R+1+C 300']);
  });
  it('leaves the bars, other names and the edge alone', () => {
    expect(lay([t('A', 100, 1), t('B', 395, 2), t('C', 200, 3)], [{ x: 90, y: 90, w: 20, h: 20 }])).toEqual(['C 200']);
  });
});

describe('an exported picture', () => {
  it('has a round scale and a north that points north, lying on the ground', () => {
    expect([roundLength(1, 200), roundLength(0.9, 200), roundLength(0.001, 200)]).toEqual([200, 100, 1]);
    // A view straight from above, turned by a quarter: north to the right.
    const v = { flatAt: (x: number, y: number): Pt => [y - 100, x - 200], project: ([x, y]: Pt): Pt => [y + 200, x + 100], level: () => 0 };
    const g = groundMarks(v, 400, 200)!;
    expect(Math.hypot(g.bar[1][0] - g.bar[0][0], g.bar[1][1] - g.bar[0][1])).toBeCloseTo(g.metres, 5);
    expect(g.north[1][0]).toBeGreaterThan(g.north[0][0]);
    expect(g.north[1][1]).toBeCloseTo(g.north[0][1], 5);
    expect(groundMarks({ ...v, flatAt: () => null }, 400, 200)).toBeNull();
  });
  it('gives the year with the subtitle', () => {
    expect(dated('Niveau moyen.', 'cartes de 2022', new Date())).toBe('Niveau moyen · cartes de 2022');
    expect(dated('Zones', undefined, new Date(2026, 11, 27))).toBe('Zones · données servies en 2026');
  });
});

describe('reading a building', () => {
  it('doubts a height that does not go with the floors', () => {
    expect(describeBuilding({ ...fiche('a', box(0, 0), 20), floors: 1 })).toContain('à vérifier : hauteur et étages ne concordent pas');
    expect(describeBuilding({ ...fiche('a', box(0, 0), 18), floors: 6 })).not.toContain('à vérifier');
  });
});
