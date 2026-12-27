/**
 * The site's climate by month and season, MEASURED at Météo-France stations.
 *
 * - Recent years: the monthly file of the département (about 0.5 to 3 MB), ten full calendar years.
 * - Official 1991-2020 normals: the station's own sheet ("fiche climatologique", 7 KB). Never computed here.
 * - Hour by hour: only at Paris-Montsouris, from the file the wind rose already reads (wind.ts).
 *
 * Missing data: a monthly total counts only when every day was measured, and a calendar month needs
 * MIN_YEARS such years. Otherwise the value is null and says so on screen: never a total that is too low.
 */

import { cached } from './cache';
import { haversineM } from './geometry';
import { eachLine, filesOf, pageOf } from './meteofrance';

export const YEARS = 10;
export const MIN_YEARS = 8;
/** Farther than this, a station says little about the site. */
export const MAX_KM = 60;
/** Months of each season (0 = January), in the order of wind.ts: December opens the winter. */
export const SEASON_MONTHS = [[11, 0, 1], [2, 3, 4], [5, 6, 7], [8, 9, 10]];
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export type Months = (number | null)[];
/** Twelve values each. Totals and day counts are means per year. */
export const SERIES = ['tm', 'tx', 'tn', 'high', 'low', 'frost', 'hot', 'tropical', 'rain', 'rainDays', 'sun', 'humidity'] as const;
export type Key = (typeof SERIES)[number];

interface Column {
  col: string;
  /** Column holding the number of days measured. */
  days: string;
  how: 'mean' | 'sum' | 'max' | 'min';
}
const COLUMNS: Record<Key, Column> = {
  tm: { col: 'TM', days: 'NBTM', how: 'mean' },
  tx: { col: 'TX', days: 'NBTX', how: 'mean' },
  tn: { col: 'TN', days: 'NBTN', how: 'mean' },
  high: { col: 'TXAB', days: 'NBTX', how: 'max' },
  low: { col: 'TNAB', days: 'NBTN', how: 'min' },
  frost: { col: 'NBJGELEE', days: 'NBTN', how: 'sum' },
  hot: { col: 'NBJTX30', days: 'NBTX', how: 'sum' },
  tropical: { col: 'NBJTNS20', days: 'NBTN', how: 'sum' },
  rain: { col: 'RR', days: 'NBRR', how: 'sum' },
  rainDays: { col: 'NBJRR1', days: 'NBRR', how: 'sum' },
  sun: { col: 'INST', days: 'NBINST', how: 'sum' },
  humidity: { col: 'UMM', days: 'NBUM', how: 'mean' },
};
/** What a station must measure to be the main one. */
const CORE: Key[] = ['tm', 'tx', 'tn', 'high', 'low', 'frost', 'hot', 'tropical', 'rain', 'rainDays'];

export interface Station {
  id: string;
  name: string;
  lon: number;
  lat: number;
  alt: number;
  /** Only the series that are complete enough, for all twelve months. */
  series: Partial<Record<Key, number[]>>;
  /** Share of the period's months that could be used for temperature and rain. */
  complete: number;
}
export interface Department { from: number; to: number; stations: Station[] }

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round = (v: number) => Math.round(v * 100) / 100;

