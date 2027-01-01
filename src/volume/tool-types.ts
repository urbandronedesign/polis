/** What a 3D view gives to the tools (tools3d.ts), what they say back, and their lines of help. */

import type * as THREE from 'three';
import type { Pt } from './frame';
import type { Model } from './model';
import type { Neighbour } from './site3d';

export type Tool = 'push' | 'rect' | 'poly' | 'move' | 'split' | 'measure' | 'plant';

export interface ToolHooks {
  onTool(tool: Tool): void;
  onHint(text: string): void;
  onMeasure(text: string): void;
  /** Corners placed so far: what the keyboard does (Entrée, Échap) then needs buttons too. */
  onDrawing?(corners: number): void;
  /** Several volumes are being picked one after the other, without Maj. */
  onMany?(on: boolean): void;
  /** One finger turns the view, whatever the tool. */
  onTurning?(on: boolean): void;
}

/** What the tools draw over the building; heights in metres above its lowest floor. */
export type Mark =
  | { kind: 'wall'; a: Pt; b: Pt; z0: number; z1: number }
  | { kind: 'flat'; rings: Pt[][]; z: number }
  | { kind: 'outline'; ring: Pt[]; z: number }
  | { kind: 'point'; p: Pt; z: number };

/** A 3D view the tools can work in. Rays and meshes use x = east, y = up, z = south, in metres. */
export interface Stage {
  canvas: HTMLCanvasElement;
  model: Model;
  parcel: Pt[];
  /** All the rings of the parcel: its other parts, and other people's land inside it. */
  land?: Pt[][];
  /** Points the raycaster through a pixel of the page. */
  aim(ray: THREE.Raycaster, clientX: number, clientY: number): void;
  /** Size of one pixel, in metres, at a point. */
  pixelSize(at: THREE.Vector3): number;
  /** One mesh per block, `userData.block` = its id. */
  volumes(): THREE.Object3D[];
  /** Ground and neighbours, when they should hide what is behind them. */
  context(): THREE.Object3D[];
  /** Height of the building's lowest floor in this view. */
  base(): number;
  /** Stops the camera while a face is dragged. */
  holdCamera(held: boolean): void;
  /** While drawing, the left button draws and the right one turns the view. */
  drawButtons(on: boolean): void;
  /** A finger the tools had taken is for the camera after all: a second one came to pinch with it. */
  giveFinger?(e: PointerEvent): void;
  show(marks: Mark[]): void;
  hooks: ToolHooks;
  /** For the gizmo: an element of the same size over the view, where a point is on the page (null behind), and each image drawn. */
  over?: HTMLElement;
  screen?(p: Pt, up: number): [number, number] | null;
  onDraw?(f: () => void): () => void;
  /** IGN's buildings around. Never anything taken from Google's tiles. */
  neighbours?(): Neighbour[];
  /** Direction of the street before the parcel, when it can be known. */
  street?(): Promise<Pt | null>;
  /** The picture behind belongs to someone else (Google): only our own points are measured. */
  ownOnly?: boolean;
}

export const HINT: Record<Tool, string> = {
  push: 'Cliquez un toit pour le volume, un mur ou un angle pour le modifier seul. Tirez pour pousser. Maj : en choisir plusieurs.',
  rect: 'Cliquez un premier coin, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  poly: 'Cliquez les coins un par un, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  move: 'Faites glisser un volume. Ce qui est posé dessus suit.',
  split: 'Cliquez deux points sur le toit : le volume est scindé le long de cette ligne.',
  measure: 'Cliquez deux points pour une distance, trois pour un angle et une surface. Échap : recommencer.',
  plant: '', // PLANT_HINT, said by the plan too
};
/** Said to a finger, which has no right button. */
export const TOUCH_HINT: Partial<Record<Tool, string>> = {
  push: 'Touchez un toit pour choisir le volume, un mur ou un angle pour le modifier seul. Deux doigts : la vue.',
  measure: 'Touchez deux points pour une distance, trois pour un angle et une surface.',
  split: 'Touchez deux points sur le toit : le volume est scindé le long de cette ligne.',
  rect: 'Touchez un premier coin, puis l’autre, ou faites glisser. Deux doigts : déplacer et zoomer.',
  poly: 'Touchez les coins un par un, sur le sol ou sur un toit. Deux doigts : déplacer et zoomer.',
};

/** Why the tools rest: points are taken on the scan, or one of its crops is drawn on the plan. */
export type Rest = 'baies' | 'point' | 'crop' | 'compare' | 'form';
export const REST_HINT: Record<Rest, string> = {
  baies: 'Touchez un mur pour dire s’il a des baies. Glisser tourne la vue ; les outils de dessin attendent.',
  point: 'Touchez un point du scan. Glisser tourne la vue ; les outils de dessin attendent.',
  crop: 'Découpe du scan : dessinez-la sur le plan. Ici, glisser tourne la vue ; les outils de dessin attendent.',
  form: 'Modification de la forme : les outils de dessin attendent.',
  compare: 'Comparaison de deux dessins : on regarde, on ne dessine pas.',
};

/** A view and the pointer's ray in it, for a tool kept in its own file. */
export interface Pointing {
  h: Stage;
  ray: THREE.Raycaster;
  aim(e: { clientX: number; clientY: number }): void;
  /** Where the ray meets the level `z`, in metres above the lowest floor. */
  onPlane(z: number): THREE.Vector3 | null;
}
