/**
 * What the three analyses of the quarter found, handed to the student's synthesis and to the document (`offerShown`): short
 * sentences with their source. Kept while Polis is open, parcel by parcel: one analysis at a time is on the model, and the
 * synthesis is written once the workshop is closed. What is in doubt is not handed over.
 */

import { offerShown, type Shown } from '../../document/facts';

const kept = new Map<string, Map<string, Shown[]>>();
let offered = false;

/** Replaces what `analysis` had said of this parcel; an empty list takes it back. */
export function keepProof(parcel: string, analysis: string, facts: Shown[]): void {
  if (!offered) {
    offered = true;
    offerShown((id) => [...(kept.get(id)?.values() ?? [])].flat());
  }
  const of = kept.get(parcel) ?? new Map<string, Shown[]>();
  kept.set(parcel, of.set(analysis, facts));
}
