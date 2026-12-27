import { afterEach, describe, it, expect, vi } from 'vitest';
import { chooseStation, climateAt, costOf, depOf, monthlyReader, parseSheet, perDay, seasonOf, titled, type NoStation, type Station } from './climate';
import { parisOffset, tempReader } from './wind';
import { climateNotes, noStation, seasonSentence, seasonTable } from '../ui/climate';

const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const NOW = new Date('2026-06-15T00:00:00Z');
const COLS = 'NUM_POSTE;NOM_USUEL;LAT;LON;ALTI;AAAAMM;RR;QRR;NBRR;NBJRR1;TX;QTX;NBTX;TXAB;QTXAB;NBJTX30;TN;QTN;NBTN;TNAB;QTNAB;NBJGELEE;NBJTNS20;TM;QTM;NBTM;INST;QINST;NBINST;UMM;QUMM;NBUM'.split(';');
const days = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Ten years of one station; `change` edits single months. */
function lines(change: (y: number, m: number, r: Record<string, string | number>) => void = () => {}, id = '69029001', years = [2015, 2025]): string[] {
  const out = [COLS.join(';')];
  for (let y = years[0]; y <= years[1]; y++) for (let m = 1; m <= 12; m++) {
    const n = days(y, m);
    const r: Record<string, string | number> = {
      NUM_POSTE: id, NOM_USUEL: 'LYON-BRON', LAT: 45.72, LON: 4.95, ALTI: 202, AAAAMM: `${y}${String(m).padStart(2, '0')}`,
      RR: 50, QRR: 1, NBRR: n, NBJRR1: 8, TX: m + 10, QTX: 1, NBTX: n, TXAB: 20 + m, QTXAB: 1, NBJTX30: m === 7 ? 10 : 0,
      TN: m, QTN: 1, NBTN: n, TNAB: -m, QTNAB: 1, NBJGELEE: m === 1 ? 5 : 0, NBJTNS20: 0, TM: m + 5, QTM: 1, NBTM: n, INST: 60 * n * 5, QINST: 9, NBINST: n, UMM: 70, QUMM: 1, NBUM: n,
    };
    change(y, m, r);
    out.push(COLS.map((c) => r[c]).join(';'));
  }
  return out;
}
const read = (ls: string[], now = NOW) => { const r = monthlyReader(now); ls.forEach(r.take); return r.done(); };

describe('monthly station file', () => {
  it('keeps the last ten full years, and never the year under way', () => {
    const d = read(lines((y, _m, r) => { if (y === 2015 || y === 2026) r.RR = 999; }, undefined, [2015, 2026]));
    expect([d.from, d.to]).toEqual([2016, 2025]);
    expect(d.stations[0]).toMatchObject({ name: 'Lyon-Bron', alt: 202, complete: 1 });
    expect(d.stations[0].series.rain).toEqual(new Array(12).fill(50));
  });
  it('early January: last year is not published yet, so the ten years before it', () => {
    const d = read(lines(), new Date('2027-01-05T00:00:00Z'));
    expect([d.from, d.to]).toEqual([2016, 2025]);
  });
  it('a month with days missing leaves the average, it does not lower it', () => {
    const s = read(lines((y, m, r) => { if (y === 2020 && m === 3) { r.RR = 1; r.NBRR = 12; } })).stations[0];
    expect(s.series.rain![2]).toBe(50);
    expect(s.complete).toBeLessThan(1);
  });
  it('a mean stands with nine days in ten, a total needs them all', () => {
    const s = read(lines((_y, m, r) => { if (m === 5) { r.NBTM = 29; r.NBINST = 30; } })).stations[0];
    expect(s.series.tm![4]).toBe(10);
    expect(s.series.sun).toBeUndefined();
  });
  it('under eight good years the series is absent, not low; doubtful values do not count', () => {
    const s = read(lines((y, m, r) => { if (m === 8 && y < 2019) r.RR = ''; if (m === 2 && y < 2019) r.QTM = 2; })).stations[0];
    expect(s.series.rain).toBeUndefined();
    expect(s.series.tm).toBeUndefined();
    expect(s.series.tx).toBeDefined();
  });
  it('refuses a page that is not the file, or a file whose recent years are gone', () => {
    expect(() => read(['<html>closed</html>'])).toThrow();
    expect(() => read([COLS.filter((c) => c !== 'INST').join(';')])).toThrow();
    expect(() => read(lines(undefined, undefined, [2000, 2010]))).toThrow();
  });
});

describe('two départements read weeks apart', () => {
  it('can read the ten years of the older one', () => {
    const r = monthlyReader(new Date('2027-02-05T00:00:00Z'), 2025);
    lines(undefined, undefined, [2015, 2026]).forEach(r.take);
    expect(r.done()).toMatchObject({ from: 2016, to: 2025, stations: [{ name: 'Lyon-Bron', complete: 1 }] });
  });
});

