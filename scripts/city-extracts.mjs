/**
 * Three small extracts for Paris and the 24 towns of Nantes Métropole, read by the themes « Prix de vente des appartements »,
 * « Forme urbaine et chaleur » and « Population ». Nothing big is written on the disk: the sources are read as they come.
 *
 *   node scripts/city-extracts.mjs prix        src/context/extracts     (DVF, ten minutes)
 *   node scripts/city-extracts.mjs population  src/context/extracts     (INSEE, one minute)
 *   node scripts/city-extracts.mjs formes      src/context/extracts     (Cerema, five minutes)
 *
 * To renew: DVF twice a year (April, October); INSEE and Cerema when a new edition comes out. Change the addresses below, run,
 * then `npx vitest run src/context/extracts`.
 *
 * - prix: « Demandes de valeurs foncières géolocalisées », data.gouv.fr after DGFiP, Licence Ouverte 2.0. DGFiP's conditions
 *   forbid finding people again: only medians of sections with 11 sales or more leave this script, never a sale nor a count
 *   under 11, which is only said to be one. Sections: Etalab cadastre, Licence Ouverte 2.0.
 * - population: INSEE, Filosofi 2021, « Données au carreau de 200 m (y compris données imputées) », published on 12/02/2026.
 *   Licence Ouverte 2.0 (insee.fr/fr/information/2008466).
 * - formes: Cerema, « Cartographie des LCZ », SPOT 2022, version of 10/12/2024, Licence Ouverte 2.0.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { createGunzip, createInflateRaw, gunzipSync } from 'node:zlib';

const [what, out] = process.argv.slice(2);
if (!['prix', 'population', 'formes'].includes(what) || !out) throw new Error('usage: node scripts/city-extracts.mjs prix|population|formes dossier');

const NANTES = '44009 44018 44020 44024 44026 44035 44047 44074 44094 44101 44109 44114 44120 44143 44150 44162 44166 44171 44172 44190 44194 44198 44204 44215'.split(' ');
const PARIS = Array.from({ length: 20 }, (_, i) => String(75101 + i));
const TOWNS = new Set([...PARIS, ...NANTES]);
const today = new Date().toISOString().slice(0, 10);

const get = async (url, headers = {}) => {
  const res = await fetch(url, { headers });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} ${url}`);
  return res;
};
const save = (name, data) => {
  mkdirSync(out, { recursive: true });
  const text = JSON.stringify(data);
  writeFileSync(`${out}/${name}.json`, text);
  console.log(`${name}.json : ${(text.length / 1e6).toFixed(2)} Mo`);
};
/** Cells of a CSV line, quotes taken off. */
function cut(line, sep) {
  if (!line.includes('"')) return line.split(sep);
  const all = [''];
  let quoted = false;
  for (const ch of line) { if (ch === '"') quoted = !quoted; else if (ch === sep && !quoted) all.push(''); else all[all.length - 1] += ch; }
  return all;
}
const median = (v) => { const s = [...v].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// ---- Shapes kept small: corners in 1e-5 degree (about a metre), each written as the step from the last ----

/** Douglas-Peucker, in metres at this latitude. */
function lighter(ring, tol) {
  const kx = 111_320 * Math.cos((ring[0][1] * Math.PI) / 180);
  const p = ring.map(([x, y]) => [x * kx, y * 110_900]);
  const keep = new Set([0, ring.length - 1]);
  // A closed ring needs a second anchor: its farthest corner.
  let far = 0;
  p.forEach((q, i) => { if (Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > Math.hypot(p[far][0] - p[0][0], p[far][1] - p[0][1])) far = i; });
  keep.add(far);
  const cut = (a, b) => {
    let [most, at] = [tol, -1];
    const [dx, dy] = [p[b][0] - p[a][0], p[b][1] - p[a][1]];
    const l = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - p[a][0]) * dy - (p[i][1] - p[a][1]) * dx) / l; if (d > most) [most, at] = [d, i]; }
    if (at > 0) { keep.add(at); cut(a, at); cut(at, b); }
  };
  cut(0, far); cut(far, ring.length - 1);
  return [...keep].sort((a, b) => a - b).map((i) => ring[i]);
}
const packed = (ring, tol) => {
  let [x0, y0] = [0, 0];
  const list = lighter(ring, tol).map(([x, y]) => [Math.round(x * 1e5), Math.round(y * 1e5)]);
  if (list.length < 4) return null;
  return list.slice(0, -1).flatMap(([x, y]) => { const d = [x - x0, y - y0]; [x0, y0] = [x, y]; return d; });
};

