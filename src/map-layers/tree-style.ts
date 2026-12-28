/**
 * How a tree is drawn, the same in every view: main map, plan, card model, sheets, legends.
 * Rules and reasons: design/pages/data-representation.md. Pure, sizes in metres.
 *
 * Colour = group of genera (fixed: it never depends on what else is in view). Outline = foliage.
 * Filled crown = given by the source, empty crown = estimated here. Code = species.
 */

import type { Pt } from '../volume/frame';

export type TreeGroupId = 'platane' | 'tilleul' | 'erable' | 'marronnier' | 'rosacees' | 'chenes' | 'fabacees' | 'coniferes' | 'autres' | 'inconnu';
export interface TreeGroup { id: TreeGroupId; label: string; light: string; dark: string }
/** Always listed in this order. The eight hues pass the dataviz validator for all pairs, on white and on --surface dark. */
export const TREE_GROUPS: TreeGroup[] = [
  { id: 'platane', label: 'Platanes', light: '#316010', dark: '#4f7a10' },
  { id: 'tilleul', label: 'Tilleuls', light: '#ac7d1b', dark: '#c08c20' },
  { id: 'erable', label: 'Érables', light: '#8d78f5', dark: '#a47cf9' },
  { id: 'marronnier', label: 'Marronniers', light: '#8a4a71', dark: '#9f4b73' },
  { id: 'rosacees', label: 'Cerisiers, poiriers, pommiers et proches', light: '#f85581', dark: '#f0527c' },
  { id: 'chenes', label: 'Chênes, charmes, bouleaux, noyers et proches', light: '#224aa9', dark: '#076fb8' },
  { id: 'fabacees', label: 'Sophoras, robiniers, féviers et proches', light: '#692af5', dark: '#6246fc' },
  { id: 'coniferes', label: 'Conifères', light: '#129fb2', dark: '#10a6b8' },
  { id: 'autres', label: 'Autres essences', light: '#77705f', dark: '#a79f89' },
  { id: 'inconnu', label: 'Essence non renseignée', light: '#ffffff', dark: '#1e1c14' },
];
/** Over the dark map, in the order above. The species stays written beside the dot: colour is never the only sign. */
const DUSK = ['#9cc94f', '#e0ae45', '#b79cff', '#d98bb0', '#ff7d9f', '#5fa8f0', '#8f7bff', '#3cc4d4', '#c2baa4'];
export const atDusk: [day: string, dusk: string][] = DUSK.map((c, i) => [TREE_GROUPS[i].light, c]);
export const treeGroup = (id: TreeGroupId): TreeGroup => TREE_GROUPS.find((g) => g.id === id)!;

const GENERA: Partial<Record<TreeGroupId, string>> = {
  platane: 'platanus', tilleul: 'tilia', erable: 'acer', marronnier: 'aesculus',
  rosacees: 'prunus pyrus malus sorbus crataegus amelanchier mespilus cydonia eriobotrya photinia cotoneaster chaenomeles aria torminalis cormus pseudocydonia eriolobus',
  fabacees: 'styphnolobium sophora gleditsia robinia cercis albizia gymnocladus laburnum cladrastis acacia maackia caragana ceratonia cytisus',
  chenes: 'quercus fagus castanea carpinus betula alnus corylus ostrya juglans carya pterocarya',
  coniferes: 'pinus picea abies cedrus larix pseudolarix pseudotsuga tsuga cupressus hesperotropsis xanthocyparis callitropsis hesperocyparis chamaecyparis thuja platycladus calocedrus juniperus taxus sequoia sequoiadendron metasequoia taxodium cryptomeria araucaria podocarpus cephalotaxus torreya sciadopitys cunninghamia glyptostrobus thujopsis taiwania wollemia',
};
const GROUP_OF = new Map(Object.entries(GENERA).flatMap(([id, list]) => list!.split(' ').map((g) => [g, id as TreeGroupId])));
const BARE_CONIFERS = new Set('larix pseudolarix metasequoia taxodium glyptostrobus'.split(' '));
const PALMS = new Set('trachycarpus phoenix chamaerops washingtonia jubaea butia brahea livistona'.split(' '));

