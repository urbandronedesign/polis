import { describe, it, expect } from 'vitest';
import { addHour, emptySeasons, mainSectors, roseOf, stationReader, type WindData } from './wind';

const data = (seasons: WindData['seasons']): WindData => ({ measured: true, source: '', url: '', period: '', complete: 1, seasons });

describe('wind rose', () => {
  it('puts each hour in its season, sector and speed class', () => {
    const s = emptySeasons();
    addHour(s, 12, 4, 225); // winter, SO, 3-5 m/s
    addHour(s, 2, 9, 350); // winter, N (wraps round), 8+ m/s
    addHour(s, 7, 0.4, 90); // summer, calm
    addHour(s, 7, 2, 990); // summer, variable direction
    const winter = roseOf(data(s), 0);
    expect(winter.sectors[10]).toMatchObject({ name: 'SO', share: 50, classes: [0, 50, 0, 0], meanMs: 4 });
    expect(winter.sectors[0]).toMatchObject({ name: 'N', share: 50, classes: [0, 0, 0, 50] });
    expect(roseOf(data(s), 2).calm).toBe(100);
    expect(roseOf(data(s), 1).hours).toBe(0);
  });
  it('sectors and calm add up to 100 %', () => {
    const s = emptySeasons();
    for (let i = 0; i < 500; i++) addHour(s, (i % 12) + 1, (i * 7) % 11, (i * 37) % 361);
    const r = roseOf(data(s), null);
    expect(r.sectors.reduce((a, x) => a + x.share, r.calm)).toBeCloseTo(100, 9);
    expect(mainSectors(r)[0].share).toBeGreaterThanOrEqual(mainSectors(r)[1].share);
  });
  it('reads one station, skipping doubtful and incomplete hours', () => {
    const s = emptySeasons();
    const take = stationReader('75114001', s);
    for (const l of [
      'NUM_POSTE;NOM_USUEL;AAAAMMJJHH;FF;QFF;DD;QDD',
      '75114001;PARIS-MONTSOURIS;2024010100; 4.2;1;200;1',
      '75107005;TOUR EIFFEL;2024010100;12.0;1;200;1',
      '75114001;PARIS-MONTSOURIS;2024010101;4.0;2;200;1',
      '75114001;PARIS-MONTSOURIS;2024010102;;;;',
      '75114001;PARIS-MONTSOURIS;2024010103;4.0;1;;',
      '75114001;PARIS-MONTSOURIS;2024010104;0.0;1;0;1',
    ]) take(l);
    const r = roseOf(data(s), null);
    expect(r.hours).toBe(2);
    expect(r.calm).toBe(50);
    expect(mainSectors(r)[0].name).toBe('SSO');
  });
  it('refuses a file without wind columns', () => {
    expect(() => stationReader('75114001', emptySeasons())('NUM_POSTE;AAAAMMJJHH;T')).toThrow();
  });
});
