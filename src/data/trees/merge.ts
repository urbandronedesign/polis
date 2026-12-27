/**
 * One list from a city's register and OpenStreetMap, each tree once.
 *
 * Same tree: the same number in both, or else the two nearest points under NEAR. Tried on 27 December 2026 on 400 × 400 m in seven
 * cities: of 793 pairs, 97 in 100 lie within 3 m; from 1 to 4 m, where both name a genus, they agree 120 times out of 120.
 * Further than 4 m pairs are rare and, in Paris, wrong: trees of a row stand 3.5 to 6 m apart.
 */

import type { Frame } from '../../volume/frame';
import { foliage, frenchName, genusName, latinOf, parseLatin, plain, printLatin, shapeOf, toCheck } from './names';
import { TO_QUALIFY } from './registers';
import type { Basis, Fact, RawTree, TreeRecord, TreeSource, Vacant } from './model';
import type { readOsm } from './osm';

export const NEAR = 4;
/** Same number, even if someone moved the point. */
const NUMBERED = 25;
/** A point left alone this near to a tree of the register is taken for the same trunk: registered trees hardly ever stand so close. */
const SAME = 2.5;
/** Two points of OpenStreetMap this near are one tree entered twice. */
const TWICE = 0.5;
/** A tree only OpenStreetMap has, this near to a stump or an empty pit of the register, stands or stood there. */
const PIT = 3;
/** A cedar opens its tiers with age; without a stage, its height tells. */
const OLD = 15;

type OsmRaw = ReturnType<typeof readOsm>[number];
const fact = <T>(value: T | null | undefined, source: TreeSource, basis: Basis = 'declared'): Fact<T> | null => (value === null || value === undefined ? null : { value, source, basis });

/** `raw` first; `more` (OpenStreetMap) only fills what it leaves empty. */
export function record(frame: Frame, raw: RawTree, source: 'registre' | 'osm', more: OsmRaw | null = null): TreeRecord {
  const [own, other] = [parseLatin(raw.latin) ?? latinOf(raw.french), more && (parseLatin(more.latin) ?? latinOf(more.french))];
  const clash = !!own && !!other && own.genus !== other.genus;
  // Another genus at the same place: OpenStreetMap describes the tree that stood there before, or is wrong. Nothing of it is kept.
  const fill = clash || raw.doubtful ? null : more;
  const finer = !!other && !clash && (!own || (!own.species && !!other.species));
  const taxon = finer ? other : own;
  const from: 'registre' | 'osm' = finer ? 'osm' : source;
  const said = (finer ? more!.french : raw.french)?.trim() || null;
  const known = foliage(taxon);
  // "Erable" for Acer davidii names the genus, not the tree: the Latin name says more.
  const useful = taxon?.species && said && !/inconnu|spécifié|déterminé/i.test(said) && plain(said) !== plain(genusName(taxon) ?? '') ? said : null;
  const pick = <K extends 'height' | 'girth' | 'crown' | 'planted' | 'leaf' | 'cycle'>(k: K) => fact(raw[k], source) ?? fact(fill?.[k], 'osm');
  const tall = (raw.height ?? fill?.height)?.min ?? 0;
  const notes = [raw.note, taxon && toCheck(taxon) ? `« ${taxon.genus} » n’est pas un genre connu de Polis : nom à vérifier.` : null].filter(Boolean);
  return {
    id: raw.id, lonLat: raw.lonLat, at: frame.toLocal(raw.lonLat),
    name: taxon ? frenchName(taxon) ?? useful : null,
    latin: taxon && printLatin(taxon), taxon, taxonSource: taxon ? from : null,
    height: pick('height') as TreeRecord['height'], girth: pick('girth') as TreeRecord['girth'], crown: pick('crown') as TreeRecord['crown'], planted: pick('planted') as TreeRecord['planted'],
    leaf: (pick('leaf') as TreeRecord['leaf']) ?? fact(known.leaf, 'essence', 'assumed'), cycle: (pick('cycle') as TreeRecord['cycle']) ?? fact(known.cycle, 'essence', 'assumed'),
    shape: shapeOf(taxon, /^(adulte|mature)/.test(raw.stage ?? '') || tall >= OLD), remarkable: !!raw.remarkable || !!raw.honour || !!fill?.remarkable, honour: raw.honour ?? null,
    form: raw.form ?? null, stage: raw.stage ?? null, doubtful: !!raw.doubtful, note: notes.join(' ') || null,
    register: source === 'registre' ? raw.id.split(':')[0] : null, osm: source === 'osm' ? (raw as OsmRaw).node : more?.node ?? null,
    osmSays: clash ? printLatin(other) : null,
  };
}

