import { describe, expect, it } from 'vitest';
import type { ContextData } from '../context/data';
import { CARD, glue, minScaleOf, renderSheet, scalesFor, type MapKind } from '../context/sheet';
import { SCALES } from '../context/geo';
import { GROUPS } from '../context/themes';
import type { ParcelDossier } from '../plu/fetch';
import type { PluRule } from '../plu/rules';
import type { Pt } from '../volume/frame';
import { board, boardsOf, forPaper, rulesText, sheetOf } from './boards';
import { CATALOG } from './catalog';
import { blankDrawing, type Loaded, type MapLayer } from './model';
import { textPicture } from './pictures';
import { heights, TO_CHECK } from './plu';
import { drawContours } from './relief';
import { drawTrees, type TreeItem } from './trees';

const sq = (x: number, y: number, s: number): Pt[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const at = new Date(2026, 11, 27);
const rule = (r: Partial<PluRule>): PluRule => ({ key: 'ces', label: 'CES', tier: 'B', value: null, provenance: 'undetermined', confirmed: false, ...r });
const dossier = {
  parcel: { codeInsee: '75111' }, tierA: { isRnu: false, documentType: 'PLU', zoneCode: 'UG' },
  rules: [
    rule({ label: 'Hauteur maximale', key: 'hauteur_max_m', value: 31, unit: 'm', provenance: 'confirmed', confirmed: true, citation: { quote: 'q', article: 'UG.3.2', page: 73 } as PluRule['citation'] }),
    rule({ label: 'Retrait', key: 'retrait_limites_m', value: 4.7, provenance: 'confirmed' }), rule({ label: 'Pleine terre' }),
  ],
} as unknown as ParcelDossier;
const data: ContextData = { buildings: { ok: true, at, items: [] }, streets: { ok: true, at, items: [] }, water: { ok: true, at, items: [] } };
const parcel = [{ ring: sq(-8, -8, 16), holes: [] }];
const layerOf = (id: string, got: Partial<Loaded>, more: Partial<MapLayer> = {}): MapLayer =>
  ({ id, group: 'Règles (PLU)', title: id, source: 'Producteur, licence.', form: 'ligne', reach: 600, missing: `${id} : non récupéré`, load: async () => ({ drawing: blankDrawing(), at, ...got }), ...more });
const sheet = (map: ReturnType<typeof board>, layers: { layer: MapLayer; got: Loaded | null }[], format: 'A4' | 'A3' = 'A4', scale: 1000 | 2000 = 1000) =>
  renderSheet({ kind: 'theme', theme: { map, data: { parts: layers, houses: [], parcel }, at }, format, scale, data, parcel, label: 'Paris' })!;
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]).join(' ').replace(/&#(\d+);/g, (_, c) => String.fromCharCode(Number(c))).replace(/\u00a0/g, ' ');

describe('rules on a board', () => {
  it('writes the value of a confirmed rule only, with its article and page', () => {
    const all = rulesText(dossier).join('\n');
    expect(all).toMatch(/✓ Hauteur maximale : 31.*art\. UG\.3\.2, p\. 73/);
    expect(all).toMatch(/\? .*Retrait/);
    expect(all).not.toMatch(/4[.,]7/);
    expect(all).toContain('— Non déterminé : Pleine terre');
  });
  it('says so when there is none', () => expect(rulesText({ ...dossier, readerVersion: 9, rules: [rule({})] } as never)[0]).toBe('Aucune règle confirmée par le lecteur.'));
  it('a document that was not read is not one that is silent', () => {
    const all = rulesText({ ...dossier, rules: [rule({}), rule({ label: 'Retrait' })] } as never);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatch(/^Règlement non lu/);
  });
});

describe('PLU boards', () => {
  const { plu, environment } = boardsOf(dossier);
  it('all carry the warning, the source, the date and the scale, on both papers', () => {
    for (const map of plu) for (const format of ['A4', 'A3'] as const) {
      const t = words(sheet(map, [{ layer: layerOf(map.id, {}), got: { drawing: blankDrawing(), at } }], format));
      for (const x of ['pas un avis juridique', 'Producteur, licence.', '27/12/2026', 'Échelle 1:1000']) expect(t, `${map.id} ${format}`).toContain(x);
    }
  });
  it('leave the Paris sheets in Paris', () => {
    const ids = (code: string) => boardsOf({ ...dossier, parcel: { codeInsee: code } } as never).plu.map((m) => m.id);
    expect(ids('75111')).toContain('plu-paris');
    expect(ids('44109')).not.toContain('plu-paris');
  });
  it('write a height of the plan with a question mark', () => {
    const d = { ...blankDrawing(), marks: [{ at: [40, 40] as Pt, svg: textPicture('31 m', { size: 12 }), rank: 0 }], rows: [{ c: { id: 'h', label: '« 31 m »', fill: '#257de0' }, value: '' }] };
    const t = words(sheet(plu.find((m) => m.id === 'plu-hauteurs')!, [{ layer: heights, got: { drawing: d, at } }]));
    expect(t.match(/31 m( »)? \?/g)!.length).toBeGreaterThanOrEqual(2);
    expect(t).not.toMatch(/31 m( »)?(?! [»?])/);
    expect(words(sheet(plu.find((m) => m.id === 'plu-hauteurs')!, [{ layer: heights, got: { drawing: { ...d, total: 'Plafond des hauteurs : 31 m. À vérifier.' }, at } }]))).toContain('31 m. À vérifier.');
  });
  it('number the prescriptions, the one on the parcel first, with its name in full', () => {
    const m = (key: string, rank: number, at: Pt) => ({ at, svg: textPicture(key.slice(0, 5), { size: 11 }), rank, key });
    const d = { ...blankDrawing(), marks: [m('Linéaire commercial souple', 40, [40, 40]), m('Patrimoine bâti protégé', -1e5, [0, 0])], rows: [{ c: { id: 'limite', label: 'Limite, avec son nom', fill: '#a8003c' }, value: '2' }] };
    const t = words(sheet(plu.find((x) => x.id === 'plu-prescriptions')!, [{ layer: layerOf('x', {}), got: { drawing: d, at } }]));
    expect(t).toMatch(/1 Sur la parcelle : Patrimoine bâti protégé.*2 Linéaire commercial souple/);
    expect(t).not.toContain('Limite, avec son nom');
  });
  it('write a height once where the same one comes again close by, and a different one always', () => {
    const m = (text: string, at: Pt) => ({ at, svg: textPicture(text, { size: 12 }), rank: 0, key: 'hauteur' });
    const d = { ...blankDrawing(), marks: [m('R+3+C', [-60, 30]), m('R+3+C', [-60, 40]), m('R+5+C', [-60, 50]), m('R+3+C', [60, 30])] };
    const t = words(sheet(plu[1], [{ layer: heights, got: { drawing: d, at } }]));
    expect(t.match(/R\+3\+C/g)).toHaveLength(4); // two labels, each with its halo
    expect(t.match(/R\+5\+C/g)).toHaveLength(2);
    expect(t).not.toMatch(/sans place/);
  });
  it('write names at 10 points at A3 and 18 at A1', () => {
    const d = { ...blankDrawing(), marks: [{ at: [40, 40] as Pt, svg: textPicture('31 m', { size: 12 }), rank: 0 }] };
    for (const [format, pt] of [['A3', 10], ['A1', 18]] as const) {
      const svg = renderSheet({ kind: 'theme', theme: { map: plu[1], data: { parts: [{ layer: heights, got: { drawing: d, at } }], houses: [], parcel }, at }, format, scale: 1000, data, parcel, label: 'x' })!;
      expect((12 * Number(/scale\(([\d.]+)\)/.exec(svg)![1]) * 72) / 25.4).toBeGreaterThanOrEqual(pt);
    }
  });
  it('keep signs and units with their word', () => expect(glue('Règle : 8 m, « a » ; p. 36 ?')).toBe('Règle\u00a0: 8\u00a0m, «\u00a0a\u00a0»\u00a0; p.\u00a036\u00a0?'));
  it('say which part did not come', () => {
    const t = words(sheet(plu[0], [{ layer: layerOf('a', {}), got: { drawing: blankDrawing(), at } }, { layer: layerOf('filets', {}), got: null }]));
    expect(t).toContain('filets : non récupéré');
  });
  it('have a card for every sheet that says "same"', () => {
    const made = new Set([...[...plu, ...environment].map((m) => m.id), ...GROUPS.flatMap((g) => g.maps.map((m) => m.id)), ...Object.values(CARD)]);
    for (const [id, e] of Object.entries(CATALOG)) if (e.drawn.planche === 'same') expect(made.has(sheetOf(id)), id).toBe(true);
  });
});

describe('words for paper', () => {
  const tree = (i: number): TreeItem => ({ id: `t${i}`, at: [20 * i - 60, 30], name: 'Platane', latin: 'Platanus hispanica', height: null, girth: null, habit: 'caduc', crown: { radius: 4, basis: 'estimated' }, remarkable: false, more: [], source: 'Ville' });
  it('speak of no click, panel or zoom', () => {
    const line = (z: number) => ({ z, closed: false, pts: [[-90, z], [90, z]] as Pt[] });
    const { environment } = boardsOf(dossier);
    const got = [drawTrees([0, 1, 2, 3].map(tree)), drawContours(Array.from({ length: 12 }, (_, i) => line(i * 5 + 10)), 5, { z: Float32Array.from([9, 70]), source: 'LiDAR HD' })];
    got.forEach((drawing, i) => {
      const t = words(sheet(environment[i], [{ layer: layerOf('x', {}), got: { drawing, at } }]));
      expect(t).not.toMatch(/cliquez|panneau|zoom|de près/i);
    });
    expect(forPaper('Très étendu, tracé non affiché (cliquez son nom dans le panneau) : a ; et 2 autres, voir « Source et limites »')).toBe('Très étendu, tracé non affiché : a ; et 2 autres, voir les notes');
  });
  it('explain the tree codes, and draw crowns and codes at 1:1000', () => {
    const svg = sheet(boardsOf(dossier).environment[0], [{ layer: layerOf('x', {}), got: { drawing: drawTrees([0, 1, 2, 3].map(tree)), at } }]);
    expect(words(svg)).toContain('Pla.his Platane (4)');
    expect(svg.match(/>Pla\.his</g)!.length).toBeGreaterThanOrEqual(8); // each with its halo
  });
});

describe('column', () => {
  it('never drops a class nor covers the scale, however long the legend', () => {
    const rows = Array.from({ length: 18 }, (_, i) => ({ c: { id: `r${i}`, label: `Classe numéro ${i} avec un nom assez long pour deux lignes`, fill: '#a8003c' }, value: '3' }));
    const notes = Array.from({ length: 12 }, (_, i) => `Note ${i} : ${'un texte assez long '.repeat(6)}`);
    const d = { ...blankDrawing(), rows, notes: [...notes, TO_CHECK] };
    const svg = sheet(boardsOf(dossier).plu[0], [{ layer: layerOf('x', {}), got: { drawing: d, at } }]);
    const t = words(svg);
    for (let i = 0; i < 18; i++) expect(t).toContain(`numéro ${i} `);
    expect(t).toContain('D’autres notes sont dans Polis.');
    const texts = [...svg.slice(svg.indexOf('<g id="textes">')).matchAll(/<text x="[\d.]+" y="([\d.]+)"[^>]*>([^<]*)</g)];
    const scaleAt = Number(texts.find((m) => m[2].startsWith('Échelle'))![1]);
    const lastNote = Math.max(...texts.slice(0, texts.findIndex((m) => m[2].startsWith('D’autres') || m[2].startsWith('D&#8217;autres')) + 1).map((m) => Number(m[1])));
    expect(lastNote).toBeLessThan(scaleAt - 10);
  });
});

describe('scales', () => {
  it('go no closer than the data bear', () => {
    for (const m of [...(Object.keys(CARD) as MapKind[]), ...GROUPS.flatMap((g) => g.maps)]) for (const s of scalesFor(m)) expect(s >= minScaleOf(m) || minScaleOf(m) > SCALES[SCALES.length - 1]).toBe(true);
    const by = (id: string) => scalesFor(GROUPS.flatMap((g) => g.maps).find((m) => m.id === id)!);
    expect(by('pop-densite')).toEqual([5000, 10000]);
    expect(by('bruit-lden')).toEqual([2000, 5000, 10000]);
    expect(by('sol-argiles')).toEqual([10000]);
  });
  it('are kept by the scale each map asks for first', () => { for (const m of GROUPS.flatMap((g) => g.maps)) if (m.scale && minScaleOf(m) <= 10000) expect(scalesFor(m), m.id).toContain(m.scale); });
});