/** "Pinus nigra subsp. nigra" is genus pinus, species nigra; "Tilia sp." has a genus only. Null: not known. */
export function taxon(latin: string | null | undefined): { genus: string; species: string | null } | null {
  const w = (latin ?? '').toLowerCase().replace(/[×]/g, ' ').replace(/['"‘’].*$/, '').split(/\s+/).filter((x) => x && x !== 'x');
  if (!w.length || !/^[a-z-]+$/.test(w[0]) || /^(non|inconnu|indetermine|unknown|arbre)$/.test(w[0])) return null;
  const s = w.slice(1).find((x) => !/^(n\.|sp\.?|spp\.?)$/.test(x));
  const species = s && /^[a-z-]+$/.test(s) ? s : null;
  // Cedrela sinensis is Toona sinensis today; read as a cedar, "Ced." was wrong twice. See src/data/trees/names.ts.
  return { genus: w[0] === 'cedrela' && (!species || species === 'sinensis') ? 'toona' : w[0], species };
}
export function groupOf(latin: string | null | undefined): TreeGroupId {
  const t = taxon(latin);
  return t ? GROUP_OF.get(t.genus) ?? 'autres' : 'inconnu';
}
/** One species, whatever its cultivar: what a click in a legend selects. */
export const speciesKey = (latin: string | null | undefined): string => {
  const t = taxon(latin);
  return t ? `${t.genus}${t.species ? ` ${t.species}` : ''}` : '?';
};

export type Leaf = 'caduc' | 'persistant' | null;
export type Habit = 'caduc' | 'persistant' | 'conifere' | 'conifere-caduc' | 'palmier' | 'inconnu';
export const HABITS: { id: Habit; label: string }[] = [
  { id: 'caduc', label: 'Feuillage caduc' }, { id: 'persistant', label: 'Feuillage persistant' }, { id: 'conifere', label: 'Conifère à aiguilles persistantes' }, { id: 'conifere-caduc', label: 'Conifère caduc (nu en hiver)' },
  { id: 'palmier', label: 'Palmier' }, { id: 'inconnu', label: 'Feuillage non renseigné' },
];
/** Conifers and palms are known from the genus, or from `kind` when the species is not given; `leaf` must come from the data. */
export function habitOf(latin: string | null | undefined, leaf: Leaf = null, kind: 'feuillu' | 'conifere' | 'palmier' | null = null): Habit {
  const g = taxon(latin)?.genus;
  if (g && GROUP_OF.get(g) === 'coniferes') return BARE_CONIFERS.has(g) ? 'conifere-caduc' : 'conifere';
  if (g && PALMS.has(g)) return 'palmier';
  if (kind === 'conifere') return leaf === 'caduc' ? 'conifere-caduc' : 'conifere';
  if (kind === 'palmier') return 'palmier';
  return leaf ?? 'inconnu';
}

/** Species whose first letters are those of another: one fixed code each, the same on every site. From the 1 600 names of the seven city registers. */
const FIXED: Record<string, string> = Object.fromEntries(`prunus serrulata=Pru.sert|prunus serrula=Pru.serr|prunus serotina=Pru.sero|prunus cerasifera=Pru.cerf|prunus cerasus=Pru.cers
pinus pinea=Pin.pine|pinus pinaster=Pin.pina|populus canadensis=Pop.cana|populus canescens=Pop.cane|populus candicans=Pop.cand|populus tremula=Pop.trel|populus tremuloides=Pop.treo
acer saccharinum=Ace.saci|acer saccharum=Ace.sacu|acer cappadocicum=Ace.capp|acer capillipes=Ace.capi|malus toringo=Mal.torg|malus toringoides=Mal.tord|pyrus pyraster=Pyr.pyra|pyrus pyrifolia=Pyr.pyri
quercus coccinea=Que.coci|quercus coccifera=Que.cocf|quercus macrocarpa=Que.maco|quercus macranthera=Que.maca|quercus acutissima=Que.acus|quercus acutifolia=Que.acuf|tilia mongolica=Til.mong|tilia monticola=Til.mont
betula alba=Bet.alba|betula albosinensis=Bet.albo|salix pendulina=Sal.pend|salix pentandra=Sal.pent|platanus orientalis=Plat.ori|platycladus orientalis=Plac.ori|styphnolobium japonicum=Styp.jap|styrax japonicus=Styr.jap
carpinus cordata=Carp.cor|carya cordiformis=Cary.cor|corylus=Cory.|cornus=Corn.|cordyline=Cord.|chamaecyparis=Chac.|chamaerops=Char.|chaenomeles=Chae.|cercis=Cers.|cercidiphyllum=Cerd.
carpinus=Carp.|carya=Cary.|cupressus=Cups.|hesperotropsis=Hest.|hesperocyparis=Hesc.|taxus=Taxu.|taxodium=Taxo.`.split(/[|\n]/).map((x) => x.split('=')));

/**
 * Planting codes: "Pla.his", "Til." when only the genus is known, a fixed longer one where two species share these letters.
 * Two rare species not in the table that meet on one site are written in full. Give every tree loaded for the site, not those in view.
 */
export function plantingCodes(latins: Iterable<string | null | undefined>): Map<string, string> {
  const keys = [...new Set([...latins].map(speciesKey))].sort();
  const cut = (k: string) => { if (FIXED[k]) return FIXED[k]; const [genus, species] = k.split(' '); return `${genus[0].toUpperCase()}${genus.slice(1, 3)}.${species?.slice(0, 3) ?? ''}`; };
  const twins = new Map<string, string[]>();
  for (const k of keys) if (k !== '?') twins.set(cut(k), [...(twins.get(cut(k)) ?? []), k]);
  return new Map(keys.map((k) => {
    if (k === '?') return [k, '?'];
    const l = twins.get(cut(k))!;
    if (l.length < 2) return [k, cut(k)];
    const [genus, species] = k.split(' ');
    const one = l.every((x) => x.split(' ')[0] === genus);
    return [k, `${genus[0].toUpperCase()}${one ? genus.slice(1, 3) : genus.slice(1)}.${species ?? ''}`];
  }));
}

/** Arc from `from` to `to` (turns), 28 steps for a full circle. */
const circle = (r: number, from = 0, to = 1): Pt[] => {
  const n = Math.max(2, Math.round(28 * (to - from)));
  return Array.from({ length: n + 1 }, (_, i): Pt => { const t = 2 * Math.PI * (from + ((to - from) * i) / n); return [r * Math.cos(t), r * Math.sin(t)]; });
};
/** "?" as a stroke, in a crown of radius 1. */
const QUERY: Pt[] = [[-0.15, 0.38], [-0.12, 0.49], [0, 0.54], [0.12, 0.49], [0.15, 0.37], [0.1, 0.27], [0.01, 0.2], [0, 0.09]];
const star = (r: number): Pt[] => Array.from({ length: 25 }, (_, i): Pt => { const t = (Math.PI * i) / 12; const q = i % 2 ? r * 0.72 : r; return [q * Math.cos(t), q * Math.sin(t)]; });

/** Lines of a crown of radius `r` around `at`: the outline tells the foliage, in colour or in black. */
export function crownLines(habit: Habit, r: number, at: Pt = [0, 0]): Pt[][] {
  const lines = habit === 'caduc' ? [circle(r)]
    : habit === 'persistant' ? [circle(r), circle(r * 0.68)]
      : habit === 'conifere' ? [star(r)]
      : habit === 'conifere-caduc' ? [star(r), circle(r * 0.45)]
        : habit === 'palmier' ? Array.from({ length: 7 }, (_, i): Pt[] => { const t = (2 * Math.PI * i) / 7; return [[r * 0.2 * Math.cos(t), r * 0.2 * Math.sin(t)], [r * Math.cos(t), r * Math.sin(t)]]; })
          // Unknown: a full ring, asked as a question above the trunk.
          : [circle(r), QUERY.map(([x, y]): Pt => [r * x, r * (y + 0.24)]), [[0, r * 0.2], [0, r * 0.24]]];
  return lines.map((l) => l.map(([x, y]) => [x + at[0], y + at[1]]));
}