/** Outlines of the two territories, coarse, and written once: beyond them the extracts know nothing, which must be drawn as such. */
const outline = async (codes) => (await Promise.all(codes.map(async (c) => (await (await get(`https://geo.api.gouv.fr/communes/${c}?fields=contour&format=json`)).json()).contour)))
  .flatMap((g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates));
/** To ten metres: enough to choose what is kept, and a hundred times faster than the exact outline. */
const holdsIn = (exact) => {
  const land = exact.map((p) => p.map((r) => lighter(r, 10)));
  return ([x, y]) => land.some((p) => p.reduce((odd, r) => r.reduce((o, a, i) => { const b = r[(i + r.length - 1) % r.length]; return (a[1] > y) !== (b[1] > y) && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) ? !o : o; }, odd), false));
};

// ---- Prices ----

async function prices() {
  const FILES = {
    2023: 'https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-114336/full-2023.csv.gz',
    2024: 'https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-114532/full-2024.csv.gz',
    2025: 'https://static.data.gouv.fr/resources/demandes-de-valeurs-foncieres-geolocalisees/20261020-114721/full-2025.csv.gz',
  };
  const by = new Map();
  let [first, last, sales] = ['9999', '', 0];
  const counted = {};
  for (const [year, url] of Object.entries(FILES)) {
    const lines = createInterface({ input: Readable.fromWeb((await get(url)).body).pipe(createGunzip()), crlfDelay: Infinity });
    let head = null;
    const deals = new Map();
    for await (const l of lines) {
      if (!head) { head = l.split(','); continue; }
      if (!/,(75|44)\d{3},/.test(l)) continue;
      const cells = cut(l, ',');
      if (cells.length !== head.length) throw new Error(`ligne illisible : ${l.slice(0, 120)}`);
      const r = Object.fromEntries(head.map((h, i) => [h, cells[i] ?? '']));
      if (!TOWNS.has(r.code_commune) || r.nature_mutation !== 'Vente') continue;
      deals.set(r.id_mutation, [...(deals.get(r.id_mutation) ?? []), r]);
    }
    for (const rows of deals.values()) {
      // One flat and nothing else that is lived or worked in: otherwise the price cannot be shared between them.
      const homes = new Map(rows.filter((r) => r.type_local === 'Appartement' || r.type_local === 'Maison').map((r) => [`${r.id_parcelle} ${r.lot1_numero} ${r.surface_reelle_bati}`, r]));
      if (homes.size !== 1 || rows.some((r) => r.type_local.startsWith('Local'))) continue;
      const [f] = homes.values();
      const [area, price] = [Number(f.surface_reelle_bati), Number(f.valeur_fonciere)];
      if (f.type_local !== 'Appartement' || !(area >= 9) || !(price > 0)) continue;
      const m2 = price / area;
      // Gifts between relatives, garages counted as flats, typing errors.
      if (m2 < 1000 || m2 > 30_000) continue;
      const id = f.id_parcelle.slice(0, 10);
      by.set(id, [...(by.get(id) ?? []), m2]);
      sales++;
      counted[year] = (counted[year] ?? 0) + 1;
      if (f.date_mutation < first) first = f.date_mutation;
      if (f.date_mutation > last) last = f.date_mutation;
    }
    console.log(year, counted[year]);
  }
  const sections = [];
  for (const c of TOWNS) {
    const url = `https://cadastre.data.gouv.fr/data/etalab-cadastre/2026-09-01/geojson/communes/${c.slice(0, 2)}/${c}/cadastre-${c}-sections.json.gz`;
    const j = JSON.parse(gunzipSync(Buffer.from(await (await get(url)).arrayBuffer())).toString());
    for (const f of j.features) {
      const all = by.get(f.id) ?? [];
      const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => p.map((r) => packed(r, 1.5)).filter(Boolean)).filter((p) => p.length);
      // Under 11 sales neither the price nor the exact number leaves the script. -1: a few sales; 0: none.
      sections.push([f.id, all.length >= 11 ? Math.round(median(all) / 10) * 10 : null, all.length >= 11 ? all.length : all.length ? -1 : 0, polys]);
    }
  }
  const ok = (p) => sections.filter((s) => s[0].startsWith(p) && s[1] !== null).length;
  console.log({ first, last, sales, counted, paris: [ok('75'), sections.filter((s) => s[0].startsWith('75')).length], nantes: [ok('44'), sections.filter((s) => s[0].startsWith('44')).length] });
  save('prix', { source: 'DGFiP, DVF géolocalisées (data.gouv.fr), livraison d’octobre 2026 ; sections : cadastre Etalab, 01/09/2026', licence: 'Licence Ouverte 2.0', made: today, from: first, to: last, sales, sections });
}

