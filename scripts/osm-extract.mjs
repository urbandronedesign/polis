/**
 * Parks, stops and, to compare with INSEE, everyday places of Paris and Nantes Métropole, from OpenStreetMap, for
 * « Vivre ici à pied » (src/analysis/access). One request for each city; to renew two or three times a year:
 *
 *   node scripts/osm-extract.mjs src/analysis/access/data [answers]
 *
 * `answers`: folder where the raw answers are kept, and read again when they are there.
 * Licence ODbL, © contributeurs OpenStreetMap: the extract is a derived database, shared under the same licence.
 * Overpass is made for programs. The portals of Paris, Nantes and Île-de-France Mobilités close /api/ to them (robots.txt),
 * and Geofabrik its .osm.pbf files: not used. Names are kept for parks and stops only.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [out, keep = '.'] = process.argv.slice(2);
if (!out) throw new Error('usage: node scripts/osm-extract.mjs dossier [réponses]');
mkdirSync(keep, { recursive: true });

/** The city and a kilometre around: south, west, north, east. */
const CITIES = { paris: [48.805, 2.21, 48.912, 2.485], nantes: [47.05, -1.83, 47.36, -1.33] };
const HOSTS = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter'];
const query = (b) => `[out:json][timeout:180][bbox:${b.join(',')}];
wr[leisure~"^(park|garden)$"];out geom;
(node[highway=bus_stop];node[railway~"^(tram_stop|station|halt|subway_entrance)$"];
nwr[amenity~"^(school|kindergarten|childcare|doctors|dentist|pharmacy|clinic|hospital|library|theatre|cinema|arts_centre)$"];
nwr[shop~"^(supermarket|convenience|bakery|pastry|butcher|greengrocer|seafood|deli|cheese|frozen_food|confectionery|chocolate|farm)$"];
nwr[leisure~"^(sports_centre|fitness_centre|pitch|track|swimming_pool)$"];nwr[tourism~"^(museum|gallery)$"];);out center tags;`;

async function ask(city) {
  const file = `${keep}/osm-${city}.json`;
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (const h of HOSTS) {
    try {
      const r = await fetch(h, { method: 'POST', body: new URLSearchParams({ data: query(CITIES[city]) }), headers: { 'User-Agent': 'extract-script' }, signal: AbortSignal.timeout(200_000) });
      const j = r.ok ? await r.json() : null;
      // 200 is said even when the server gave up half-way.
      if (j?.elements?.length && !j.remark) { writeFileSync(file, JSON.stringify(j)); return j; }
      console.error(h, r.status, j?.remark ?? '');
    } catch (e) { console.error(h, e.message); }
  }
  throw new Error(`${city} : aucune réponse complète`);
}

// --- parks -------------------------------------------------------------------------
const M = 111_320;
let kx = 1;
const xy = (p) => [p.lon * M * kx, p.lat * M];
const area = (r) => Math.abs(r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
/** Ends that meet, joined. */
function rings(lines) {
  const left = lines.filter((l) => l?.length > 1 && l.every(Boolean)).map((l) => l.map(xy));
  const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.2;
  const done = [];
  while (left.length) {
    let l = left.pop();
    for (let i = 0; !near(l[0], l.at(-1)) && i < left.length; i++) {
      const m = left[i];
      const n = near(l.at(-1), m[0]) ? m : near(l.at(-1), m.at(-1)) ? [...m].reverse() : null;
      if (n) { l = [...l, ...n.slice(1)]; left.splice(i, 1); i = -1; }
    }
    if (l.length > 3 && near(l[0], l.at(-1))) done.push(l.slice(0, -1));
  }
  return done;
}
/** Points that move the outline by less than `most` metres, taken away. */
function thin(r, most = 1.5) {
  const keepOn = (a, b) => {
    let [far, at] = [0, -1];
    const [p, q] = [r[a], r[b % r.length]];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    for (let i = a + 1; i < b; i++) {
      const d = l < 0.01 ? Math.hypot(r[i][0] - p[0], r[i][1] - p[1]) : Math.abs((q[0] - p[0]) * (p[1] - r[i][1]) - (p[0] - r[i][0]) * (q[1] - p[1])) / l;
      if (d > far) [far, at] = [d, i];
    }
    return far > most ? [...keepOn(a, at), ...keepOn(at, b)] : [r[a]];
  };
  const half = r.reduce((b, p, i) => (Math.hypot(p[0] - r[0][0], p[1] - r[0][1]) > Math.hypot(r[b][0] - r[0][0], r[b][1] - r[0][1]) ? i : b), 0);
  return [...keepOn(0, half), ...keepOn(half, r.length)];
}
/** Same reading as the map « Espaces verts »: a park is open unless told otherwise, a garden is not. */
const open = (t) => (t.leisure === 'park' ? !/^(private|no|customers|residents|permit)$/.test(t.access ?? '') : /^(yes|public|permissive)$/.test(t.access ?? '') && t['garden:type'] !== 'residential' && t['garden:type'] !== 'community');

// --- stops -------------------------------------------------------------------------
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bst\b/g, 'saint').replace(/\bste\b/g, 'sainte').replace(/[^a-z0-9]+/g, ' ').trim();
const kindOf = (t) => (t.highway === 'bus_stop' ? 'B' : t.railway === 'tram_stop' ? 'T' : t.station === 'subway' || t.subway === 'yes' ? 'M' : 'G');
/** Platforms and lines of one name less than 300 m apart are one stop. An entrance only tells where a station is entered. */
function stopsOf(elements) {
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const all = elements.filter((e) => e.type === 'node' && (e.tags?.highway === 'bus_stop' || /^(tram_stop|station|halt)$/.test(e.tags?.railway ?? '')) && !/^(yes|abandoned|disused)$/.test(e.tags.disused ?? ''));
  const named = new Map();
  const bare = [];
  for (const e of all) {
    const s = { name: e.tags.name, kinds: new Set([kindOf(e.tags)]), at: [xy(e)], ways: [] };
    if (!e.tags.name) { bare.push(s); continue; }
    const key = plain(e.tags.name);
    const same = named.get(key) ?? [];
    const near = same.filter((o) => o.at.some((p) => far(p, s.at[0]) < 300));
    for (const o of near) { o.kinds.forEach((k) => s.kinds.add(k)); s.at.push(...o.at); s.name = o.name; }
    named.set(key, [...same.filter((o) => !near.includes(o)), s]);
  }
  const stops = [...named.values()].flat();
  let [joined, alone] = [0, 0];
  for (const s of bare) {
    // Without a name: the platform of a stop of the same kind close by, or a stop of its own.
    const k = [...s.kinds][0];
    const o = stops.find((x) => x.kinds.has(k) && x.at.some((p) => far(p, s.at[0]) < 60));
    if (o) { o.at.push(...s.at); joined++; } else { stops.push(s); alone++; }
  }
  const gates = elements.filter((e) => e.type === 'node' && e.tags?.railway === 'subway_entrance' && !/^(no|private)$/.test(e.tags.access ?? ''));
  const deep = stops.filter((s) => s.kinds.has('M') || s.kinds.has('G'));
  let lost = 0;
  for (const g of gates) {
    const p = xy(g);
    const n = deep.map((s) => ({ s, d: Math.min(...s.at.map((q) => far(p, q))) })).sort((a, b) => a.d - b.d)[0];
    if (n?.d < 350) n.s.ways.push(p); else lost++;
  }
  console.log(`  stops: ${all.length} objects -> ${stops.length} stops; no name: ${joined} joined, ${alone} alone; ${gates.length} entrances, ${lost} without a station near`);
  return stops;
}

