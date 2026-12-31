/**
 * Trees that the student plants in the project. Never mixed with the existing ones: `Tree.planted` marks them everywhere, and a size
 * nobody typed is « supposée ». Pure, no page: the project file is read with it too (src/project/parts.ts).
 */

import { widthFrom } from '../data/trees/crown';
import type { Latin, LeafCycle, LeafType, Shape } from '../data/trees/model';
import { foliage, frenchName, parseLatin, printLatin, shapeOf } from '../data/trees/names';
import type { Block } from './blocks';
import type { Pt } from './frame';
import type { Tree } from './maquette';
import type { Project } from './model';
import { inside } from './shape';

export interface Plant {
  id: number;
  at: Pt;
  /** Latin name of `KINDS`, small letters; '' when no species is chosen. */
  kind: string;
  /** Height and width of the crown typed by the student, m. Absent: a supposed size. */
  h?: number;
  d?: number;
}
/** Trees of variant A, then of B. A project without variants uses the first list. */
export type Planted = [Plant[], Plant[]];

/** In one variant. */
export const MAX_PLANTS = 300;
export const PLANT_LIMITS = { h: [1, 40], d: [0.5, 25] } as const;

/**
 * Species offered, with the height drawn while nobody types one: an order of size chosen by Polis for a grown tree in town.
 * No source gives it, so it is always called « taille supposée ».
 */
const CHOICE: [string, number][] = [
  ['acer campestre', 10], ['betula pendula', 12], ['carpinus betulus', 12], ['celtis australis', 14], ['cercis siliquastrum', 7], ['koelreuteria paniculata', 8],
  ['liquidambar styraciflua', 15], ['magnolia grandiflora', 9], ['pinus sylvestris', 15], ['platanus hispanica', 20], ['prunus avium', 12], ['prunus serrulata', 7],
  ['quercus ilex', 10], ['quercus robur', 18], ['tilia cordata', 15],
];
export interface Kind { id: string; name: string; latin: string | null; taxon: Latin | null; height: number; cycle: LeafCycle | null; leaf: LeafType | null; shape: Shape }
const NONE: Kind = { id: '', name: 'Essence non choisie', latin: null, taxon: null, height: 10, cycle: null, leaf: null, shape: 'rond' };
export const KINDS: Kind[] = [...CHOICE.map(([id, height]): Kind => {
  const taxon = parseLatin(id);
  const latin = taxon && printLatin(taxon);
  return { id, taxon, latin, name: (taxon && frenchName(taxon)) ?? latin ?? id, height, ...foliage(taxon), shape: shapeOf(taxon) };
}).sort((a, b) => a.name.localeCompare(b.name, 'fr')), NONE];
/** A species this Polis does not offer is drawn as « non choisie », and its name is kept. */
export const kindOf = (id: string): Kind => KINDS.find((k) => k.id === id) ?? NONE;

