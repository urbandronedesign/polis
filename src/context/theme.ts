/**
 * What a themed map (noise, transport, population, risks…) gives, and what it is given.
 * The sheet itself (title, scale, north, legend, parcel, sources) is drawn by `sheet.ts`.
 */

import type { Pt } from '../volume/frame';
import type { Frame } from '../volume/frame';
import type { Klass } from './classes';
import type { Box, Poly, Scale } from './geo';

export interface ThemeRequest {
  frame: Frame;
  lon: number;
  lat: number;
  /** Ground shown on the sheet, in local metres. Everything meeting it must be loaded, or `load` must throw. */
  view: Box;
  parcel: Poly[];
  /** INSEE commune code (75111 in Paris 11e); null when only a point is known. */
  codeInsee: string | null;
}

export interface ThemeTools {
  view: Box;
  scale: Scale;
  /** Text and line widths grow with the sheet: multiply millimetres by `k`. */
  k: number;
  /** Sheet millimetres per ground metre. */
  mm: number;
  /** Local metres to sheet millimetres. */
  put(p: Pt): Pt;
  /** SVG path data. */
  path(polys: Poly[]): string;
  line(points: Pt[]): string;
  /** A class of areas: fill, dashed outline when unknown, hatching. */
  areas(c: Klass, polys: Poly[]): string;
  /** Text in sheet millimetres, with a white halo so that it reads over the map. */
  label(at: Pt, size: number, text: string, more?: string): string;
}

/** Thrown by `load` when its source does not cover this place: an answer, not a failure. A full sentence. */
export class NotCovered extends Error {}

export interface ThemeRow {
  c: Klass;
  value: string;
  /** How the class is drawn in the legend. Default: area. */
  mark?: 'area' | 'line' | 'dot';
  /** Own legend symbol, inside a box given in sheet millimetres. */
  swatch?(x: number, y: number, w: number, h: number): string;
}

export interface ThemeDrawing {
  /** SVG drawn over the pale buildings and under the parcel. */
  body: string;
  rows: ThemeRow[];
  /** One key figure, in bold under the legend. */
  total?: string;
  /** What must be known to read the map honestly: date, precision, what is missing. */
  notes: string[];
  /** Drawn over the parcel: names, and lines that run along its edge. */
  over?: string;
  /** What the words of the sheet already cover, in sheet millimetres: the names of the streets keep off. */
  taken?: Box[];
  /** Written in full ink under the key figure. */
  facts?: string[];
  /** Replace those of the map when what answered depends on the place. */
  legend?: string;
  source?: string;
  /** Period the data speak of: "situation de 2021". */
  period?: string;
}

export interface ThemeMap<T = unknown> {
  id: string;
  title: string;
  /** Line above the legend. */
  legend: string;
  /** Producer, dataset, year and licence, as printed on the sheet. */
  source: string;
  /** Scale that suits it, offered when the map is chosen first. */
  scale?: Scale;
  /** Printed in bold above the sources, whatever the room left: "not legal advice". */
  advice?: string;
  /** Names of the streets, to find one's way. */
  streetNames?: boolean;
  /** Said when `load` fails: "Bruit routier : non récupéré". */
  missing: string;
  /** Throws when anything is not retrieved or incomplete: a hole would read as "nothing here". Never cached when it throws. */
  load(r: ThemeRequest): Promise<T>;
  /** Pure. */
  draw(data: T, t: ThemeTools): ThemeDrawing;
  /** What stands at a point, for the on-screen reading. */
  read?(data: T, p: Pt): string;
}

/** Keeps the type of `T` checked inside a map while maps of all kinds share a list. */
export const theme = <T>(m: ThemeMap<T>): ThemeMap => m as unknown as ThemeMap;