// ---- Files inside a big archive, read without downloading the rest ----

/** Streams one member of a zip. `at`: its place, from the central directory at the end of the file. */
async function* member(url, name) {
  const size = Number((await fetch(url, { method: 'HEAD' })).headers.get('content-length'));
  const slice = async (a, b) => Buffer.from(await (await get(url, { Range: `bytes=${a}-${b}` })).arrayBuffer());
  const tail = await slice(size - 66_000, size - 1);
  const end = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const [len, off] = [tail.readUInt32LE(end + 12), tail.readUInt32LE(end + 16)];
  const dir = await slice(off, off + len - 1);
  for (let p = 0; p < dir.length;) {
    const [cs, l, e, k, at] = [dir.readUInt32LE(p + 20), dir.readUInt16LE(p + 28), dir.readUInt16LE(p + 30), dir.readUInt16LE(p + 32), dir.readUInt32LE(p + 42)];
    if (name.test(dir.subarray(p + 46, p + 46 + l).toString())) {
      const h = await slice(at, at + 29);
      const from = at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
      // By pieces: the server closes a connection that is read slowly.
      const pieces = async function* () {
        for (let a = from; a < from + cs; a += 8e6) {
          for (let tries = 1; ; tries++) {
            try { yield await slice(a, Math.min(a + 8e6, from + cs) - 1); break; } catch (e) { if (tries === 3) throw e; await new Promise((ok) => { setTimeout(ok, 2000); }); }
          }
        }
      };
      yield* Readable.from(pieces()).pipe(createInflateRaw());
      return;
    }
    p += 46 + l + e + k;
  }
  throw new Error(`${name} absent de ${url}`);
}

// ---- Population ----

/** European grid (EPSG:3035, equal areas) to longitude and latitude. */
function fromLaea(x, y) {
  const [a, e2, lat0, lon0] = [6378137, 0.00669438002290, (52 * Math.PI) / 180, 10];
  const e = Math.sqrt(e2);
  const q = (s) => (1 - e2) * (s / (1 - e2 * s * s) - Math.log((1 - e * s) / (1 + e * s)) / (2 * e));
  const qp = q(1);
  const rq = a * Math.sqrt(qp / 2);
  const b1 = Math.asin(q(Math.sin(lat0)) / qp);
  const d = (a * Math.cos(lat0)) / Math.sqrt(1 - e2 * Math.sin(lat0) ** 2) / (rq * Math.cos(b1));
  const [u, v] = [(x - 4321000) / d, (y - 3210000) * d];
  const r = Math.hypot(u, v);
  const c = 2 * Math.asin(r / (2 * rq));
  const b = Math.asin(Math.cos(c) * Math.sin(b1) + (v * Math.sin(c) * Math.cos(b1)) / r);
  const lon = lon0 + (Math.atan2(u * Math.sin(c), r * Math.cos(b1) * Math.cos(c) - v * Math.sin(b1) * Math.sin(c)) * 180) / Math.PI;
  const lat = b + (e2 / 3 + (31 * e2 ** 2) / 180 + (517 * e2 ** 3) / 5040) * Math.sin(2 * b) + ((23 * e2 ** 2) / 360 + (251 * e2 ** 3) / 3780) * Math.sin(4 * b) + ((761 * e2 ** 3) / 45360) * Math.sin(6 * b);
  return [lon, (lat * 180) / Math.PI];
}