// --- others, to compare ------------------------------------------------------------
function familyOf(t) {
  if (/^(school|kindergarten|childcare)$/.test(t.amenity ?? '')) return 'ecoles';
  if (/^(doctors|dentist|pharmacy|clinic|hospital)$/.test(t.amenity ?? '')) return 'sante';
  if (t.shop) return 'courses';
  if (/^(sports_centre|fitness_centre|pitch|track|swimming_pool)$/.test(t.leisure ?? '') && !/^(private|no)$/.test(t.access ?? '')) return 'sport';
  if (/^(library|theatre|cinema|arts_centre)$/.test(t.amenity ?? '') || /^(museum|gallery)$/.test(t.tourism ?? '')) return 'culture';
  return null;
}

for (const city of Object.keys(CITIES)) {
  const j = await ask(city);
  const [s, w, n, e] = CITIES[city];
  kx = Math.cos((((s + n) / 2) * Math.PI) / 180);
  // Steps in hundred-thousandths of a degree, about a metre.
  let [px, py] = [0, 0];
  const step = (p) => { const [x, y] = [Math.round((p[0] / M / kx) * 1e5), Math.round((p[1] / M) * 1e5)]; const d = [x - px, y - py]; [px, py] = [x, y]; return d; };
  const clean = (v) => (v ?? '').replace(/[\n;]/g, ' ');
  const parks = j.elements.filter((x) => x.tags && /^(park|garden)$/.test(x.tags.leisure ?? '') && (x.geometry || x.members) && open(x.tags)).flatMap((x) => {
    const r = x.geometry ? rings([x.geometry]) : rings(x.members.filter((m) => m.type === 'way' && (m.role || 'outer') === 'outer').map((m) => m.geometry));
    return r.filter((q) => area(q) >= 500).map((q) => `${thin(q).flatMap(step).join(',')};${clean(x.tags.name)}`);
  });
  [px, py] = [0, 0];
  const stops = stopsOf(j.elements).map((x) => `${[...x.kinds].sort().join('')};${(x.ways.length ? [...x.ways, ...(x.kinds.size > 1 ? x.at : [])] : x.at).flatMap(step).join(',')};${clean(x.name)}`);
  [px, py] = [0, 0];
  const FAM = ['ecoles', 'sante', 'courses', 'sport', 'culture'];
  const others = j.elements.flatMap((x) => {
    const at = x.lat !== undefined ? x : x.center;
    const f = !x.geometry && !x.members && at && x.tags && familyOf(x.tags);
    return f ? [[FAM.indexOf(f), ...step(xy(at))].join(',')] : [];
  });
  const file = `${out}/osm-${city}.json`;
  writeFileSync(file, `${JSON.stringify({ source: '© contributeurs OpenStreetMap', licence: 'ODbL', page: 'https://www.openstreetmap.org/copyright', day: j.osm3s.timestamp_osm_base.slice(0, 10), box: CITIES[city], families: FAM, count: [parks.length, stops.length, others.length], parks: parks.join('\n'), stops: stops.join('\n'), others: others.join('\n') })}\n`);
  console.log(city, j.osm3s.timestamp_osm_base, 'parks', parks.length, 'stops', stops.length, 'others', others.length, readFileSync(file).length, 'bytes');
}
