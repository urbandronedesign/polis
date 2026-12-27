/** Trees in words and numbers: the card of one tree, the species of a site. */

import { frenchName, genusName, printLatin, toCheck } from './names';
import type { Fact, HeightRange, TreeRecord, TreeSource } from './model';
import { crownText, type Crown } from './crown';
import { registerOf } from './registers';

export const UNKNOWN = 'Essence non renseignée';
export const DOUBTFUL = 'Vides selon la ville, à vérifier';
export const PRIVATE_TREES = 'Arbres privés : presque jamais recensés. Un vide sur la carte ne veut pas dire « pas d’arbre ».';
const PRUNING = 'Taille non renseignée par la source : le port réel peut différer.';
const fr = (v: number, d = 0): string => v.toLocaleString('fr-FR', { maximumFractionDigits: d });

export function heightText(h: HeightRange): string {
  return h.max === null ? `${fr(h.min)} m et plus` : h.min === h.max ? `${fr(h.min, 1)} m` : h.min === 0 ? `moins de ${fr(h.max)} m` : `${fr(h.min)} à ${fr(h.max)} m`;
}
/** French name, else the Latin one: a name must not disappear because the table does not hold it. */
export const nameOf = (t: Pick<TreeRecord, 'name' | 'latin'>): string => t.name ?? t.latin ?? UNKNOWN;

const FROM = (t: TreeRecord, s: TreeSource): string => (s === 'registre' ? registerOf(t.register)?.owner ?? 'registre' : s === 'osm' ? 'OpenStreetMap' : s === 'lidar' ? 'relevé IGN LiDAR HD' : 'd’après l’essence');

/** "286 cm de tour, calculé d’après le diamètre". */
export function girthText(t: Pick<TreeRecord, 'girth' | 'register'>): string | null {
  const how = t.girth?.source === 'registre' ? registerOf(t.register)?.girths : null;
  return t.girth && `${fr(t.girth.value)} cm de tour${how ? `, ${how}` : ''}`;
}

export interface Line { label: string; value: string; from: string }
/** The card: title, Latin name, then one line per fact with where it comes from. `lidar`: height measured by IGN at that place. */
export function describe(t: TreeRecord | null, lidar: number | null = null, crown: Crown | null = null): { title: string; latin: string | null; lines: Line[]; remarks: string[]; link: string | null } {
  const measured: Line[] = lidar ? [{ label: 'Hauteur', value: `${fr(lidar)} m`, from: 'valeur mesurée, IGN LiDAR HD' }] : [];
  const guess: Line[] = crown?.basis === 'estimated' ? [{ label: 'Couronne', value: crownText(crown), from: crown.range ? 'd’après la hauteur' : 'd’après le tronc' }] : [];
  if (!t) return { title: UNKNOWN, latin: null, lines: [...measured, ...guess], link: null, remarks: ['Sommet de végétation vu par le LiDAR de l’IGN seul : un arbre, plusieurs ou un grand arbuste. À vérifier sur place.'] };
  const line = <T>(label: string, f: Fact<T> | null, say: (v: T) => string): Line[] => (f ? [{ label, value: say(f.value), from: `valeur ${{ measured: 'mesurée', declared: 'déclarée', assumed: 'supposée' }[f.basis]}, ${FROM(t, f.source)}` }] : []);
  return {
    title: nameOf(t), latin: t.name || !t.latin ? t.latin : null,
    lines: [
      ...measured, ...line('Hauteur', t.height, heightText), ...line('Tronc', t.girth, () => girthText(t)!), ...line('Couronne', t.crown, (v) => `${fr(v, 1)} m${crown?.by ? `, ${crown.by}` : ''}`), ...guess,
      ...(t.form ? [{ label: 'Taille', value: t.form.label, from: FROM(t, 'registre') }] : []), ...(t.stage ? [{ label: 'Stade', value: t.stage, from: FROM(t, 'registre') }] : []),
      ...line('Feuillage', t.cycle, (v) => (t.leaf?.value === 'conifere' ? `${v}, conifère` : v)), ...line('Planté en', t.planted, String),
      ...(t.taxonSource ? [{ label: t.taxon?.species ? 'Essence' : 'Genre seul, essence', value: 'déclarée', from: FROM(t, t.taxonSource) }] : []),
    ],
    link: t.honour?.link ?? null,
    remarks: [...(t.remarkable ? [`Arbre remarquable${t.honour?.why ? `. ${t.honour.why}` : ''}`] : []), ...(t.note ? [t.note] : []), ...(t.form || t.doubtful ? [] : [PRUNING]), ...(t.osmSays ? [`OpenStreetMap indique ${t.osmSays} à cet endroit : à vérifier sur place.`] : [])],
  };
}

