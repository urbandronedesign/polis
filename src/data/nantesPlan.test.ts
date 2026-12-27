import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParcelFeature } from './apicarto';
import { cityOf } from './cities';
import { lengthBeside } from './geometry';
import real from './nantesHeights.fixture.json';
import { LINE_REACH_M, nantesPlan, plumFacts } from './nantesPlan';

/** Rows of data.nantesmetropole.fr read on 27 Dec 2026 (parcels 44109 MP 0445 and WW 0043). */
const surf = (lib_val9: string, libelle: string, more: object = {}) => ({ libelle, lib_val9, ...more });
const SHEETS = [{
  url_f422: 'https://metropole.nantes.fr/static/plum_appro/Plan_zonage_(ech_1-2000)_J19.pdf',
  url_f423: 'https://metropole.nantes.fr/static/plans_plum/Plan_Hauteur_(ech_1-4000)_J19-n.pdf',
  url_f426: 'https://metropole.nantes.fr/static/plans_plum/Plan_Cycle_Eau_(ech_1-4000)_J19-n.pdf',
}];
const at = (facts: { label: string; value: string }[], label: string) => facts.filter((f) => f.label.startsWith(label)).map((f) => f.value);

describe('Nantes Métropole, graphic documents as published', () => {
  it('keeps the height of the block apart from the height along the street', () => {
    const f = plumFacts([surf('39-02', 'hauteur par niveaux, hors tout', { txt: 'R+1+C', share: 1 })], [surf('39-02', 'hauteur par niveaux, hors tout', { txt: 'R+5+C' })], SHEETS, '2026-07-20T10:00:00+00:00');
    expect(at(f, 'Hauteur au plan, reste de l’îlot')).toEqual(['R+1+C (toute la parcelle)']);
    expect(at(f, 'Hauteur au plan, construction sur rue')).toEqual(['R+5+C, ligne du plan (épannelage)']);
    expect(f[0].url).toContain('_J19-n.pdf');
    expect(f[0].source).toContain('20/07/2026');
  });
  it('quotes the parking norm, with every value where two areas meet', () => {
    const f = plumFacts([surf('44-01', 'norme plancher', { lib_val10: '0,6' }), surf('44-01', 'norme plancher', { lib_val10: '1,5 + 1 pl.visiteur pour 4 logements' })], [], []);
    expect(at(f, 'Stationnement au plan, logement')).toEqual(['« 0,6 » / « 1,5 + 1 pl.visiteur pour 4 logements »']);
  });
  it('lists the worst flood hazard first, however small its share, and says when none is published', () => {
    const f = plumFacts([
      surf('02-02', 'risque', { lib_val10: 'Aléa faible', lib_val11: 'écoulement faible', share: 0.03 }),
      surf('02-02', 'risque', { lib_val10: 'Aléa très fort', lib_val11: 'écoulement fort', share: 0.002 }),
    ], [], []);
    expect(at(f, 'Inondation')).toEqual(['Aléa très fort (écoulement fort), moins de 1 % de la parcelle / Aléa faible (écoulement faible), 3 % de la parcelle']);
    expect(at(plumFacts([], [], []), 'Inondation')).toEqual(['aucun aléa publié sur la parcelle']);
  });
  it('names the sheets of the plans, and only links to https', () => {
    expect(at(plumFacts([], [], SHEETS), 'Plan des hauteurs')).toEqual(['feuille J19-n']);
    expect(at(plumFacts([], [], [{ url_f423: 'javascript:alert(1)' }]), 'Plan des hauteurs')).toEqual([]);
  });
});

