/**
 * Keying + versioning for the PLU knowledge base (pure, unit-tested).
 *
 * The rule-set key is `${gpuDocId}::${zoneCode}`. Because `datappro` (approval
 * date) is sometimes null in the GPU, `gpu_doc_id` is the real version boundary:
 * when the PLU is revised the id changes, so the key changes and old rules are
 * surfaced as stale rather than silently reused.
 */

import type { KbZone } from './types';
import { isUsableForLogic, type PluRule } from '../plu/rules';

export function zoneKey(gpuDocId: string, zoneCode: string): string {
  return `${gpuDocId}::${zoneCode}`;
}

/** True when both identifiers are present (KB only applies to determined zones). */
export function canKeyZone(gpuDocId: string | undefined, zoneCode: string | null | undefined): gpuDocId is string {
  return !!gpuDocId && !!zoneCode;
}

/**
 * A stored rule-set is stale (needs re-confirmation) if the parcel's current
 * document id differs from the one it was confirmed under. With `gpuDocId::zone`
 * keys this is implicit — a mismatch means no hit — but the helper is used when
 * comparing a parcel against a KB record found by other means.
 */
export function isStale(record: KbZone, currentGpuDocId: string): boolean {
  return record.gpuDocId !== currentGpuDocId;
}

/** Count of rules in a set that are confirmed + usable by the engine. */
export function confirmedCount(rules: PluRule[]): number {
  return rules.filter((r) => isUsableForLogic(r)).length;
}

/** Does this KB record carry at least one confirmed rule worth reusing? */
export function hasReusableRules(record: KbZone | undefined): record is KbZone {
  return !!record && record.confirmedCount > 0;
}
