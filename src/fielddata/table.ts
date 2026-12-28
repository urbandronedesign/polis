/** A table of places: which column says what, and in which system the coordinates are written. What was understood is always shown. Pure. */

import { Refused } from '../chat/files/kinds';
import { fromLambert93, goodPlace, inFrance, round7, type LonLat } from './geo';
import { goodTime } from './time';
import { plain } from './track';

export const ROWS = 1000;
/** Quotes, line breaks inside quotes, and the separator that cuts the first lines most evenly. */
export function readCsv(text: string): string[][] {
  const body = text.replace(/^\ufeff/, '');
  const first = body.split(/\r?\n/).filter((l) => l.trim()).slice(0, 5);
  const count = (s: string) => first.map((l) => l.replace(/"[^"]*"/g, '').split(s).length);
  const sep = [';', '\t', ',', '|'].map((s) => ({ s, n: count(s) })).filter(({ n }) => n[0] > 1).sort((a, b) => Number(new Set(a.n).size > 1) - Number(new Set(b.n).size > 1) || b.n[0] - a.n[0])[0]?.s ?? ';';
  const rows: string[][] = [];
  let [row, cell, quoted]: [string[], string, boolean] = [[], '', false];
  const end = () => { row.push(cell.trim()); cell = ''; };
  const line = () => { end(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) { if (c !== '"') cell += c; else if (body[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) end();
    else if (c === '\n') { line(); if (rows.length > ROWS + 1) throw new Refused(`Ce tableau a plus de ${ROWS} lignes : découpez-le.`); }
    else if (c !== '\r') cell += c;
    if (cell.length > 50_000 || row.length > 200) throw new Refused('Ce tableau n’est pas lisible : un guillemet n’est pas fermé, ou il a trop de colonnes.');
  }
  if (cell || row.length) line();
  return rows;
}

const bare = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const NAMES: Record<string, RegExp> = {
  lon: /^(lon|long|lng|longitude|x|x l93|x lambert ?93|lambert x|coord x|coordonnee x|easting|x ?wgs84)$/,
  lat: /^(lat|latitude|y|y l93|y lambert ?93|lambert y|coord y|coordonnee y|northing|y ?wgs84)$/,
  both: /^(coordonnees|coordonnees gps|gps|position|geo point 2d|geopoint|geo point|lat lon|latitude longitude|lat long)$/,
  address: /^(adresse|address|adresse complete|lieu|rue)$/,
  name: /^(nom|name|titre|title|libelle|objet)$/,
  text: /^(texte|text|note|notes|commentaire|commentaires|description|observation|remarque|remarques)$/,
  time: /^(date|heure|date heure|horodatage|date et heure|time|datetime|timestamp)$/,
  author: /^(auteur|prenom|releve par|par)$/,
};
export type Column = keyof typeof NAMES;
export const columns = (head: string[]): Partial<Record<Column, number>> => {
  const out: Partial<Record<Column, number>> = {};
  head.forEach((h, i) => { for (const [k, re] of Object.entries(NAMES)) if (out[k as Column] === undefined && re.test(bare(h))) { out[k as Column] = i; break; } });
  return out;
};

export type Crs = 'WGS84' | 'Lambert-93';
export interface System { crs: Crs; /** The first column held the latitude. */ swapped: boolean; toPlace(p: [number, number]): LonLat | null; said: string }
/** From the values themselves: degrees and Lambert-93 cannot be mistaken for one another in France. Null when neither fits. */
export function systemOf(points: [number, number][]): System | null {
  const good = points.filter((p) => p.every(Number.isFinite));
  if (!good.length) return null;
  const most = (f: (p: [number, number]) => boolean) => good.filter(f).length >= good.length * 0.8;
  const l93 = ([x, y]: [number, number]) => x > 0 && x < 1.4e6 && y > 5.9e6 && y < 7.3e6;
  const turn = ([a, b]: [number, number]): [number, number] => [b, a];
  const lambert = (swapped: boolean): System => ({ crs: 'Lambert-93', swapped, said: `Lambert-93, en mètres${swapped ? ' (colonnes X et Y inversées, remises dans l’ordre)' : ''}`, toPlace: (p) => { const q = swapped ? turn(p) : p; return l93(q) ? round7(fromLambert93(q)) : null; } });
  if (most(l93)) return lambert(false);
  if (most((p) => l93(turn(p)))) return lambert(true);
  const degrees = (swapped: boolean): System => ({ crs: 'WGS84', swapped, said: `degrés, longitude et latitude WGS84${swapped ? ' (colonnes inversées, remises dans l’ordre)' : ''}`, toPlace: (p) => { const q = swapped ? turn(p) : p; return goodPlace(q) && Math.abs(q[0]) + Math.abs(q[1]) > 0.001 ? round7(q) : null; } });
  if (most(inFrance)) return degrees(false);
  if (most((p) => inFrance(turn(p)))) return degrees(true);
  return most(goodPlace) ? degrees(false) : null;
}

const number = (s: string): number => { const t = s.replace(/[\s\u00a0\u202f°]/g, '').replace(',', '.'); return /^[-+]?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN; };
/** « 48.85, 2.38 », « 48,85 ; 2,38 ». */
const pair = (s: string): [number, number] => {
  const [a, b] = s.split(/;|,\s|\s+|(?<=\.\d+),/).map((x) => x.trim()).filter(Boolean);
  return [number(a ?? ''), number(b ?? '')];
};
export function dateIn(s: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\D+(\d{1,2})\s*[:h]\s*(\d{2})?(?::(\d{2}))?)?/.exec(s.trim());
  const p = (v: string | undefined) => (v ?? '0').padStart(2, '0');
  const t = m ? `${m[3]}-${p(m[2])}-${p(m[1])}T${p(m[4])}:${p(m[5])}:${p(m[6])}` : s.trim().replace(/^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?).*$/, '$1T$2').replace(/^(\d{4}-\d\d-\d\d)$/, '$1T00:00:00');
  return goodTime(t) ? (t.length === 16 ? `${t}:00` : t) : null;
}

export interface Row { at: LonLat | null; address: string; name: string; text: string; time: string | null; author: string; more: Record<string, string> }
export interface Table { rows: Row[]; crs: string | null; /** Lines whose place could not be read. */ lost: number; head: string[] }
export function readTable(text: string): Table {
  const [head, ...body] = readCsv(text);
  if (!head || !body.length) throw new Refused('Ce tableau est vide : il faut une première ligne de titres, puis une ligne par lieu.');
  const c = columns(head);
  const get = (r: string[], k: Column) => (c[k] === undefined ? '' : r[c[k]!] ?? '');
  const has = c.lon !== undefined && c.lat !== undefined;
  if (!has && c.both === undefined && c.address === undefined) throw new Refused(`Aucune colonne de lieu. Il faut « longitude » et « latitude », ou « x » et « y » (Lambert-93), ou « adresse ». Colonnes lues : ${head.slice(0, 12).map((h) => plain(h, 30)).join(', ')}.`);
  const raw = body.map((r): [number, number] => (has ? [number(get(r, 'lon')), number(get(r, 'lat'))] : pair(get(r, 'both'))));
  const system = has || c.both !== undefined ? systemOf(raw) : null;
  if (!system && c.address === undefined) throw new Refused('Les coordonnées de ce tableau ne sont ni des degrés (WGS84) ni du Lambert-93 : vérifiez les colonnes.');
  const used = new Set(Object.values(c));
  const rows = body.map((r, i): Row => ({
    at: system?.toPlace(raw[i]) ?? null, address: plain(get(r, 'address'), 200), name: plain(get(r, 'name'), 120), text: plain(get(r, 'text')), time: dateIn(get(r, 'time')), author: plain(get(r, 'author'), 60),
    more: Object.fromEntries(head.flatMap((h, k) => (used.has(k) || !r[k] ? [] : [[plain(h, 60) || `colonne ${k + 1}`, plain(r[k], 500)]])).slice(0, 20)),
  }));
  return { rows, crs: system?.said ?? null, lost: rows.filter((r) => !r.at).length, head: head.map((h) => plain(h, 60)) };
}
