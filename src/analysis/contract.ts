/**
 * What an analysis shown on the model is given, and what it gives back. The workshop creates each one the same way and
 * shows one at a time, so that two sets of colours never mix. An analysis lives in its own folder and never edits the
 * workshop. Pure types.
 */

import type { ParcelDossier } from '../plu/fetch';
import type { Frame, Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import type { SiteNow } from '../simulation/simulation';
import type { Tree } from '../volume/maquette';

export interface AnalysisOptions {
  frame: Frame;
  stage: Stage3D;
  /** Holds the strips under the views. */
  views: HTMLElement;
  dossier: ParcelDossier;
  parcel: Pt[];
  /** Site, project and imported models as they are now. */
  now(): SiteNow;
  /** A click in the view means something else (drawing, handles). */
  busy(): boolean;
  /** This analysis goes on: the workshop stops the others. */
  onStart(): void;
  /** Trees of the model with their crowns, and what could not be fetched. Without it, trees are not counted. */
  trees?(): Promise<{ trees: Tree[]; missing: string[] }>;
  /** Draws the project ('avec') or the parcel as it is today ('actuel'). */
  onState?(state: 'avec' | 'actuel'): void;
}

export interface Analysis {
  id: string;
  title: string;
  /** Goes in the panel of the Volume step. Nothing is loaded or calculated before the person asks. */
  root: HTMLElement;
  /** Leaves the model as it was; called when another analysis, theme or simulation goes on. */
  stop(): void;
  /** The site, the project or the buildings shown have changed: recalculate if shown, or say the result is out of date. */
  refresh(): void;
  dispose(): void;
}

export type CreateAnalysis = (o: AnalysisOptions) => Analysis;