/** Reads monthly lines (header first in each file), then gives the last ten full years of each station. */
/** `until`: last year wanted, instead of the newest published. */
export function monthlyReader(now: Date, until?: number): { take: (line: string) => void; done: () => Department } {
  let col: Record<string, number> = {};
  const first = now.getUTCFullYear() - YEARS - 1;
  /** id -> its months of the last eleven years: the newest full year may not be published yet. */
  const seen = new Map<string, { head: string[]; rows: Map<string, string[]> }>();
  return {
    take(line) {
      const r = line.split(';').map((x) => x.trim());
      if (r[0] === 'NUM_POSTE') {
        col = Object.fromEntries(r.map((name, i) => [name, i]));
        for (const { col: c, days } of Object.values(COLUMNS)) if (col[c] === undefined || col[days] === undefined) throw new Error(`colonne ${c} absente`);
        return;
      }
      if (col.AAAAMM === undefined) throw new Error('en-tête absent');
      const ym = r[col.AAAAMM] ?? '';
      const year = Number(ym.slice(0, 4));
      if (!(year >= first) || year >= now.getUTCFullYear()) return;
      const s = seen.get(r[0]) ?? { head: r, rows: new Map() };
      s.head = r;
      s.rows.set(ym, r);
      seen.set(r[0], s);
    },
    done() {
      const last = now.getUTCFullYear() - 1;
      const to = until ?? ([...seen.values()].some((s) => s.rows.has(`${last}12`)) ? last : last - 1);
      const from = to - YEARS + 1;
      if (![...seen.values()].some((s) => s.rows.has(`${to}12`))) throw new Error('dernières années absentes');
      const stations: Station[] = [];
      for (const [id, { head, rows }] of seen) {
        const values = (key: Key, month: number): number[] => {
          const { col: c, days, how } = COLUMNS[key];
          const out: number[] = [];
          for (let y = from; y <= to; y++) {
            const r = rows.get(`${y}${String(month + 1).padStart(2, '0')}`);
            const raw = r?.[col[c]];
            // Quality code 2: doubtful.
            if (!r || !raw || !Number.isFinite(Number(raw)) || r[col[`Q${c}`]] === '2') continue;
            const need = how === 'mean' ? 0.9 * daysIn(y, month) : daysIn(y, month);
            if (Number(r[col[days]]) < need) continue;
            out.push(Number(raw));
          }
          return out;
        };
        const series: Station['series'] = {};
        let used = 0;
        for (const key of SERIES) {
          const months = Array.from({ length: 12 }, (_, m) => values(key, m));
          if (key === 'tm' || key === 'rain') used += months.reduce((a, m) => a + m.length, 0);
          if (months.some((m) => m.length < MIN_YEARS)) continue;
          const { how } = COLUMNS[key];
          series[key] = months.map((m) => round(how === 'max' ? Math.max(...m) : how === 'min' ? Math.min(...m) : key === 'sun' ? mean(m) / 60 : mean(m)));
        }
        if (Object.keys(series).length)
          stations.push({ id, name: titled(head[col.NOM_USUEL]), lon: Number(head[col.LON]), lat: Number(head[col.LAT]), alt: Number(head[col.ALTI]), series, complete: used / (24 * YEARS) });
      }
      return { from, to, stations };
    },
  };
}

/** PARIS-MONTSOURIS -> Paris-Montsouris; network suffixes (_SAPC) dropped. */
export const titled = (s: string) => s.replace(/_\w+$/, '').toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());

// --- Seasons -------------------------------------------------------------------

/** One season, or the year when `season` is null. Null as soon as one month is missing. */
export function seasonOf(key: Key, months: Months | undefined, season: number | null): number | null {
  const pick = season === null ? DAYS.map((_, m) => m) : SEASON_MONTHS[season];
  if (!months) return null;
  const xs = pick.map((m) => months[m]);
  if (xs.some((x) => x === null || x === undefined)) return null;
  const v = xs as number[];
  switch (COLUMNS[key].how) {
    case 'max': return Math.max(...v);
    case 'min': return Math.min(...v);
    case 'sum': return v.reduce((a, b) => a + b, 0);
    default: return mean(v); // months count alike, as in the official sheets
  }
}

/** The same for an official normal; the year is the published figure, not a sum of rounded months. */
export const normalOf = (key: Key, n: Normals['series'][Key], season: number | null) =>
  (season === null ? n?.year ?? null : seasonOf(key, n?.months, season));

/** Hours a day, from a monthly or seasonal total of hours. */
export const perDay = (hours: number, months: number[]) => hours / months.reduce((a, m) => a + DAYS[m], 0);
export const monthsOf = (season: number | null) => (season === null ? DAYS.map((_, m) => m) : SEASON_MONTHS[season]);

// --- Official normals ------------------------------------------------------------

export interface Normals {
  /** The sheet gives 1991-2020, except where a series says otherwise. */
  series: Partial<Record<Key, { months: Months; year: number | null; period: string }>>;
}