describe('a line drawn along the street', () => {
  const plot = { type: 'Polygon' as const, coordinates: [[[-1.565, 47.223], [-1.564, 47.223], [-1.564, 47.224], [-1.565, 47.224], [-1.565, 47.223]]] };
  const south = (metres: number) => ({ type: 'LineString', coordinates: [[-1.57, 47.223 - metres / 111_320], [-1.56, 47.223 - metres / 111_320]] });
  const beside = (line: { type: string; coordinates: unknown }) => lengthBeside(plot, line, LINE_REACH_M);
  it('counts a little off the cadastre (44109 MP 0108), not across the street', () => {
    expect(beside(south(0.4))).toBeGreaterThan(70);
    expect(beside(south(3))).toBe(0);
    expect(beside({ type: 'MultiLineString', coordinates: [south(30).coordinates, south(-20).coordinates] })).toBeGreaterThan(70);
  });
});

/** Shapes read on 27 Dec 2026. The GPU's exact outline gives no line at all on MR 0019 and HS 0299. */
describe('heights of real parcels of Nantes', () => {
  const facts = (id: keyof typeof real) => {
    const { geometry, lin, surf: areas } = real[id];
    const lines = lin.map(({ line, ...r }) => ({ ...r, alongM: lengthBeside(geometry as never, line, LINE_REACH_M) })).filter((r) => r.alongM);
    return plumFacts(areas.map((r) => ({ ...r, share: 1 })), lines, []);
  };
  it.each([['MR0446', 'R+3+C'], ['MR0019', 'R+3+C'], ['HS0299', 'R+2+C'], ['HS0019', 'R+5+C']] as const)('%s: %s on the street, R+1+C behind', (id, street) => {
    const f = facts(id);
    expect(at(f, 'Hauteur au plan, construction sur rue')).toHaveLength(1);
    expect(at(f, 'Hauteur au plan, construction sur rue')[0]).toMatch(new RegExp(`^${street.replace(/\+/g, '\\+')}, ligne du plan \\(épannelage\\) sur \\d+ m$`));
    expect(at(f, 'Hauteur au plan, reste de l’îlot')).toEqual(['R+1+C (toute la parcelle)']);
    for (const x of f.filter((y) => /^(Hauteur|Lire la hauteur)/.test(y.label))) expect(x.beside).toEqual(['hauteur_max_m', 'niveaux_max']);
    // What the text says, with its pages, and what it does not.
    expect(at(f, 'Lire la hauteur sur rue')[0]).toMatch(/80 %.*8 m.*p\. 18 et 21.*se cumuler.*patrimonial \(p\. 36\).*profondeur : ces pages ne le disent pas/);
  });
  it('HS 0019: the line of the neighbour at the corner is not its street height', () => {
    expect(at(facts('HS0019'), 'Hauteur au plan, ligne au coin')[0]).toMatch(/^R\+3\+C, sur [1-4] m seulement/);
    expect(at(facts('MR0446'), 'Hauteur au plan, ligne au coin')).toEqual([]);
  });
});

describe('asking the portal', () => {
  afterEach(() => vi.unstubAllGlobals());
  const parcel = (idu: string): ParcelFeature => ({ id: idu, idu, section: 'MP', numero: '0445', codeInsee: '44109', contenanceM2: 1535, geometry: { type: 'Polygon', coordinates: [[[-1.565, 47.223], [-1.564, 47.223], [-1.564, 47.224], [-1.565, 47.224], [-1.565, 47.223]]] } });

  it('a failure throws and is not kept: the next try asks again', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));
    await expect(nantesPlan(parcel('44109000MP0445'))).rejects.toThrow('503');
    vi.stubGlobal('fetch', async (url: string) => Response.json(url.includes('/records') ? { total_count: 0, results: [] } : {}));
    expect(at(await nantesPlan(parcel('44109000MP0445')), 'Inondation')).toEqual(['aucun aléa publié sur la parcelle']);
  });
  it('a cut answer is a failure, never "nothing more"', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ total_count: 140, results: [] }));
    await expect(nantesPlan(parcel('44109000MP0446'))).rejects.toThrow('incomplète');
  });
  it('knows its communes', () => {
    expect(cityOf('44109')?.name).toBe('Nantes Métropole');
    expect(cityOf('44143')?.partition).toBe('DU_244400404');
    expect(cityOf('44184')).toBeUndefined(); // Saint-Nazaire
  });
});
