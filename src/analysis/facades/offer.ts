/**
 * The last result of each analysis, handed to the document as a sourced sentence. The document is written once the
 * workshop is closed, so the sentence outlives it; it is dropped as soon as the project is no longer the one calculated.
 */

import { offerShown, type Shown } from '../../document/facts';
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
}
const kept = new Map<string, Kept>();

/** What a result depends on, taken when the calculation is asked for. */
export interface Basis { drawn: string; all: string; models: boolean }
export function basisOf(n: SiteState): Basis {
  const drawn = JSON.stringify([n.baseZ, n.blocks]);
  return { drawn, all: JSON.stringify([drawn, n.showExisting, n.models]), models: n.models.length > 0 };
}
function savedDrawing(parcelId: string): string | null {
  try {
    const s = JSON.parse(localStorage.getItem(`polis.volume.${parcelId}`) ?? 'null') as { project?: { baseZ: number; blocks: unknown } } | null;
    return s?.project ? JSON.stringify([s.project.baseZ, s.project.blocks]) : null;
  } catch {
    return null;
  }
}
const holds = (k: Kept): boolean => (k.now ? basisOf(k.now()).all === k.all : !k.models && savedDrawing(k.parcelId) === k.drawn);

let offered = false;
export function keepResult(o: Options, basis: Basis, item: Omit<Shown, 'kind' | 'date'>): void {
  if (!offered) {
    offered = true;
    offerShown((parcelId) => [...kept.values()].filter((k) => k.parcelId === parcelId && holds(k)).map((k) => k.item));
  }
  kept.set(item.id, { parcelId: o.dossier.parcel.id, item: { ...item, kind: 'calcul', date: new Date().toLocaleDateString('fr-FR') }, ...basis, now: o.now });
}
/** The question has changed, or the calculation failed: the old answer no longer goes with what is asked. */
export function dropResult(id: string): void { kept.delete(id); }
/** The workshop closes: from now on the saved drawing is what the result is compared with. */
export function releaseResult(id: string): void {
  const k = kept.get(id);
  if (k) k.now = null;
}
