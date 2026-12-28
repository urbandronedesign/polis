import { change, communeOf, covered, futureLines, INDICATORS, rangeText, readAnswer, type FutureClimate, type Row } from './data';

/** As data.gouv.fr answers for Paris, nights above 20 °C (27/12/2026). */
const line = (year: number, mid: unknown, low: unknown = null, high: unknown = null, more = {}) => ({ geocode_commune: '75056', libelle_commune: 'Paris', date_mesure: `${year}-01-01`, valeur: mid, scenario_bas: low, scenario_haut: high, ...more });
const good = [line(2005, 8), line(2030, 17, 12, 21), line(2050, 26, 20, 31), line(2100, 45, 37, 56)];
const read = (rows: unknown, seasonal = false) => readAnswer({ data: rows }, '75056', { seasonal });

describe('future climate', () => {
  it('reads past, range and middle', () => {
    const a = read(good);
    expect(a.is === 'ready' && a.rows[0]).toMatchObject({ season: null, past: 8, next: { 2050: { low: 20, mid: 26, high: 31 } } });
  });
  it('refuses whole an answer with a hole, bounds in the wrong order, another commune or a double', () => {
    for (const rows of [good.slice(1), good.slice(0, 3), [...good, good[0]], [good[0], good[1], line(2050, 26, 31, 20), good[3]], [good[0], good[1], line(2050, 'beaucoup', 20, 31), good[3]], [good[0], good[1], line(2050, 26, -4, 31), good[3]], [good[0], good[1], line(2050, 26, 20, 4000), good[3]], [good[0], good[1], line(2050, 26, '', 31), good[3]], good.map((r) => ({ ...r, geocode_commune: '44109' })), [null], 'x']) expect(() => read(rows)).toThrow();
    for (const j of [null, 3, {}, { data: null }]) expect(() => readAnswer(j, '75056', { seasonal: false })).toThrow();
    expect(read([])).toEqual({ is: 'uncovered' });
  });
  it('asks for the whole city where arrondissements have their own code', () => {
    expect(['75111', '13208', '69383', '44109'].map(communeOf)).toEqual(['75056', '13055', '69123', '44109']);
    expect(covered('97105')).toBe(false);
  });
  it('compares the past with the whole range', () => {
    const row = (past: number): Row => ({ season: null, past, next: { 2030: { low: 0, mid: 0, high: 0 }, 2050: { low: 5, mid: 7, high: 9 }, 2100: { low: 0, mid: 0, high: 0 } } });
    expect([4, 5, 9, 10].map((p) => change(row(p), 2050))).toEqual(['more', 'unclear', 'unclear', 'less']);
    expect(rangeText({ low: 20, mid: 26, high: 31 }, ['nuit', 'nuits'])).toBe('20 à 31 nuits');
  });
  it('always says range, past and commune, never the middle alone, and nothing of what did not come', () => {
    const a = read(good);
    const all = Object.fromEntries(INDICATORS.map((i, k) => [i.id, k ? { is: 'failed' } : a])) as FutureClimate;
    const lines = futureLines(all);
    expect(lines).toHaveLength(1);
    expect(lines[0].text).toMatch(/20 à 31 .*vers 2050, contre 8 en 1976-2005, pour toute la commune/);
    expect(lines[0].text).not.toMatch(/\b26\b/);
    expect(lines[0].kind).toBe('modele');
  });
});