describe('seasons', () => {
  const twelve = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 62];
  it('winter is December, January and February; totals add up, extremes stay', () => {
    expect(seasonOf('rain', twelve, 0)).toBe(121);
    expect(seasonOf('high', twelve, 0)).toBe(62);
    expect(seasonOf('low', twelve, 0)).toBe(28);
    expect(seasonOf('rain', twelve, 0)! + seasonOf('rain', twelve, 1)! + seasonOf('rain', twelve, 2)! + seasonOf('rain', twelve, 3)!).toBe(seasonOf('rain', twelve, null));
  });
  it('a mean season is the mean of its months, as in the official sheets', () => {
    expect(seasonOf('tm', [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 11], 0)).toBe(7);
  });
  it('one missing month empties its season and the year, not the others', () => {
    const x = [...twelve.slice(0, 6), null, ...twelve.slice(7)];
    expect(seasonOf('rain', x, 2)).toBeNull();
    expect(seasonOf('rain', x, null)).toBeNull();
    expect(seasonOf('rain', x, 1)).toBe(92);
    expect(seasonOf('rain', undefined, 1)).toBeNull();
  });
  it('hours a day', () => { expect(perDay(310, [0])).toBe(10); });
});

const row = (v: string) => `            ;${v};`;
const twelveOf = (v: string, year: string) => row([...new Array(12).fill(v), year].join(';'));
const SHEET = `FICHE CLIMATOLOGIQUE;
Statistiques  1991-2020  et  records;
La température la plus élevée (°C);
(Records établis sur la période du 01-06-1872 au 02-12-2026);
${twelveOf('40', '42')}
Température moyenne (Moyenne en °C);
${twelveOf('12', '12')}
Nombre moyen de jours avec;
Tx >=  30°C ;.;.;.;.;0.4;2.5;5.5;5.0;0.6;.;.;.;14.0;
Tx >=  25°C ;.;.;.;.;9;9;9;9;9;.;.;.;99;
Tn <=   0°C ;7;5;1;.;.;.;.;.;.;.;1;5;19;
Durée d'insolation (Moyenne en heures);
Statistiques établies sur la période 2008-2020;
${row('59;-;134;177;201;203;222;215;174;118;69;56;-')}
Précipitations : Hauteur moyenne mensuelle (mm);
Données non disponibles;
Rayonnement global (Moyenne en J/cm²);
${twelveOf('9136', '407975')}
`;

describe('official sheet', () => {
  it('reads each block, its zeros, its holes and its own period', () => {
    const { series } = parseSheet(SHEET);
    expect(series.tm).toEqual({ months: new Array(12).fill(12), year: 12, period: '1991-2020' });
    expect(series.hot!.months).toEqual([0, 0, 0, 0, 0.4, 2.5, 5.5, 5, 0.6, 0, 0, 0]);
    expect(series.frost!.months[0]).toBe(7);
    expect(series.sun!.period).toBe('2008-2020');
    expect(series.sun!.months[1]).toBeNull();
    expect([series.hot!.year, series.sun!.year]).toEqual([14, null]);
    expect(series.rain).toBeUndefined(); // the next block's figures must not slip in
    expect(series.high).toBeUndefined();
  });
  it('refuses anything else', () => { expect(() => parseSheet('<html></html>')).toThrow(); });
});

describe('choice of the station', () => {
  const st = (id: string, lon: number, alt: number, series: Station['series']): Station => ({ id, name: id, lon, lat: 45, alt, series, complete: 1 });
  const v = new Array(12).fill(1);
  const full = { tm: v, tx: v, tn: v, high: v, low: v, frost: v, hot: v, tropical: v, rain: v, rainDays: v };
  const at = { lon: 5, lat: 45, alt: 200 };
  it('100 m of height counts as 10 km', () => {
    const [near, level] = [st('near', 5.05, 900, full), st('level', 5.3, 210, full)];
    const official = new Set(['near', 'level']);
    expect(costOf(near, at, official)).toBeCloseTo(70 + 3.9, 0);
    expect(chooseStation([near, level], at, official)?.id).toBe('level');
    expect(chooseStation([near, level], { ...at, alt: null }, official)?.id).toBe('near');
  });
  it('never one that lacks a needed series, nor one too far', () => {
    expect(chooseStation([st('rain only', 5, 200, { rain: v }), st('far', 6.5, 200, full)], at, new Set())).toBeNull();
  });
  it('names the file of a commune', () => {
    expect(['75111', '2A004', '2B033', '97411', '04019'].map(depOf)).toEqual(['75', '20', '20', '974', '04']);
    expect(titled('ANCY_SAPC')).toBe('Ancy');
    expect(titled("LYON TETE D'OR")).toBe("Lyon Tete D'Or");
  });
});