async function population() {
  const url = 'https://www.insee.fr/fr/statistiques/fichier/8735162/Filosofi2021_carreaux_200m_csv.zip';
  const zip = Buffer.from(await (await get(url)).arrayBuffer()); // kept in memory only: this server gives no part of a file
  const FIELDS = ['ind', 'men', 'ind_0_3', 'ind_4_5', 'ind_6_10', 'ind_11_17', 'ind_65_79', 'ind_80p', 'men_1ind', 'men_5ind', 'men_prop', 'log_av45', 'log_45_70', 'log_70_90', 'log_ap90', 'ind_snv'];
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  let p = zip.readUInt32LE(end + 16);
  let found = null;
  for (let i = zip.readUInt16LE(end + 10); i--;) {
    const l = zip.readUInt16LE(p + 28);
    const name = zip.subarray(p + 46, p + 46 + l).toString('latin1');
    console.log(name, zip.readUInt32LE(p + 24));
    if (/met.*\.csv$/i.test(name)) found = { at: zip.readUInt32LE(p + 42), cs: zip.readUInt32LE(p + 20) };
    p += 46 + l + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
  }
  if (!found) throw new Error('fichier de la métropole absent');
  const from = found.at + 30 + zip.readUInt16LE(found.at + 26) + zip.readUInt16LE(found.at + 28);
  let head = null;
  let sep = ',';
  const squares = [];
  // A kilometre and a half more on each side: a map of a parcel near the limit is whole.
  const MARGIN = 1500;
  const lands = [await outline(['75056']), await outline(NANTES)];
  save('limites', { source: 'geo.api.gouv.fr, contours des communes (IGN, Admin Express)', licence: 'Licence Ouverte 2.0', made: today, margin: MARGIN, paris: lands[0].map((p) => [packed(p[0], 15)]), nantes: lands[1].map((p) => [packed(p[0], 15)]) });
  const near = lands.map((land) => {
    const holds = holdsIn(land);
    const box = land.flatMap((p) => p[0]).reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
    const [dx, dy] = [MARGIN / 73_000, MARGIN / 110_900];
    const round = [[0, 0], ...Array.from({ length: 24 }, (_, i) => [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12)]).flatMap(([a, b]) => [[a, b], [a / 2, b / 2]])];
    return ([x, y]) => x > box[0] - dx && x < box[2] + dx && y > box[1] - dy && y < box[3] + dy && round.some(([a, b]) => holds([x + a * dx, y + b * dy]));
  });
  // Opened last: lines that come while something else is awaited would be lost.
  const lines = createInterface({ input: Readable.from([zip.subarray(from, from + found.cs)]).pipe(createInflateRaw()), crlfDelay: Infinity });
  for await (const l of lines) {
    if (!head) { sep = l.includes(';') ? ';' : ','; head = l.replace(/^\uFEFF|"/g, '').split(sep); for (const f of [...FIELDS, 'idcar_200m', 'i_est_200']) if (!head.includes(f)) throw new Error(`colonne absente : ${f} (${head})`); continue; }
    const place = /N(\d+)E(\d+)/.exec(l);
    if (!place) throw new Error(`carreau illisible : ${l.slice(0, 80)}`);
    const [N, E] = [Number(place[1]), Number(place[2])];
    // Rough boxes around the two cities, before any exact work.
    if (!((N > 2870000 && N < 2910000 && E > 3740000 && E < 3790000) || (N > 2690000 && N < 2770000 && E > 3410000 && E < 3490000))) continue;
    if (!near.some((f) => f(fromLaea(E + 100, N + 100)))) continue;
    // A square on several towns lists their codes between quotes, with the same comma as the columns.
    const c = cut(l, sep);
    if (c.length !== head.length) throw new Error(`ligne illisible : ${l.slice(0, 120)}`);
    const v = (k) => c[head.indexOf(k)];
    const m = /N(\d+)E(\d+)$/.exec(v('idcar_200m'));
    if (!m || !/3035/.test(v('idcar_200m'))) throw new Error(`carreau illisible : ${v('idcar_200m')}`);
    const n = FIELDS.map((f) => { const x = Number(v(f)); if (v(f) === '' || !Number.isFinite(x) || x < 0) throw new Error(`valeur illisible ${f}`); return f === 'ind_snv' ? Math.round(x) : Math.round(x * 10) / 10; });
    squares.push([Number(m[2]) / 200, Number(m[1]) / 200, Number(v('i_est_200')), ...n]);
  }
  console.log(squares.length, 'carrés', squares.filter((s) => s[2]).length, 'estimés', Math.round(squares.reduce((s, q) => s + q[3], 0)), 'habitants');
  save('population-2021', { source: 'INSEE, Filosofi 2021, données au carreau de 200 m, paru le 12/02/2026', licence: 'Licence Ouverte 2.0', made: today, grid: 'EPSG:3035, coin sud-ouest en pas de 200 m : est, nord', fields: ['est', 'nord', 'estimé', ...FIELDS], squares });
}

// ---- Urban form ----

/** Lambert 93 to longitude and latitude (GRS 80). */
function lonLat(x, y) {
  const [n, c, xs, ys, e] = [0.725607765, 11754255.4261, 700000, 12655612.0499, 0.0818191910428];
  const r = Math.hypot(x - xs, y - ys);
  const iso = -Math.log(r / c) / n;
  let phi = 2 * Math.atan(Math.exp(iso)) - Math.PI / 2;
  for (let i = 0; i < 6; i++) phi = 2 * Math.atan(((1 + e * Math.sin(phi)) / (1 - e * Math.sin(phi))) ** (e / 2) * Math.exp(iso)) - Math.PI / 2;
  return [(3 + ((Math.atan((x - xs) / (ys - y)) / n) * 180) / Math.PI), (phi * 180) / Math.PI];
}

/** Signed, in square metres: under zero when it turns clockwise. */
const area = (r) => r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + (x - r[0][0]) * (v - r[0][1]) - (u - r[0][0]) * (y - r[0][1]); }, 0) / 2 * 111_320 * 110_900 * Math.cos((r[0][1] * Math.PI) / 180);
const within = ([x, y], r) => r.reduce((o, a, i) => { const b = r[(i + r.length - 1) % r.length]; return (a[1] > y) !== (b[1] > y) && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) ? !o : o; }, false);

