import { describe, expect, it } from 'vitest';
import { toLambert93 } from '../../dxf/lambert';
import { makeFrame, type Pt } from '../../volume/frame';
import { rowsOf, warnings, type Given } from './facts';
import { groupRings, stands, type Building, type Group, type TopoFields } from './load';
import { existingKey, existingPart, loadExisting, MAX_TEXT, saveAnswers } from './part';
import { pagesOf, scaleFor } from './print';

const topo: TopoFields = {
  cleabs: 'BAT1', nature: null, usage_1: 'Résidentiel', usage_2: null, construction_legere: false, etat_de_l_objet: 'En service', date_d_apparition: '1890-01-01Z',
  nombre_de_logements: 0, nombre_d_etages: 5, materiaux_des_murs: '14', materiaux_de_la_toiture: '0', hauteur: 15, precision_altimetrique: 2.5, methode_d_acquisition_altimetrique: 'Interpolation bâti BDTopo',
};
const ring: Pt[] = [[0, 0], [10, 0], [10, 20], [0, 20]];
const building: Building = { id: 'BAT1', topo, polys: [{ ring, holes: [] }], area: 200, onParcel: 200 };
const given = (more: Partial<Given> = {}): Given => ({ building, group: null, shared: 0, measured: null, ...more });
const texts = (g: Given, label: string) => rowsOf(g).find((r) => r.label === label)!.facts.map((f) => f.text);

describe('garder ou démolir', () => {
  it('gives the published values, and nothing in place of a missing one', () => {
    expect(texts(given(), 'Année de construction')).toEqual(['1890']);
    expect(texts(given(), 'Murs')).toEqual(['pierre et briques']);
    expect(texts(given(), 'Toit')).toEqual([]);
    expect(texts(given(), 'Étiquette énergie')).toEqual([]);
    // A true zero is an answer.
    expect(texts(given(), 'Logements')).toEqual(['0 logement']);
    expect(texts(given({ building: { ...building, topo: { ...topo, nombre_de_logements: null, nombre_d_etages: 0 } } }), 'Niveaux')).toEqual([]);
    expect(rowsOf(given()).find((r) => r.label === 'Hauteur')!.facts[0].kind).toBe('estimé');
  });
  it('tells a base that did not answer from a value not given', () => {
    expect(rowsOf(given({ group: undefined })).find((r) => r.label === 'Toit')!.missing).toMatch(/non récupéré/);
    expect(rowsOf(given()).find((r) => r.label === 'Toit')!.missing).toBeUndefined();
    expect(warnings(given())[0]).toMatch(/pas de fiche/);
  });
  it('works the volume out of the footprint and the height', () => {
    const v = rowsOf(given()).find((r) => r.label === 'Volume approché')!.facts[0];
    expect(v.text.replace(/\s/g, ' ')).toBe('environ 3 000 m³');
    expect(texts(given({ measured: [{ area: 200, gutter: 12, ridge: 15 }] }), 'Volume approché')[0].replace(/\s/g, ' ')).toBe('environ 2 400 m³');
    expect(texts(given({ building: { ...building, topo: { ...topo, hauteur: null } } }), 'Volume approché')).toEqual([]);
  });
  it('lays a Lambert-93 outline back in the metres of the workshop', () => {
    const frame = makeFrame(-1.5561, 47.2219);
    const outline = [...ring, ring[0]].map((p) => toLambert93(frame.toLonLat(p)));
    const back = groupRings({ type: 'Polygon', coordinates: [outline] } as never, frame)[0];
    back.forEach((p, i) => expect(Math.hypot(p[0] - ring[i][0], p[1] - ring[i][1])).toBeLessThan(0.05));
  });
  it('keeps a building half on the parcel, not one that passes the line', () => {
    expect([stands(100, 60, 1000), stands(100, 5, 1000), stands(3000, 150, 160)]).toEqual([true, false, true]);
  });
  it('saves with the project, and never writes over what it cannot read', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
    expect(saveAnswers('P', 'BAT1', { keep: 'x'.repeat(MAX_TEXT + 5), demolish: '', answers: { lumiere: 'nord' } }, store)).toBe(true);
    const data = JSON.parse(m.get(existingKey('P'))!);
    expect(existingPart.read(data, 1)).toEqual(data);
    expect(data.buildings.BAT1.keep).toHaveLength(MAX_TEXT);
    m.set(existingKey('P'), '{"buildi');
    expect(loadExisting('P', store).bad).toBe(true);
    expect(saveAnswers('P', 'BAT1', { keep: 'a', demolish: '', answers: {} }, store)).toBe(false);
  });
  it('prints the footprint true to scale, and lines to write on', () => {
    expect(scaleFor(building.polys)).toBe(500);
    const group = { annee_construction: 1860 } as Group;
    const pages = pagesOf({ name: 'Le bâtiment', place: 'BL 12', building: building.polys, parcel: building.polys, neighbours: [], rows: rowsOf(given({ group, shared: 1 })), warnings: ['a < b'], answers: { keep: '', demolish: '', answers: {} }, date: '27/12/2026' });
    expect(pages.length).toBeGreaterThan(1);
    // 10 m by 20 m at 1:500: 20 mm by 40 mm.
    expect(pages[0]).toContain('M56 99L76 99L76 59L56 59Z');
    expect(pages.join('')).toContain('a &#60; b');
  });
});
