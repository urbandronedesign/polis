/**
 * One tree, whoever described it: a city's register, OpenStreetMap, or both.
 * There is no national register of trees in France. A value nobody gave is null: it is never taken from the trees around.
 */

import type { Pt } from '../../volume/frame';

/** A city's register (`RegisterId`), OpenStreetMap, IGN's LiDAR survey, or what is known of the species in general. */
export type TreeSource = 'registre' | 'osm' | 'lidar' | 'essence';
/** Measured by an instrument; declared by whoever keeps the record (often by eye); assumed from the species. */
export type Basis = 'measured' | 'declared' | 'assumed';
export interface Fact<T> { value: T; source: TreeSource; basis: Basis }

/** Metres. Some registers only publish classes ("6 à 10 m"): then `min` and `max` differ, and `max` is null for "20 m et plus". */
export interface HeightRange { min: number; max: number | null }
export type LeafType = 'feuillu' | 'conifere' | 'palmier';
export type LeafCycle = 'caduc' | 'persistant';
/** Schematic outline of the crown, from the table of genera and cultivars in `names.ts`. */
export type Shape = 'rond' | 'colonne' | 'cone' | 'pleureur' | 'palmier' | 'tabulaire' | 'parasol' | 'boule';

/** A scientific name, cleaned: accepted spelling, one species under one name. */
export interface Latin {
  genus: string;
  /** Null when only the genus is known. */
  species: string | null;
  hybrid: boolean;
  /** Subspecies, variety or form: "subsp. nigra". */
  infra: string | null;
  cultivar: string | null;
}

export interface TreeRecord {
  /** Stable: "paris:225705", "osm:6644360995". */
  id: string;
  /** Local metres of the frame it was loaded in. */
  at: Pt;
  lonLat: [number, number];
  /** French name: Null when neither the source nor the checked table gives one. */
  name: string | null;
  /** As printed, in italics: "Platanus × hispanica", "Quercus" when only the genus is known. Null: species not given. */
  latin: string | null;
  taxon: Latin | null;
  taxonSource: 'registre' | 'osm' | null;
  height: Fact<HeightRange> | null;
  /** Girth of the trunk, cm. */
  girth: Fact<number> | null;
  /** Diameter of the crown, m. */
  crown: Fact<number> | null;
  leaf: Fact<LeafType> | null;
  cycle: Fact<LeafCycle> | null;
  shape: Shape;
  remarkable: boolean;
  /** Why the city lists it as remarkable, and its page. */
  honour: Honour | null;
  /** Pruning form and stage as the register publishes them. Null: not published. Never deduced. */
  form: Form | null;
  stage: string | null;
  /**
   * The city says that no tree stands there: it names a species all the same ("Sans arbre"), or OpenStreetMap shows a tree on its stump or
   * empty pit, perhaps replanted. Place marked, nothing drawn as certain, never counted.
   */
  doubtful: boolean;
  /** What must be said of this one. */
  note: string | null;
  /** Year of planting. */
  planted: Fact<number> | null;
  /** Register that describes it; null for a tree only OpenStreetMap knows. */
  register: string | null;
  /** Node number when OpenStreetMap has it. */
  osm: number | null;
  /** OpenStreetMap names another genus at the same place: replaced since, or a mistake on one side. */
  osmSays: string | null;
}

export interface Honour { why: string | null; link: string | null }
/** `cut`: a shape held by regular pruning (pollard, curtain, reduced crown): its width does not follow the trunk. */
export interface Form { label: string; cut: boolean }
/** No tree here says the register: stump, empty pit, felled or dead. */
export interface Vacant {
  vacant: true;
  lonLat: [number, number];
  /** The register has not decided. */
  unsure?: boolean;
  /** As told to the reader; "un emplacement vide" when left out. */
  what?: string;
  /** Day the city last looked, then day the tree went, both "2021-09-17". Left out when not published. */
  seen?: string;
  gone?: string;
}

/** What a source row says, before the table of genera completes it. */
export interface RawTree {
  id: string;
  lonLat: [number, number];
  /** Latin name as written by the source, in one string. */
  latin: string | null;
  french?: string | null;
  height?: HeightRange | null;
  girth?: number | null;
  crown?: number | null;
  leaf?: LeafType | null;
  cycle?: LeafCycle | null;
  planted?: number | null;
  remarkable?: boolean;
  form?: Form | null;
  stage?: string | null;
  doubtful?: boolean;
  note?: string | null;
  honour?: Honour | null;
  /** Day of the last edit, in OpenStreetMap. */
  edited?: string | null;
  /** Number of the tree in the register, as OpenStreetMap may repeat it. */
  ref?: string | null;
}