export interface Essence {
  /** Genus and species, lower case; "?" when not given. Cultivars are counted together. */
  key: string;
  name: string;
  latin: string | null;
  count: number;
  /** Lowest and highest known height, m. */
  heights: [number, number] | null;
  trees: TreeRecord[];
}
/** A place the city calls empty is told on its own, never among the species. */
const standing = (trees: TreeRecord[]): TreeRecord[] => trees.filter((t) => !t.doubtful);
/** Species present, most frequent first, the unknown last: they are counted too. */
export function essences(all: TreeRecord[]): Essence[] {
  const trees = standing(all);
  const by = new Map<string, TreeRecord[]>();
  for (const t of trees) {
    const k = t.taxon ? `${t.taxon.genus} ${t.taxon.species ?? ''}`.trim().toLowerCase() : '?';
    const list = by.get(k);
    if (list) list.push(t);
    else by.set(k, [t]);
  }
  return [...by].map(([key, list]): Essence => {
    const x = list[0].taxon;
    const bare = x && { ...x, cultivar: null, infra: null };
    const latin = bare && printLatin(bare);
    const hs = list.flatMap((t) => (t.height ? [t.height.value.min || t.height.value.max!, t.height.value.max ?? t.height.value.min] : []));
    const said = list.find((t) => t.name && !t.taxon?.cultivar)?.name;
    return { key, latin, count: list.length, trees: list, heights: hs.length ? [Math.min(...hs), Math.max(...hs)] : null,
      name: bare ? (frenchName(bare) ?? said ?? (bare.species ? null : genusName(bare)) ?? (toCheck(bare) ? `${latin!}, à vérifier` : latin!)) : UNKNOWN };
  }).sort((a, b) => Number(a.key === '?') - Number(b.key === '?') || b.count - a.count || a.key.localeCompare(b.key));
}

export interface TreeSummary {
  total: number;
  /** Species known; then genus only; then nothing. */
  species: number; genus: number; unknown: number;
  /** Places the city calls empty while a source shows a tree: not in `total`. */
  doubtful: number;
  /** Among trees whose foliage is known. */
  caduc: number; persistant: number; foliageUnknown: number;
  remarkable: number;
  top: Essence[];
}
export function summary(given: TreeRecord[]): TreeSummary {
  const trees = standing(given);
  const count = (f: (t: TreeRecord) => unknown) => trees.reduce((n, t) => n + (f(t) ? 1 : 0), 0);
  const all = essences(trees);
  return {
    total: trees.length, doubtful: given.length - trees.length, species: count((t) => t.taxon?.species), genus: count((t) => t.taxon && !t.taxon.species), unknown: count((t) => !t.taxon),
    caduc: count((t) => t.cycle?.value === 'caduc'), persistant: count((t) => t.cycle?.value === 'persistant'), foliageUnknown: count((t) => !t.cycle),
    remarkable: count((t) => t.remarkable), top: all.filter((e) => e.key !== '?').slice(0, 5),
  };
}

/** Who really answered with trees here, for the credits: a source that failed or had nothing is not named. */
export function sourcesOf(trees: TreeRecord[]): string[] {
  const own = [...new Set(trees.flatMap((t) => registerOf(t.register)?.credit ?? []))];
  return [...own, ...(trees.some((t) => t.osm !== null) ? ['© contributeurs OpenStreetMap (ODbL)'] : [])];
}