/** As drawn, with what is supposed. */
export function sizeOf(p: Pick<Plant, 'kind' | 'h' | 'd'>): { height: number; crown: number; supposed: { height: boolean; crown: boolean } } {
  const k = kindOf(p.kind);
  const height = p.h ?? k.height;
  return { height, crown: p.d ?? Math.round(2 * widthFrom(height, k.taxon, k.shape)) / 2, supposed: { height: p.h === undefined, crown: p.d === undefined } };
}
const m = (v: number): string => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m`;
export function sizeText(p: Pick<Plant, 'kind' | 'h' | 'd'>): string {
  const { height, crown, supposed: s } = sizeOf(p);
  if (s.height && s.crown) return `taille supposée : ${m(height)} de haut, couronne de ${m(crown)}`;
  return `${m(height)} de haut${s.height ? ' (taille supposée)' : ''}, couronne de ${m(crown)}${s.crown ? ' (taille supposée)' : ''}`;
}

/** The same shape as an existing tree, marked `planted`, for the views and the calculations. */
export function treeOf(p: Plant): Tree {
  const k = kindOf(p.kind);
  const { height, crown, supposed } = sizeOf(p);
  const fact = <T>(value: T, mine = false) => ({ value, source: 'essence' as const, basis: mine ? 'declared' as const : 'assumed' as const });
  return {
    at: p.at, height, known: true, lidar: null, planted: { id: p.id, supposed },
    crown: { radius: crown / 2, basis: supposed.crown ? 'estimated' : 'given', by: 'choisie par vous' },
    record: {
      id: `plante:${p.id}`, at: p.at, lonLat: [0, 0], name: k.name, latin: k.latin, taxon: k.taxon, taxonSource: null,
      height: fact({ min: height, max: height }, !supposed.height), girth: null, crown: fact(crown, !supposed.crown),
      leaf: k.leaf && fact(k.leaf), cycle: k.cycle && fact(k.cycle), shape: k.shape,
      remarkable: false, honour: null, form: null, stage: null, doubtful: false, note: null, planted: null, register: null, osm: null, osmSays: null,
    },
  };
}

// --- the lists of a project --------------------------------------------------

/** Of the variant shown. */
export const plantsOf = (p: Pick<Project, 'plants' | 'variants'>): Plant[] => p.plants?.[p.variants?.on ?? 0] ?? [];
/** What to give to `model.edit` or `model.drag`. */
export function withPlants(p: Pick<Project, 'plants' | 'variants'>, list: Plant[]): { plants: Planted } {
  const [a, b] = p.plants ?? [[], []];
  return { plants: p.variants?.on ? [a, list] : [list, b] };
}
/** Under a volume: kept in the project, but it cannot stand there. A courtyard is open to the sky. */
export const coveredBy = (at: Pt, blocks: Block[]): boolean => blocks.some((b) => inside(at, b.outline) && !b.holes.some((h) => inside(at, h)));
export const standing = (plants: Plant[], blocks: Block[]): Plant[] => plants.filter((p) => !coveredBy(p.at, blocks));
/** `land`: every ring of the parcel; other people's land inside it is outside. */
export const offLand = (at: Pt, land: Pt[][]): boolean => land.length > 0 && land.filter((r) => inside(at, r)).length % 2 === 0;

/** Existing trees, then those planted that can stand. The same list comes back as long as nothing changed. */
export function createWoods(): (site: Tree[], p: Project) => Tree[] {
  let last: { site: Tree[]; plants: Plant[]; out: Tree[] } | null = null;
  return (site, p) => {
    const plants = standing(plantsOf(p), p.blocks);
    if (!plants.length) return site;
    if (!last || last.site !== site || last.plants.length !== plants.length || plants.some((x, i) => x !== last!.plants[i])) last = { site, plants, out: [...site, ...plants.map(treeOf)] };
    return last.out;
  };
}

// --- kept and saved ------------------------------------------------------------

const num = (v: unknown, [min, max]: readonly [number, number]): v is number => typeof v === 'number' && v >= min && v <= max;
export function readPlantList(v: unknown): Plant[] | null {
  if (!Array.isArray(v) || v.length > MAX_PLANTS) return null;
  const out: Plant[] = [];
  for (const x of v) {
    const { id, at, kind, h, d } = (x ?? {}) as Record<string, unknown>;
    if (!num(id, [1, 1e9]) || !Number.isInteger(id) || out.some((o) => o.id === id)) return null;
    if (!Array.isArray(at) || at.length !== 2 || !at.every((c) => num(c, [-1000, 1000])) || typeof kind !== 'string' || !/^[a-z -]{0,60}$/.test(kind)) return null;
    if ((h !== undefined && !num(h, PLANT_LIMITS.h)) || (d !== undefined && !num(d, PLANT_LIMITS.d))) return null;
    out.push({ id, at: [at[0] as number, at[1] as number], kind, ...(h === undefined ? {} : { h }), ...(d === undefined ? {} : { d }) });
  }
  return out;
}
/** Null when any tree cannot be read: the part is then kept aside whole, never cut short. */
export function readPlants(v: unknown): Planted | null {
  const { a, b } = (v ?? {}) as { a?: unknown; b?: unknown };
  const [la, lb] = [readPlantList(a), readPlantList(b)];
  return la && lb ? [la, lb] : null;
}
export const writePlants = ([a, b]: Planted): { a: Plant[]; b: Plant[] } => ({ a, b });
export const plantsSlot = (parcelId: string): string => `polis.plants.${parcelId}`;
/** Optional part of the project file: an older Polis keeps it as it came. */
export const plantsPart = {
  name: 'plantations', label: 'les arbres plantés dans le projet', version: 1, maxText: 100_000, slot: plantsSlot,
  read: (data: unknown): { a: Plant[]; b: Plant[] } | null => { const got = readPlants(data); return got && writePlants(got); },
};

/** A second variant starts with the trees of the first; when one is deleted, those of the other stay. */
export function followVariants(was: Project, patch: Partial<Project>): Partial<Project> {
  if (!('variants' in patch) || patch.plants || !was.plants || !!was.variants === !!patch.variants) return patch;
  const [a, b] = was.plants;
  if (patch.variants) return { ...patch, plants: [a, a] };
  const shown = was.variants!.on;
  // The volumes change only when the one deleted was the one shown.
  return { ...patch, plants: [(patch.blocks ? 1 - shown : shown) ? b : a, []] };
}
