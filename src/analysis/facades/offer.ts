/**
 * The last result of each analysis, handed to the document as a sourced sentence. The document is written once the
 * workshop is closed, so the sentence outlives it; it is dropped as soon as the project is no longer the one calculated.
 */

import { offerShown, type Shown } from '../../document/facts';
import { earthKey } from '../../simulation/earth';
import { plantsSlot } from '../../volume/plant';
import { readTerrain, terrainSlot } from '../../volume/terrain/part';
import type { Options, SiteState } from './site';

interface Kept {
  parcelId: string;
  item: Shown;
  /** Project calculated. */
  drawn: string;
  /** Project, imported models and existing buildings calculated: compared while the workshop is open. */
  all: string;
  /** Imported models are not kept with the drawing: once the workshop is closed nothing proves they are still there. */
  models: boolean;
  now: (() => SiteState) | null;
  /** How the earth was worked when the workshop closed: saved apart from the drawing. */
  earth: string;
}
const kept = new Map<string, Kept>();

/** What a result depends on, taken when the calculation is asked for. */
export interface Basis { drawn: string; all: string; models: boolean }
export function basisOf(n: SiteState): Basis {
  const drawn = JSON.stringify([n.baseZ, n.blocks, n.plants ?? []]);
  return { drawn, all: JSON.stringify([drawn, n.showExisting, n.models, earthKey(n.finished)]), models: n.models.length > 0 };
}
function savedDrawing(parcelId: string): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(`polis.volume.${parcelId}`) ?? 'null') as { project?: { baseZ: number; blocks: unknown } } | null;
    const trees = JSON.parse(localStorage.getItem(plantsSlot(parcelId)) ?? 'null') as { a?: unknown } | null;
    return s?.project ? JSON.stringify([s.project.baseZ, s.project.blocks, trees?.a ?? []]) : null;
  } catch {
    return null;
  }
}
function savedEarth(parcelId: string): string {
  try {
    const e = readTerrain(JSON.parse(localStorage.getItem(terrainSlot(parcelId)) ?? 'null'));
    return e && e.way !== 'aucun' ? JSON.stringify(e) : '';
  } catch {
    return '';
  }
}
const holds = (k: Kept): boolean => (k.now ? basisOf(k.now()).all === k.all : !k.models && savedDrawing(k.parcelId) === k.drawn && savedEarth(k.parcelId) === k.earth);

let offered = false;
export function keepResult(o: Options, basis: Basis, item: Omit<Shown, 'kind' | 'date'>): void {
  if (!offered) {
    offered = true;
    offerShown((parcelId) => [...kept.values()].filter((k) => k.parcelId === parcelId && holds(k)).map((k) => k.item));
  }
  kept.set(item.id, { parcelId: o.dossier.parcel.id, item: { ...item, kind: 'calcul', date: new Date().toLocaleDateString('fr-FR') }, ...basis, now: o.now, earth: '' });
}
/** The question has changed, or the calculation failed: the old answer no longer goes with what is asked. */
export function dropResult(id: string): void { kept.delete(id); }
/** The workshop closes: from now on the saved drawing is what the result is compared with. */
export function releaseResult(id: string): void {
  const k = kept.get(id);
  if (!k) return;
  // Already out of date for the ground: the drawing alone would not tell it later.
  if (k.now && !holds(k)) return dropResult(id);
  k.now = null;
  k.earth = savedEarth(k.parcelId);
}
