/**
 * The hottest summer days of ADEME's and Météo-France's « Données climatiques prospectives, France +2,7 °C », for Paris
 * (Trappes) and Loire-Atlantique (Tours), for « Un jour d'été en 2050 » (src/analysis/summer2050):
 *
 *   node scripts/summer-2050.mjs type  chemin/du/fichier.csv
 *   node scripts/summer-2050.mjs vague chemin/du/fichier-vague-de-chaleur.csv
 *
 * The CSV is fetched BY A PERSON, in a browser, with the « Fichier csv » button of these pages:
 *   type   https://www.data.gouv.fr/datasets/donnees-climatiques-prospectives-france-2-7degc
 *   vague  https://www.data.gouv.fr/datasets/donnees-climatiques-prospectives-france-2-7degc-vague-de-chaleur
 * This script never fetches anything: https://data.ademe.fr/robots.txt answers « Disallow: / » (read on 27 December 2026).
 * Licence Ouverte 2.0. Values are copied as written; a file that is not understood is refused, never repaired.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [kind, path] = process.argv.slice(2);
const stop = (why) => { console.error(`Refusé : ${why}.`); process.exit(1); };
if (!['type', 'vague'].includes(kind) || !path) stop('usage : node scripts/summer-2050.mjs type|vague fichier.csv');

/** Zones and stations: see ZONES in src/analysis/summer2050/data.ts, where the texts are cited. */
const STATIONS = ['TRAPPES', 'TOURS'];
const COLUMNS = ['STATION', 'LATITUDE', 'LONGITUDE', 'ALTITUDE', 'MOIS', 'JOUR', 'HEURE', 'T2m', 'Hur', 'FF', 'Hs', 'Rgh', 'Rdn', 'Rdi'];
/** The file is made of months of several simulated years; 2050 only places the sun and the calendar. */
const YEAR = 2050;
const DAYS_KEPT = 6;

const text = readFileSync(path, 'utf8').replace(/^\uFEFF/, '');
const lines = text.split(/\r?\n/);
const sep = [';', '\t', ','].find((s) => lines[0].includes(s)) ?? ',';
function cells(line) {
  if (!line.includes('"')) return line.split(sep);
  const out = [];
  let [cell, quoted] = ['', false];
  for (const c of line) {
    if (c === '"') quoted = !quoted;
    else if (c === sep && !quoted) { out.push(cell); cell = ''; } else cell += c;
  }
  return [...out, cell];
}
/** Point or comma; an empty cell is missing, not zero. */
const number = (s) => (s?.trim() ? Number(s.trim().replace(',', '.')) : NaN);

const names = cells(lines[0]).map((x) => x.trim());
const col = Object.fromEntries(COLUMNS.map((c) => [c, names.indexOf(c)]));
const lost = COLUMNS.filter((c) => col[c] < 0);
if (lost.length) stop(`colonnes absentes : ${lost.join(', ')}`);

const STARTS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
const slot = (month, day, hour) => (STARTS[month - 1] + day - 1) * 24 + hour;
const years = Object.fromEntries(STATIONS.map((s) => [s, { n: 0, rows: new Array(8760) }]));
const air = { n: 0, sum: 0, max: -Infinity, min: Infinity };
for (const line of lines.slice(1)) {
  if (!line) continue;
  const r = cells(line);
  const v = (c) => number(r[col[c]]);
  const ta = v('T2m');
  if (Number.isFinite(ta)) { air.n++; air.sum += ta; air.max = Math.max(air.max, ta); air.min = Math.min(air.min, ta); }
  const y = years[r[col.STATION]?.trim()];
  if (!y) continue;
  const [month, day, hour] = [v('MOIS'), v('JOUR'), v('HEURE')];
  if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31 && hour >= 0 && hour <= 23)) stop(`date non comprise : ${line.slice(0, 80)}`);
  const i = slot(month, day, hour);
  if (y.rows[i]) stop(`deux lignes pour la même heure : ${line.slice(0, 80)}`);
  y.rows[i] = { at: [month, day, hour], ta, rh: v('Hur'), wind: v('FF'), sun: v('Hs'), ghi: v('Rgh'), dni: v('Rdn'), dhi: v('Rdi') };
  if (!y.n++) Object.assign(y, { lat: v('LATITUDE'), lon: v('LONGITUDE'), alt: v('ALTITUDE') });
}

