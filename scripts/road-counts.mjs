/**
 * Vehicles counted in the streets of Paris, for the moving points of src/particles/roads.ts. Reads files that a PERSON has
 * downloaded: opendata.paris.fr/robots.txt closes /api/ and the downloads to programs, so this script asks the site nothing.
 *
 *   1. In a browser, open https://opendata.paris.fr/explore/dataset/comptages-routiers-permanents/
 *   2. Filter on one whole month or more (the 13 months together weigh several gigabytes), tab « Export », CSV, « seulement les
 *      enregistrements sélectionnés ». Do not open the file in a spreadsheet: it would cut it.
 *   3. node scripts/road-counts.mjs src/particles/data/routes-paris.json comptages.csv [others.csv…]
 *
 * Source: Ville de Paris, Direction de la Voirie et des Déplacements, « Comptage routier - Données trafic issues des capteurs
 * permanents », ODbL. The extract is a derived database: it stays under ODbL, which its `licence` field says.
 *
 * Kept: for each section and each hour, the mean of the hours really counted, in three kinds of days. A section without a count
 * stays, without numbers: it is said to be « non compté », never filled in.
 */

import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';

const [out, ...files] = process.argv.slice(2);
if (!out?.endsWith('.json') || !files.length) throw new Error('usage: node scripts/road-counts.mjs sortie.json comptages.csv [autres.csv…]');

/** Fewer hours counted than this in a kind of day say nothing of a usual one. */
const FEWEST = 3;
/** Column names, as fields or as labels: the site offers both. */
const COLUMNS = {
  id: /^(iu_ac|identifiant arc)$/, name: /^(libelle|libellé)$/, at: /^(t_1h|date et heure de comptage)$/, q: /^(q|d[ée]bit horaire)$/,
  to: /^(libelle_nd_aval|libell?[eé] n(oe|œ)ud aval)$/, open: /^([eé]tat_barre|[eé]tat arc)$/, shape: /^geo_shape$/,
};

/** One line of CSV: « ; » between, quotes doubled inside quotes. */
function cells(line) {
  const all = [];
  let [cell, quoted] = ['', false];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (line[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ';') { all.push(cell); cell = ''; } else cell += c;
  }
  all.push(cell);
  return all;
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
const times = new Map();
/** The date written is the END of the hour counted: one hour earlier is where it starts, in the time of Paris. */
function moment(text) {
  let m = times.get(text);
  if (!m) {
    // Without its offset the hour could be of London or of Paris: not guessed.
    if (!/T.*(Z|[+-]\d\d:?\d\d)$/.test(text) || Number.isNaN(Date.parse(text))) throw new Error(`date illisible : ${text}`);
    const p = Object.fromEntries(clock.formatToParts(new Date(Date.parse(text) - 3_600_000)).map((x) => [x.type, x.value]));
    m = { kind: p.weekday === 'Sat' ? 1 : p.weekday === 'Sun' ? 2 : 0, hour: Number(p.hour), day: `${p.year}-${p.month}-${p.day}` };
    times.set(text, m);
  }
  return m;
}
const tidy = (s) => s.replaceAll('_', ' ').trim();
/** Corners in 1e-5 degree, each as the step from the last. */
function packed(line) {
  let [x, y] = [0, 0];
  return line.flatMap(([a, b]) => { const [i, j] = [Math.round(a * 1e5), Math.round(b * 1e5)]; const d = [i - x, j - y]; [x, y] = [i, j]; return d; });
}

const arcs = new Map();
const days = new Set();
const seen = new Set();
let rows = 0;
for (const file of files) {
  let at = null;
  for await (const raw of createInterface({ input: createReadStream(file, 'utf8'), crlfDelay: Infinity })) {
    if (!raw) continue;
    const c = cells(raw);
    if (!at) {
      const heads = c.map((h) => h.replace(/^\uFEFF/, '').trim().toLowerCase());
      at = Object.fromEntries(Object.entries(COLUMNS).map(([k, r]) => [k, heads.findIndex((h) => r.test(h))]));
      const lost = Object.keys(at).filter((k) => at[k] < 0);
      if (lost.length) throw new Error(`${file} : colonnes introuvables (${lost.join(', ')}). Colonnes lues : ${heads.join(' | ')}`);
      continue;
    }
    if (++rows % 1_000_000 === 0) console.log(`${rows / 1_000_000} millions de lignes`);
    const id = c[at.id];
    let a = arcs.get(id);
    if (!a) {
      const g = c[at.shape] ? JSON.parse(c[at.shape]) : null;
      const line = (g?.geometry ?? g)?.coordinates;
      if (!Array.isArray(line) || line.length < 2 || typeof line[0][0] !== 'number') continue;
      a = { name: tidy(c[at.name]), to: tidy(c[at.to]), line: packed(line), sum: new Float64Array(72), n: new Uint32Array(72) };
      arcs.set(id, a);
    }
    if (c[at.q] === '' || !/^ouvert$/i.test(c[at.open])) continue;
    const q = Number(c[at.q].replace(',', '.'));
    if (!(q >= 0)) continue;
    // Two files may overlap.
    const once = files.length > 1 ? `${id} ${Date.parse(c[at.at])}` : '';
    if (once) { if (seen.has(once)) continue; seen.add(once); }
    const m = moment(c[at.at]);
    days.add(m.day);
    a.sum[m.kind * 24 + m.hour] += q;
    a.n[m.kind * 24 + m.hour]++;
  }
}
if (!days.size) throw new Error('aucun comptage lu');

const list = [...arcs.values()].map((a) => {
  const mean = [...a.sum].map((s, i) => (a.n[i] >= FEWEST ? Math.round(s / a.n[i]) : null));
  return [a.name, a.to, a.line, mean.some((v) => v !== null) ? mean : null];
});
const sorted = [...days].sort();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({
  source: 'Ville de Paris, « Comptage routier, données trafic issues des capteurs permanents »', licence: 'ODbL', made: new Date().toISOString().slice(0, 10),
  months: [...new Set(sorted.map((d) => d.slice(0, 7)))], from: sorted[0], to: sorted.at(-1), arcs: list,
}));
console.log(`${list.length} tronçons, dont ${list.filter((a) => a[3]).length} comptés, ${days.size} jours, du ${sorted[0]} au ${sorted.at(-1)}`);
