/**
 * What a layer of the main map is. A new one is one entry in `registry.ts`: either a `ThemeMap`
 * (src/context), drawn on the map by `fromTheme`, or a `MapLayer` written by hand.
 */

import type { Klass } from '../context/classes';
import type { Box, Poly } from '../context/geo';
import type { ThemeRow } from '../context/theme';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import type { Frame, Pt } from '../volume/frame';

export const GROUPS = ['Règles (PLU)', 'Risques', 'Transports', 'Environnement', 'Bâti et population', 'Climat', 'Histoire'] as const;
export type Group = (typeof GROUPS)[number];

/** The studied parcel, in local metres around its centre. */
export interface Place {
  frame: Frame;
  parcel: Poly[];
  codeInsee: string;
  dossier: ParcelDossier;
  /** Null while it is being fetched. */
  site: SiteData | null;
}

/** Shapes are in local metres, sizes in screen pixels. `key` ties a shape to a row of the right panel,
 * `pick` to a row of the legend, `from` is the zoom it appears at. */
interface Common { key?: string; pick?: string; from?: number }
export interface Fill extends Common { color: string | null; hatch?: Klass['hatch']; dashed?: boolean; polys: Poly[]; /** Default: the veil of all areas. */ opacity?: number; /** With the lines, over the coloured areas. */ over?: boolean }
export interface Stroke extends Common { color: string; width: number; dash?: number[]; opacity: number; lines: Pt[][] }
export interface Dot extends Common { at: Pt; color: string; r: number; ring: string }
/** A symbol or a text, as an SVG picture: the map style has no font of its own. */
export interface Mark extends Common { at: Pt; svg: Picture; /** Drawn even over another one. */ always?: boolean; anchor?: 'center' | 'left' | 'bottom' | 'top'; shift?: [number, number]; /** Smaller goes first when room is short. */ rank: number }
export interface Picture { id: string; w: number; h: number; body: string; /** When it is only words: a sheet writes them again at its own size. */ text?: { text: string; size: number; bold: boolean; color: string; under?: string } }

/** A row of the legend. With `pick`, a click keeps those shapes and fades the others; `under` lists what it holds. */
export interface LegendRow extends ThemeRow { pick?: string; under?: { code: string; name: string; latin: string; value: string; pick: string }[] }

export interface Drawing {
  fills: Fill[];
  strokes: Stroke[];
  dots: Dot[];
  marks: Mark[];
  /** Line above the legend. */
  legend?: string;
  rows: LegendRow[];
  /** What it says of the parcel, or the key figure. */
  total?: string;
  notes: string[];
  /** Part of the data did not come: said in the legend, with "Réessayer". */
  lost?: string;
  /** Neighbouring shapes that must stay apart, such as buildings: a thin pale edge. */
  edges?: boolean;
  /** Replaces the layer's own, when what answered depends on the place. */
  source?: string;
  period?: string;
  /** Side (m) of the square its figures are counted on, when it is not the whole square loaded. */
  side?: number;
  /** Size of the legend symbols: those of a sheet grow with it. */
  k?: number;
}
export const blankDrawing = (): Drawing => ({ fills: [], strokes: [], dots: [], marks: [], rows: [], notes: [] });

export interface Reading {
  text: string; key?: string; url?: string;
  /** Act or data this very item comes from, when a layer mixes several. */
  date?: string;
  /** Says what the layer does not know there: in the card of a click only. */
  aside?: boolean;
}
export interface Loaded {
  drawing: Drawing;
  at: Date;
  /** Date of the document or data, when known: said in the card. */
  date?: string;
  /** When the producer changes with the place; replaces the layer's own. */
  source?: string;
  /** What stands at a point. `reach`: how far, in metres, a small symbol is still aimed at. */
  read?(p: Pt, reach: number): Reading | null;
}

export interface MapLayer {
  id: string;
  group: Group;
  title: string;
  /** Producer, dataset, year and licence. */
  source: string;
  /** Layers of one slot replace each other: one surface at a time, one set of stops at a time. */
  slot?: 'surface' | 'arrets';
  /** What it is made of, for the small sign beside its name. */
  form: 'surface' | 'ligne' | 'point';
  /** Half side of the square loaded around the parcel, in metres. */
  reach: number;
  /** Shown as soon as a parcel is chosen. Only for what is already loaded with it, or light. */
  on?: boolean | ((codeInsee: string) => boolean);
  /** Where it exists at all: elsewhere it is not in the list. By INSEE code of the commune. */
  where?(codeInsee: string): boolean;
  /** Several maps of one subject: one entry in the list, and this name in its selector. */
  family?: { id: string; title: string; choice: string };
  /** Goes over the other layers; from 2, over the outline of the parcel too. Default 0. */
  over?: number;
  /** Said when `load` throws. */
  missing: string;
  /** Read again when the site data move on (they arrive in several steps). */
  usesSite?: boolean;
  /** Throws `NotCovered` outside its territory, `Waiting` before its data are there, anything else when it failed. */
  load(place: Place, view: Box): Promise<Loaded>;
}
/** The data this layer shows are still on their way with the rest of the analysis. */
export class Waiting extends Error {}

/** Four answers that must never look alike, and the wait before them. */
export type State =
  | { is: 'loading' }
  | { is: 'failed'; why: string }
  | { is: 'uncovered'; why: string }
  | { is: 'empty'; got: Loaded }
  | { is: 'ready'; got: Loaded };

export const settled = (got: Loaded): State => {
  const { fills, strokes, dots, marks } = got.drawing;
  return { is: fills.some((f) => f.polys.length) || strokes.some((s) => s.lines.length) || dots.length || marks.length ? 'ready' : 'empty', got };
};

export const square = (reach: number): Box => ({ x0: -reach, y0: -reach, x1: reach, y1: reach });

/** The active layers once `id` is switched: its slot is freed first. Order is kept, the newest last. */
export function toggled(active: string[], id: string, all: Pick<MapLayer, 'id' | 'slot'>[]): string[] {
  if (active.includes(id)) return active.filter((x) => x !== id);
  const slot = all.find((l) => l.id === id)?.slot;
  return [...active.filter((x) => !slot || all.find((l) => l.id === x)?.slot !== slot), id];
}