const HEADINGS: [RegExp, Key][] = [
  [/^Température maximale \(Moyenne/, 'tx'], [/^Température moyenne \(Moyenne/, 'tm'], [/^Température minimale \(Moyenne/, 'tn'],
  [/^Précipitations : Hauteur moyenne mensuelle/, 'rain'], [/^Durée d'insolation \(Moyenne en heures/, 'sun'],
];
const COUNTS: [RegExp, Key][] = [[/^Tx\s*>=\s*30\s*°C/, 'hot'], [/^Tn\s*<=\s*0\s*°C/, 'frost'], [/^Rr\s*>=\s*1 mm/, 'rainDays']];

/** What the sheets publish, of the series shown here. */
const PUBLISHED = [...HEADINGS, ...COUNTS].map(([, k]) => k);

/** Reads a station sheet (.data). "." = 0 and "-" = missing, as its foot says. */
export function parseSheet(text: string): Normals {
  const general = /Statistiques\s+(\d{4}-\d{4})\s+et\s+records/.exec(text)?.[1];
  if (!general) throw new Error('fiche climatologique illisible');
  const series: Normals['series'] = {};
  let key: Key | null = null;
  let period = general;
  const put = (k: Key, cells: string[]) => {
    const [year, ...back] = cells.slice(1, 14).map((c) => (c === '.' ? 0 : c === '' || c === '-' || !Number.isFinite(Number(c)) ? null : Number(c))).reverse();
    if (back.length === 12) series[k] = { months: back.reverse(), year, period };
  };
  for (const line of text.split(/\r?\n/)) {
    const cells = line.split(';').map((c) => c.trim());
    const own = /^Statistiques établies sur la période (\d{4}-\d{4})/.exec(line)?.[1];
    if (own) period = own;
    else if (cells[0] && cells.length < 14) { // a heading
      key = HEADINGS.find(([re]) => re.test(line))?.[1] ?? null;
      if (!line.startsWith('(')) period = general;
    } else if (cells.length >= 14) {
      const count = COUNTS.find(([re]) => re.test(cells[0]));
      if (count) put(count[1], cells);
      else if (key && !cells[0]) { put(key, cells); key = null; }
    }
  }
  return { series };
}

// --- The station of a site -------------------------------------------------------

export interface Place { lon: number; lat: number; alt: number | null }
export interface StationRef {
  id: string; name: string; km: number; alt: number;
  /** Station minus site, metres; null when the site's altitude is unknown. */
  dAlt: number | null;
  url: string;
}
export interface Climate {
  kind: 'measured';
  from: number;
  to: number;
  main: StationRef;
  complete: number;
  series: Partial<Record<Key, number[]>>;
  /** Series read at another station, because the main one does not measure them. */
  other: Partial<Record<Key, StationRef>>;
  /** Départements whose files were read. */
  deps: string[];
  normals: Normals;
  /** Series whose official sheet exists but did not answer (not the same as "no sheet"). */
  normalsMissing: Key[];
}
/** Looked, and no station is complete enough and near enough. */
export interface NoStation { kind: 'none'; deps: string[]; /** Météo-France publishes no file for this territory. */ unpublished?: true }
/** Mayotte, Saint-Barthélemy, Saint-Martin: looked up on 27 December 2026, no file. Anywhere else an empty list is a failure. */
const UNPUBLISHED = new Set(['976', '977', '978']);

/** `100 m` of height counts as 10 km: temperature changes far faster upwards than sideways.
 *  A station without official normals counts 10 km more. */
export function costOf(s: Pick<Station, 'id' | 'lon' | 'lat' | 'alt'>, at: Place, official: Set<string>): number {
  const km = haversineM(at.lon, at.lat, s.lon, s.lat) / 1000;
  return km + (at.alt === null ? 0 : Math.abs(s.alt - at.alt) / 10) + (official.has(s.id) ? 0 : 10);
}

export function chooseStation(list: Station[], at: Place, official: Set<string>, keys: Key[] = CORE): Station | null {
  const ok = list.filter((s) => keys.every((k) => s.series[k]) && haversineM(at.lon, at.lat, s.lon, s.lat) <= MAX_KM * 1000);
  return ok.sort((a, b) => costOf(a, at, official) - costOf(b, at, official))[0] ?? null;
}

const SHEETS = 'https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/REF_STATION';
const MONTH = 30 * 24 * 60 * 60 * 1000;
export const MONTSOURIS = '75114001';
export const MONTHLY_PAGE = pageOf('MENS');

/** Département of a commune or a station, as Météo-France names its files (Corsica is one: 20). */
export function depOf(code: string): string {
  if (/^2[AB]/i.test(code)) return '20';
  return code.slice(0, /^9[78]/.test(code) ? 3 : 2);
}

const department = (dep: string, now: Date, until?: number) => cached(`climat-dep2:${dep}${until ? `:${until}` : ''}`, MONTH, async (): Promise<Department> => {
  const urls = await filesOf('MENS', dep);
  const need = ['previous', 'latest'].map((x) => urls.find((u) => new RegExp(`/MENSQ_${dep}_${x}-\\d{4}-\\d{4}\\.csv\\.gz$`).test(u)));
  if (need.some((u) => !u)) throw new Error('fichiers mensuels introuvables');
  const reader = monthlyReader(now, until);
  for (const u of need) await eachLine(u!, reader.take);
  return reader.done();
});

/** Every station that has an official sheet, over the whole country: [id, lon, lat]. */
const sheets = () => cached('climat-fiches', MONTH, async (): Promise<[string, number, number][]> => {
  const res = await fetch(`${SHEETS}/liste_fiches_clim.geojson`);
  if (!res.ok) throw new Error(`Météo-France HTTP ${res.status}`);
  const { features } = (await res.json()) as { features: { properties: { num: string }; geometry: { coordinates: [number, number] } }[] };
  if (!features?.length) throw new Error('liste des stations vide');
  return features.map((f) => [f.properties.num, ...f.geometry.coordinates]);
});

const sheet = (id: string) => cached(`climat-fiche2:${id}`, MONTH, async () => {
  const res = await fetch(`${SHEETS}/FICHECLIM_${id}.data`);
  if (!res.ok) throw new Error(`Météo-France HTTP ${res.status}`);
  return parseSheet(await res.text());
});

/** Throws when a file did not answer: nothing is then kept, and the next visit tries again. */
export async function climateAt(codeInsee: string, at: Place, now = new Date()): Promise<Climate | NoStation> {
  const own = depOf(codeInsee);
  const paris = own === '75';
  if (UNPUBLISHED.has(own) && !(await filesOf('MENS', own)).length) return { kind: 'none', deps: [own], unpublished: true };
  const official = await sheets();
  const near = official.map(([id, lon, lat]) => ({ id, km: haversineM(at.lon, at.lat, lon, lat) / 1000 })).sort((a, b) => a.km - b.km);
  // Near a border the closest station is often next door: read that département too.
  const around = [...new Set(near.filter((x) => x.km <= MAX_KM).map((x) => depOf(x.id)))];
  const deps = paris ? [own] : [...new Set([own, ...around.slice(0, 1)])];
  const read = await Promise.all(deps.map((d) => department(d, now)));
  // Few stations measure sunshine: when none was found, one more département, the next nearest. Three at most.
  const more = around.find((d) => !deps.includes(d));
  if (more && !chooseStation(read.flatMap((d) => d.stations), at, new Set(), ['sun'])) {
    deps.push(more);
    read.push(await department(more, now));
  }
  const to = Math.min(...read.map((d) => d.to));
  // In January one file may be a year ahead of another kept from December: the same ten years are then read in both.
  const all = (await Promise.all(read.map((d, i) => (d.to === to ? d : department(deps[i], now, to))))).flatMap((d) => d.stations);
  const ids = new Set(official.map(([id]) => id));

  const main = (paris && all.find((s) => s.id === MONTSOURIS && CORE.every((k) => s.series[k]))) || chooseStation(all, at, ids);
  if (!main) return { kind: 'none', deps };
  const ref = (s: Station): StationRef => ({
    id: s.id, name: s.name, km: haversineM(at.lon, at.lat, s.lon, s.lat) / 1000, alt: s.alt, dAlt: at.alt === null ? null : Math.round(s.alt - at.alt),
    url: ids.has(s.id) ? `${SHEETS}/FICHECLIM_${s.id}.pdf` : MONTHLY_PAGE,
  });

  const series = { ...main.series };
  const other: Climate['other'] = {};
  const normals: Normals = { series: {} };
  let normalsMissing: Key[] = [];
  const sheetOf = async (id: string, keys: Key[]): Promise<Normals> => {
    if (!ids.has(id)) return { series: {} };
    try { return await sheet(id); } catch { normalsMissing.push(...keys); return { series: {} }; }
  };
  Object.assign(normals.series, (await sheetOf(main.id, PUBLISHED)).series);
  for (const key of ['sun', 'humidity'] as const) {
    if (series[key]) continue;
    delete normals.series[key]; // never compare two different stations
    normalsMissing = normalsMissing.filter((k) => k !== key);
    const s = chooseStation(all, at, ids, [key]);
    if (!s) continue;
    series[key] = s.series[key];
    other[key] = ref(s);
    const n = (await sheetOf(s.id, PUBLISHED.filter((k) => k === key))).series[key];
    if (n) normals.series[key] = n;
  }
  return { kind: 'measured', from: to - YEARS + 1, to, main: ref(main), complete: main.complete, series, other, deps, normals, normalsMissing };
}