async function forms() {
  const BASE = 'https://static.data.gouv.fr/resources/cartographie-des-zones-climatiques-locales-lcz-de-83-aires-urbaines-de-plus-de-50-000-habitants-2022/20241210-';
  const items = [];
  const stats = {};
  for (const [city, file, codes] of [['paris', '103722/lcz-spot-2022-paris.zip', ['75056']], ['nantes', '104018/lcz-spot-2022-nantes.zip', NANTES]]) {
    const land = await outline(codes);
    const box = land.flatMap((p) => p[0]).reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);
    const holds = holdsIn(land);
    // Attributes first: one line per shape, in the same order.
    const chunks = [];
    for await (const c of member(BASE + file, /\.dbf$/)) chunks.push(c);
    const dbf = Buffer.concat(chunks);
    const [start, wide] = [dbf.readUInt16LE(8), dbf.readUInt16LE(10)];
    const cols = {};
    for (let i = 32, at = 1; dbf[i] !== 13; i += 32) { cols[dbf.subarray(i, i + 11).toString('latin1').split('\0')[0]] = [at, dbf[i + 16]]; at += dbf[i + 16]; }
    const cell = (i, k) => dbf.subarray(start + i * wide + cols[k][0], start + i * wide + cols[k][0] + cols[k][1]).toString('latin1').trim();

    let rest = Buffer.alloc(0);
    // Some shapes weigh megabytes: joined once they are whole, not at each piece.
    let [waiting, held, need] = [[], 0, 0];
    let [i, headed, kept] = [0, false, 0];
    for await (const c of member(BASE + file, /\.shp$/)) {
      waiting.push(c);
      held += c.length;
      if (rest.length + held < need) continue;
      rest = Buffer.concat([rest, ...waiting]);
      [waiting, held] = [[], 0];
      if (!headed) { if (rest.length < 100) continue; rest = rest.subarray(100); headed = true; }
      for (;;) {
        if (rest.length < 8) break;
        const size = 8 + 2 * rest.readInt32BE(4);
        if (rest.length < size) { need = size; break; }
        const b = rest.subarray(8, size);
        rest = rest.subarray(size);
        const row = i++;
        if (b.readInt32LE(0) !== 5) continue;
        const [sw, ne] = [lonLat(b.readDoubleLE(4), b.readDoubleLE(12)), lonLat(b.readDoubleLE(20), b.readDoubleLE(28))];
        if (ne[0] < box[0] || ne[1] < box[1] || sw[0] > box[2] || sw[1] > box[3]) continue;
        const [parts, points] = [b.readInt32LE(36), b.readInt32LE(40)];
        const from = Array.from({ length: parts }, (_, k) => b.readInt32LE(44 + 4 * k)).concat(points);
        const at = 44 + 4 * parts;
        const rings = Array.from({ length: parts }, (_, k) => Array.from({ length: from[k + 1] - from[k] }, (_v, q) => lonLat(b.readDoubleLE(at + 16 * (from[k] + q)), b.readDoubleLE(at + 16 * (from[k] + q) + 8))));
        const n = (k) => Math.round(Number(cell(row, k)));
        // An outer ring turns clockwise in this format. Each one is an item with its own holes; specks under 300 m² are left out.
        const sized = rings.map((r) => ({ r, a: area(r) })).filter(({ a }) => Math.abs(a) > 300);
        const outers = sized.filter(({ a }) => a < 0);
        for (const o of outers) {
          // Forty corners tell whether it stands in one of the towns.
          const step = Math.max(1, Math.floor(o.r.length / 40));
          if (!o.r.some((p, q) => q % step === 0 && holds(p))) continue;
          const holes = sized.filter(({ a, r }) => a > 0 && (outers.length === 1 || (a < -o.a && within(r[0], o.r))));
          // The streets of Nantes are one shape with twelve thousand holes, a third of the file: coarser.
          const net = holes.length > 500;
          const small = [o, ...holes.filter(({ a }) => !net || a > 1000)].map(({ r }) => packed(r, net ? 9 : 6));
          if (!small[0]) continue;
          items.push([cell(row, 'lcz'), n('hre'), n('bur'), n('ror'), n('ver'), n('vhr'), small.filter(Boolean)]);
          kept++;
        }
      }
    }
    stats[city] = [i, kept];
  }
  console.log(stats, Object.entries(items.reduce((s, x) => ({ ...s, [x[0]]: (s[x[0]] ?? 0) + 1 }), {})));
  save('formes', { source: 'Cerema, cartographie des zones climatiques locales, images SPOT de 2022, version du 10/12/2024', licence: 'Licence Ouverte 2.0', made: today, fields: ['classe', 'hauteur moyenne (m)', 'bâti %', 'sol imperméable %', 'végétation %', 'part arborée de la végétation %', 'contours'], items });
}

await { prix: prices, population, formes: forms }[what]();
