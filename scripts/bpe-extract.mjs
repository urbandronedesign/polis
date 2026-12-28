/**
 * Everyday places of Paris and Nantes Métropole, cut out of INSEE's Base permanente des équipements for « Vivre ici à pied »
 * (src/analysis/access). To renew once a year, when INSEE publishes the next edition:
 *
 *   1. By hand, in a browser: BPE25.zip (137 Mo) on https://www.insee.fr/fr/statistiques/8217525
 *      (insee.fr/robots.txt closes its .zip and .csv files to programs: do not script this step)
 *   2. unzip -p BPE25.zip | node scripts/bpe-extract.mjs 2026-12-03 src/analysis/access/data
 *      (the date: "Paru le" on that page)
 *
 * Licence Ouverte 2.0. No name is kept for a health professional or a shop: INSEE removes people who object every month, and a
 * copy would not follow. Names are kept for schools, libraries, theatres and museums only.
 */

import { createInterface } from 'node:readline';
import { writeFileSync } from 'node:fs';

const [published, out] = process.argv.slice(2);
if (!/^\d{4}-\d\d-\d\d$/.test(published ?? '') || !out) throw new Error('usage: unzip -p BPE25.zip | node scripts/bpe-extract.mjs AAAA-MM-JJ dossier');

const TYPES = ('C107 C108 C109 C201 C301 C302 D502 D509 D101 D106 D108 D113 D265 D272 D276 D277 D278 D281 D302 D307 '
  + 'B104 B105 B201 B202 B204 B205 B206 B207 B208 B210 F101 F102 F103 F107 F109 F111 F113 F114 F116 F120 F121 F127 F129 F130 F303 F305 F307 F312 F315').split(' ');
const NAMED = /^(C|F30|F31)/;
const NANTES = new Set('44009 44018 44020 44024 44026 44035 44047 44074 44094 44101 44109 44114 44120 44143 44150 44162 44166 44171 44172 44190 44194 44198 44204 44215'.split(' '));
const cityOf = (c) => (/^75(056|1[012]\d)$/.test(c) ? 'paris' : NANTES.has(c) ? 'nantes' : null);

const cells = (line) => { // quoted, separated by semicolons, quotes doubled
  const all = [];
  for (let i = 0; i <= line.length; i++) {
    let v = '';
    if (line[i] === '"') { for (i++; i < line.length; i++) { if (line[i] !== '"') v += line[i]; else if (line[i + 1] === '"') v += line[i++]; else break; } i++; }
    else while (i < line.length && line[i] !== ';') v += line[i++];
    all.push(v);
  }
  return all;
};

let head = null;
let year = '';
const found = { paris: { rows: [], lost: {} }, nantes: { rows: [], lost: {} } };
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (!head) {
    head = Object.fromEntries(cells(line.replace(/^\uFEFF/, '')).map((h, i) => [h, i]));
    for (const h of ['AN', 'DEPCOM', 'TYPEQU', 'NOMRS', 'LONGITUDE', 'LATITUDE', 'QUALITE_XY', 'QUALITE_GEOLOC']) if (!(h in head)) throw new Error(`colonne absente : ${h}`);
    continue;
  }
  if (!line.includes('"75') && !line.includes('"44')) continue;
  const c = cells(line);
  const at = (h) => c[head[h]];
  const city = cityOf(at('DEPCOM'));
  const type = TYPES.indexOf(at('TYPEQU'));
  if (!city || type < 0) continue;
  year = at('AN');
  const [lon, lat, q] = [Number(at('LONGITUDE')), Number(at('LATITUDE')), at('QUALITE_GEOLOC')];
  // "Position aléatoire dans la commune" is no position at all.
  if (!at('LONGITUDE') || !at('LATITUDE') || !Number.isFinite(lon) || !Number.isFinite(lat) || q === '33') {
    found[city].lost[TYPES[type]] = (found[city].lost[TYPES[type]] ?? 0) + 1;
    continue;
  }
  // 1: placed at random along its street, or said to be badly placed.
  const vague = q === '12' || q === '22' || at('QUALITE_XY') === 'M' ? 1 : 0;
  const name = NAMED.test(TYPES[type]) && at('NOMRS') !== '_Z' ? at('NOMRS').trim() : '';
  found[city].rows.push([type, Math.round(lon * 1e5), Math.round(lat * 1e5), vague, name]);
}

for (const [city, { rows, lost }] of Object.entries(found)) {
  if (rows.length < 1000) throw new Error(`${city} : ${rows.length} lieux seulement, le fichier a changé`);
  // Sorted, each position written as the step from the one before: half the size.
  rows.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0] || (a[4] < b[4] ? -1 : 1));
  let [x, y] = [0, 0];
  const places = rows.map(([t, lon, lat, vague, name]) => {
    const s = `${t},${lon - x},${lat - y}${vague || name ? `,${vague}` : ''}${name ? `,${name.replace(/[\n|]/g, ' ')}` : ''}`;
    [x, y] = [lon, lat];
    return s;
  }).join('\n');
  const json = { source: 'Insee, Base permanente des équipements (BPE)', year, published, licence: 'Licence Ouverte 2.0', page: 'https://www.insee.fr/fr/statistiques/8217525', types: TYPES, lost, count: rows.length, places };
  writeFileSync(`${out}/${city}.json`, JSON.stringify(json));
  console.log(city, rows.length, 'lieux ;', JSON.stringify(json).length, 'octets ; sans position :', JSON.stringify(lost), '; approchés :', rows.filter((r) => r[3]).length);
}
