/**
 * Where the hourly weather comes from: Météo-France's open files (measured), or ERA5 through Open-Meteo (a model).
 * Failures are thrown and never kept. Runs in weather.worker.ts: a département's file is long to read.
 */

import { haversineM } from '../data/geometry';
import { depOf, titled } from '../data/climate';
import { eachLine, filesOf, pageOf } from '../data/meteofrance';
import { blank, completeness, KEYS, store, type Series, type Weather } from './weather';

const HOUR = 3_600_000;
/** Farther, a station says little about the site; 100 m of height count as 10 km, as in data/climate.ts. */
const MAX_KM = 60;
const ENOUGH = 0.9;
/** Joules per cm² in an hour → mean W/m². */
const GLO = 10_000 / 3600;
const COLUMNS: Record<Series, string> = { ta: 'T', rh: 'U', wind: 'FF', dir: 'DD', ghi: 'GLO', rain: 'RR1' };

export interface Where { lon: number; lat: number; alt: number | null; codeInsee: string }

interface Row { name: string; km: number; alt: number; cost: number; data: Record<Series, Int16Array> }

/** Reads the hourly lines of every station near enough. */
export function hourlyReader(at: Where, from: number, to: number): { take: (line: string) => void; done: () => Omit<Weather, 'source' | 'url' | 'kind'> } {
  const t0 = Date.UTC(from, 0, 1);
  const n = (Date.UTC(to + 1, 0, 1) - t0) / HOUR + 1;
  let col: Record<string, number> | null = null;
  const seen = new Map<string, Row | null>();
  return {
    take(line) {
      if (!col) {
        col = Object.fromEntries(line.split(';').map((x, i) => [x.trim(), i]));
        for (const c of ['NUM_POSTE', 'AAAAMMJJHH', 'LAT', 'LON', ...Object.values(COLUMNS)]) if (col[c] === undefined) throw new Error(`colonne ${c} absente`);
        return;
      }
      const id = line.slice(0, line.indexOf(';'));
      let s = seen.get(id);
      if (s === null) return;
      const r = line.split(';');
      if (!s) {
        const [lon, lat, alt] = [Number(r[col.LON]), Number(r[col.LAT]), Number(r[col.ALTI])];
        const km = haversineM(at.lon, at.lat, lon, lat) / 1000;
        s = km <= MAX_KM ? { name: titled(r[col.NOM_USUEL].trim()), km, alt, cost: km + (at.alt === null ? 0 : Math.abs(alt - at.alt) / 10), data: blank(n) } : null;
        seen.set(id, s);
        if (!s) return;
      }
      const d = r[col.AAAAMMJJHH];
      const i = (Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10)) - t0) / HOUR;
      if (!(i >= 0 && i < n)) return;
      for (const k of KEYS) {
        const c = col[COLUMNS[k]];
        const v = r[c].trim();
        // The next column is its quality code; 2 = doubtful.
        if (v && r[c + 1]?.trim() !== '2') s.data[k][i] = store(k === 'ghi' ? Number(v) * GLO : Number(v), k);
      }
    },
    done() {
      const all = [...seen.values()].filter((s): s is Row => !!s).sort((a, b) => a.cost - b.cost);
      const has = (s: Row, keys: Series[]) => keys.every((k) => completeness(s.data[k]) >= ENOUGH);
      const main = all.find((s) => has(s, ['ta', 'rh', 'wind', 'ghi'])) ?? all.find((s) => has(s, ['ta', 'rh', 'wind']));
      if (!main) throw new Error('aucune station assez complète à moins de 60 km');
      // The nearest one without radiation is better for the air than a far one with it, unless they are close.
      const nearer = all.find((s) => has(s, ['ta', 'rh', 'wind']))!;
      const pick = main.cost - nearer.cost > 5 ? nearer : main;
      const sun = has(pick, ['ghi']) ? pick : all.find((s) => has(s, ['ghi']));
      const data = { ...pick.data, ...(sun ? { ghi: sun.data.ghi } : {}) };
      return { station: { name: pick.name, km: pick.km, alt: pick.alt }, sunStation: sun && sun !== pick ? { name: sun.name, km: sun.km } : null, from, to, t0, n, data };
    },
  };
}

/** Address and size of the département's file of the last five full years. */
export async function measuredFile(codeInsee: string): Promise<{ url: string; from: number; to: number } | null> {
  const dep = depOf(codeInsee);
  const hit = (await filesOf('HOR', dep)).map((u) => new RegExp(`/H_${dep}_previous-(\\d{4})-(\\d{4})\\.csv\\.gz$`).exec(u)).find(Boolean);
  return hit ? { url: hit.input, from: Number(hit[1]), to: Number(hit[2]) } : null;
}

export async function measured(at: Where, tell: (share: number) => void = () => {}): Promise<Weather> {
  const file = await measuredFile(at.codeInsee);
  if (!file) throw new Error('Météo-France ne publie pas de fichier horaire pour ce département');
  const r = hourlyReader(at, file.from, file.to);
  let lines = 0;
  await eachLine(file.url, (l) => { r.take(l); if (++lines % 50_000 === 0) tell(lines); });
  const w = r.done();
  return { kind: 'mesure', source: 'Météo-France, données horaires (Licence Ouverte 2.0)', url: pageOf('HOR'), ...w };
}

const ERA5 = { ta: 'temperature_2m', rh: 'relative_humidity_2m', wind: 'wind_speed_10m', dir: 'wind_direction_10m', ghi: 'shortwave_radiation', rain: 'precipitation' } satisfies Record<Series, string>;
export async function modelled(at: Where, now = new Date()): Promise<Weather> {
  const to = now.getUTCFullYear() - 1;
  const from = to - 4;
  // Rounded to about 10 km: far finer than the model, and no address is sent.
  const q = new URLSearchParams({
    latitude: at.lat.toFixed(1), longitude: at.lon.toFixed(1), start_date: `${from}-01-01`, end_date: `${to}-12-31`,
    hourly: Object.values(ERA5).join(), wind_speed_unit: 'ms', timezone: 'GMT', models: 'era5',
  });
  const res = await fetch(`https://archive-api.open-meteo.com/v1/archive?${q}`, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`Open-Meteo : réponse HTTP ${res.status}`);
  const { hourly: h } = (await res.json()) as { hourly: Record<string, (number | null)[]> };
  const n = h.time?.length ?? 0;
  if (n < 24 * 365 * 5 || h.time[0] as unknown as string !== `${from}-01-01T00:00`) throw new Error('Open-Meteo : réponse incomplète');
  const data = blank(n);
  for (const k of KEYS) h[ERA5[k]].forEach((v, i) => { data[k][i] = store(v, k); });
  if (KEYS.some((k) => completeness(data[k]) < ENOUGH)) throw new Error('Open-Meteo : réponse incomplète');
  return { kind: 'modele', source: 'ERA5 (Copernicus) via Open-Meteo, CC BY 4.0', url: 'https://open-meteo.com/en/docs/historical-weather-api', station: null, sunStation: null, from, to, t0: Date.UTC(from, 0, 1), n, data };
}
