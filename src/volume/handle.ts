/** The open workshop, as seen from outside it (the assistant). Null when it is closed. */

import type { Studies } from '../studies/part';
import type { StudyInput } from '../studies/report';
import type { Card } from '../studies/shelf';
import type { Model, Project } from './model';

export interface SunReading {
  /** 'off' = the map is not displayed, so nothing was computed. */
  state: 'off' | 'waiting' | 'ready';
  day: string;
  /** Unbuilt ground of the parcel; null when none is left. */
  parcel?: { shares: number[]; mean: number } | null;
  /** Mean hours within 20 m around, with and without the project. */
  around?: { with: number; without: number } | null;
  /** What this calculation counts and leaves out, as shown on screen. */
  limits?: string;
  /** What should have been counted and did not come: to be worked out again when it does. */
  gaps?: string;
}

export type WorkStep = 'volume' | 'studies' | 'study';
/** On the document, when the workshop goes from one to another by itself. */
export const STEP_EVENT = 'polis:work-step';

export interface WorkshopHandle {
  parcelId: string;
  model: Model;
  /** What must be in each place of the browser for these drawings: the truth, even when it is full (studies/kept.ts). */
  kept?(): Record<string, string | null>;
  /** « Volume » and the proposals; the first of the pair is the one shown. */
  proposals?(): { open: Card; all: Card[] };
  /** The students' criteria, what they said of each, and their choice. */
  judged?(): Studies | null;
  /** For « Études formelles » in the document, with the neighbours. Null while they load. */
  report?(): Promise<StudyInput | null>;
  /** Mean sun hours worked out for all the proposals (« Tableau » of « Études »), for the day of the bar; null when there are none, or old ones. */
  sunOf?(c: Card): { day: string; parcel: number | null; around: number | null; limits: string; old: boolean } | null;
  /** The drawing of « Volume » as it would be saved now, whichever is shown. */
  drawing(): { corners: string; project: Project };
  /** m² of the building outside the parcel. */
  outside(): number;
  sun(): SunReading;
  /** Opens one of « Analyses du site ». Its calculation starts by the person's own tap. */
  showAnalysis?(id: string): Promise<void>;
  /** « Volume » (its own drawing), the wall of « Études », or one proposal being drawn. */
  step?(): WorkStep;
  goStep?(step: WorkStep): void;
  /** Opens one page of the list of the workshop. */
  go?(page: string): void;
  /** Turns the 3D view half round, for the person opposite (table mode). */
  turn?(): void;
  /** « Vue réaliste »: Google's city, over the whole window. */
  google?(): void;
  /** Parcel, neighbours, ground and volume for Rhino or AutoCAD. */
  dxf?(): void;
  /** What is being typed is kept now: the page may be going. */
  flush?(): void;
  /** The browser is full: closing now loses the drawing. */
  unsaved?(): boolean;
  close(): void;
}

let current: WorkshopHandle | null = null;
export const openWorkshopHandle = (): WorkshopHandle | null => current;
export const setWorkshopHandle = (h: WorkshopHandle | null): void => void (current = h);