describe('from the files to the words', () => {
  afterEach(() => vi.unstubAllGlobals());
  const gz = async (text: string) => new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')));
  const serve = (over: (url: string) => Response | undefined = () => undefined) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const o = over(url);
    if (o) return o;
    if (url.endsWith('.geojson')) return Response.json({ features: [{ properties: { num: '69029001' }, geometry: { coordinates: [4.95, 45.72] } }] });
    if (url.includes('/resources/')) return Response.json({ data: ['previous-1950-2024', 'latest-2025-2026'].map((x) => ({ url: `https://x/MENSQ_69_${x}.csv.gz` })) });
    if (url.includes('previous')) return gz(lines(undefined, undefined, [2015, 2024]).join('\n'));
    if (url.includes('latest')) return gz(lines(undefined, undefined, [2025, 2025]).join('\n'));
    return new Response(SHEET);
  }));
  const site = { lon: 4.85, lat: 45.76, alt: 170 };

  it('a failure throws and is not kept; the next try succeeds; then no more download', async () => {
    serve((u) => (u.includes('latest') ? new Response('', { status: 503 }) : undefined));
    await expect(climateAt('69383', site, NOW)).rejects.toThrow();
    serve((u) => (u.endsWith('.data') ? new Response('', { status: 503 }) : undefined));
    const partial = await climateAt('69383', site, NOW);
    if (partial.kind !== 'measured') throw new Error();
    expect(partial.normalsMissing).toContain('tm');
    expect(seasonTable(partial).rows[0].at(-1)).toBe('non récupérée');
    serve();
    const c = await climateAt('69383', site, NOW);
    if (c.kind !== 'measured') throw new Error();
    expect(c.normalsMissing).toEqual([]);
    expect(c.main).toMatchObject({ name: 'Lyon-Bron', dAlt: 32 });
    expect(plain(seasonSentence(c, 2))).toContain('10 jours à 30 °C ou plus');
    expect(plain(seasonSentence(c, 1))).toContain('Ni gel ni journée à 30 °C.');
    expect(plain(seasonSentence(c, 0))).toContain('150 mm de pluie, en 24 jours.');
    expect(plain(seasonSentence(c, null))).toContain('5,0 h de soleil par jour');
    expect(plain(climateNotes(c)[0])).toMatch(/station Lyon-Bron, à \d+,\d km de la parcelle, 202 m d’altitude \(32 m plus haut que la parcelle\).*2016-2025, 100 %/);
    expect(climateNotes(c, 'missing').join()).toContain('heure par heure non récupérée');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await climateAt('69383', site, NOW)).toEqual(c);
  });
  it('looked and found nothing is its own answer', async () => {
    serve();
    expect(await climateAt('69383', { lon: 6.5, lat: 44, alt: null }, NOW)).toEqual({ kind: 'none', deps: ['69'] });
  });
});

describe('a territory without files', () => {
  const at = { lon: 45.2, lat: -12.8, alt: 10 };
  const listing = (ok: boolean) => vi.stubGlobal('fetch', vi.fn(async (url: string) => (ok && url.includes('data.gouv.fr') ? Response.json({ data: [] }) : new Response('', { status: 503 }))));
  afterEach(() => vi.unstubAllGlobals());
  it('says it is not published, never that the server failed', async () => {
    listing(true);
    const c = await climateAt('97608', at);
    expect(c).toMatchObject({ kind: 'none', unpublished: true });
    expect(noStation(c as NoStation)).toContain('ne publie pas');
  });
  it('still reports a failure as a failure', async () => {
    listing(false);
    await expect(climateAt('97608', at)).rejects.toThrow();
  });
});

describe('hours of the day', () => {
  it('legal time changes on the last Sundays of March and October', () => {
    expect(parisOffset(2024, 3, 31, 0)).toBe(1);
    expect(parisOffset(2024, 3, 31, 1)).toBe(2);
    expect(parisOffset(2024, 10, 27, 0)).toBe(2);
    expect(parisOffset(2024, 10, 27, 1)).toBe(1);
    expect([1, 7, 12].map((m) => parisOffset(2024, m, 15, 12))).toEqual([1, 2, 1]);
  });
  it('averages by local hour, and leaves a hole where hours are missing', () => {
    const r = tempReader('75114001');
    r.take('NUM_POSTE;AAAAMMJJHH;T;QT');
    for (let d = 1; d <= 31; d++) {
      r.take(`75114001;202407${String(d).padStart(2, '0')}12;${d % 2 ? 20 : 30};1`);
      r.take(`75107005;202407${String(d).padStart(2, '0')}12;99;1`);
      if (d < 20) r.take(`75114001;202407${String(d).padStart(2, '0')}03;15;1`);
    }
    const mean = r.mean(2024, 2024);
    expect(mean[6][14]).toBeCloseTo(24.8, 5);
    expect(mean[6][5]).toBeNull();
    expect(mean[0][14]).toBeNull();
  });
});