/** Points by square, so that a whole district stays quick. */
function near(points: [number, number][], reach: number) {
  const cells = new Map<string, number[]>();
  const at = ([x, y]: [number, number]) => [Math.floor(x / reach), Math.floor(y / reach)];
  points.forEach((p, i) => { const k = at(p).join(); cells.set(k, [...(cells.get(k) ?? []), i]); });
  return (p: [number, number]): [number, number][] => {
    const [c, r] = at(p);
    return [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => cells.get(`${c + a},${r + b}`) ?? []))
      .map((i): [number, number] => [i, Math.hypot(points[i][0] - p[0], points[i][1] - p[1])]).filter(([, d]) => d <= reach);
  };
}

const day = (d: string): string => d.split('-').reverse().join('/');
/**
 * A tree of OpenStreetMap on a place the city calls empty. Gone only when the city dates its end after the last edit of the map. A survey
 * proves nothing: around the centre of Nantes, at least 10 of 27 such trees stand on IGN's photos, replanted since (27 December 2026).
 */
function onPit(t: OsmRaw, pit: Vacant): OsmRaw | null {
  if (pit.unsure) return { ...t, note: TO_QUALIFY };
  if (pit.gone && t.edited && pit.gone > t.edited) return null;
  return { ...t, doubtful: true, note: `La ville note ${pit.what ?? 'un emplacement vide'}${pit.seen ? ` (relevé du ${day(pit.seen)})` : pit.gone ? ` (disparition le ${day(pit.gone)})` : ''} ; OpenStreetMap y montre un arbre : peut-être replanté, à vérifier sur place.` };
}

/** Trees of the register, completed, then those only OpenStreetMap has. `both`: how many were in the two; `felled`: left out, gone since the map was drawn; `onPits`: kept as doubtful. */
export function merge(frame: Frame, city: RawTree[], osm: OsmRaw[], osmKeys: string[] = [], empty: Vacant[] = []): { trees: TreeRecord[]; both: number; felled: number; onPits: number } {
  const [a, b] = [city.map((t) => frame.toLocal(t.lonLat)), osm.map((t) => frame.toLocal(t.lonLat))];
  const mate = new Map<number, number>(); // register → OpenStreetMap
  const used = new Set<number>();
  const pair = (i: number, j: number) => { mate.set(i, j); used.add(j); };
  const numbers = new Map(city.flatMap((t, i): [string, number][] => (t.ref ? [[t.ref, i]] : [])));
  osm.forEach((t, j) => {
    const i = osmKeys.map((k) => numbers.get(t.tags[k] ?? '')).find((x) => x !== undefined);
    if (i !== undefined && !mate.has(i) && Math.hypot(a[i][0] - b[j][0], a[i][1] - b[j][1]) <= NUMBERED) pair(i, j);
  });
  const around = near(a, NEAR);
  const pairs = b.flatMap((p, j) => (used.has(j) ? [] : around(p).map(([i, d]): [number, number, number] => [d, i, j]))).sort((x, y) => x[0] - y[0]);
  for (const [, i, j] of pairs) if (!mate.has(i) && !used.has(j)) pair(i, j);
  const trees = city.map((t, i) => record(frame, t, 'registre', mate.has(i) ? osm[mate.get(i)!] : null));
  const lone = osm.map((_, j) => j).filter((j) => !used.has(j));
  const close = near(a, SAME);
  const self = near(lone.map((j) => b[j]), TWICE);
  const pits = near(empty.map((v) => frame.toLocal(v.lonLat)), PIT);
  let [felled, onPits] = [0, 0];
  lone.forEach((j, n) => {
    if (close(b[j]).length || self(b[j]).some(([m]) => m < n)) return;
    const pit = pits(b[j]).sort((x, y) => x[1] - y[1])[0];
    const t = pit ? onPit(osm[j], empty[pit[0]]) : osm[j];
    if (!t) return void felled++;
    if (t.doubtful) onPits++;
    trees.push(record(frame, t, 'osm'));
  });
  return { trees, both: mate.size, felled, onPits };
}
