/** The open workshop, as seen from outside it (the assistant). Null when it is closed. */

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
}

export interface WorkshopHandle {
  parcelId: string;
  model: Model;
  /** The drawing as it would be saved now. */
  drawing(): { corners: string; project: Project };
  /** m² of the building outside the parcel. */
  outside(): number;
  sun(): SunReading;
  close(): void;
}

let current: WorkshopHandle | null = null;
export const openWorkshopHandle = (): WorkshopHandle | null => current;
export const setWorkshopHandle = (h: WorkshopHandle | null): void => void (current = h);