/** Height of the sun in degrees: same formulas as src/volume/sunpos.ts. */
function sunHeight(t, lon, lat) {
  const D = Math.PI / 180;
  const jd = t / 86_400_000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = 280.46646 + T * (36000.76983 + T * 0.0003032);
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * D;
  const C = Math.sin(M) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M) * (0.019993 - 0.000101 * T) + Math.sin(3 * M) * 0.000289;
  const omega = (125.04 - 1934.136 * T) * D;
  const lambda = (L0 + C - 0.00569 - 0.00478 * Math.sin(omega)) * D;
  const eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(omega)) * D;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const H = (280.46061837 + 360.98564736629 * (jd - 2451545) + lon) * D - ra;
  return Math.asin(Math.sin(lat * D) * Math.sin(dec) + Math.cos(lat * D) * Math.cos(dec) * Math.cos(H)) / D;
}
/** The note does not say which clock the hours follow. The height of the sun written with each hour does: the shift from UTC that fits it is kept. */
function clockOf({ rows, lat, lon }, station) {
  let best = { shift: 0, gap: Infinity };
  for (let shift = -180; shift <= 180; shift += 10) {
    let [sum, n] = [0, 0];
    for (const day of [1, 11, 21, 31]) for (let hour = 0; hour < 24; hour++) {
      const { sun } = rows[slot(7, day, hour)];
      if (!(sun > 5)) continue;
      sum += Math.abs(sunHeight(Date.UTC(YEAR, 6, day, hour, shift), lon, lat) - sun);
      n++;
    }
    if (n >= 40 && sum / n < best.gap) best = { shift, gap: sum / n };
  }
  if (best.gap > 1.2) stop(`l'heure du fichier ne correspond pas à sa hauteur du soleil à ${station} (écart de ${best.gap.toFixed(1)}° au mieux)`);
  return best;
}

const stations = {};
for (const s of STATIONS) {
  const y = years[s];
  if (y.n !== 8760) stop(`${y.n} heures à ${s} au lieu de 8 760`);
  if (!Number.isFinite(y.lat + y.lon + y.alt)) stop(`position de ${s} non comprise`);
  const clock = clockOf(y, s);
  const days = [];
  for (const [month, last] of [[6, 30], [7, 31], [8, 31]]) for (let d = 1; d <= last; d++) {
    // Legal summer time is UTC + 2 h; the nearest row of the file is taken, with its own date and hour.
    const hours = Array.from({ length: 24 }, (_, h) => y.rows[Math.round((Date.UTC(YEAR, month - 1, d, h - 2) - Date.UTC(YEAR, 0, 1)) / 3_600_000 - clock.shift / 60)]);
    if (!hours.every((h) => Number.isFinite(h.ta))) continue;
    const ta = hours.map((h) => h.ta);
    days.push({ day: `${YEAR}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`, max: Math.max(...ta), min: Math.min(...ta), hours });
  }
  days.sort((a, b) => b.max - a.max);
  stations[s] = { lat: y.lat, lon: y.lon, alt: y.alt, shift: clock.shift, days: days.slice(0, DAYS_KEPT) };
  console.log(`${s} : horloge du fichier = UTC ${clock.shift >= 0 ? '+' : '−'} ${Math.abs(clock.shift)} min (écart ${clock.gap.toFixed(2)}°) ; plus chaud : ${stations[s].days.map((x) => `${x.day.slice(5)} ${x.max} °C`).join(', ')}`);
}

/** Air of the eight stations in the +2.7 °C typical year, from the profile data.gouv.fr publishes, read on 27 December 2026: tells the file from its neighbours at +2 and +4 °C. */
const KNOWN = { max: 43.175, min: -9.991, mean: 14.47809 };
const same = kind === 'type' && Math.abs(air.max - KNOWN.max) < 1e-3 && Math.abs(air.min - KNOWN.min) < 1e-3 && Math.abs(air.sum / air.n - KNOWN.mean) < 1e-3;
if (!same) console.warn(kind === 'type'
  ? 'ATTENTION : ces températures ne sont pas celles du fichier « +2,7 °C, année type » connu de ce script. Vérifiez que ce n’est pas +2 °C ou +4 °C.'
  : 'Rien dans ce fichier ne dit son niveau de réchauffement : vérifiez que la page était bien « France +2,7°C - Vague de chaleur ».');

const out = join(fileURLToPath(new URL('../src/analysis/summer2050/data', import.meta.url)));
mkdirSync(out, { recursive: true });
const file = join(out, `ete-2050-${kind}.json`);
writeFileSync(file, JSON.stringify({
  kind, checked: same, file: basename(path), made: new Date().toISOString().slice(0, 10), licence: 'Licence Ouverte 2.0',
  source: 'ADEME et Météo-France, Données climatiques prospectives, France +2,7 °C', stations,
}));
console.log(`Écrit : ${file}`);
