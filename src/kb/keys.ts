/**
 * Keying + versioning for the PLU knowledge base (pure, unit-tested).
 *
 * The rule-set key is `${gpuDocId}::${zoneCode}`. Because `datappro` (approval
 * date) is sometimes null in the GPU, `gpu_doc_id` is the real version boundary:
 * when the PLU is revised the id changes, so the key changes and old rules are
 * surfaced as stale rather than silently reused.
 */

import { isUsableForLogic, type PluRule } from '../plu/rules';

export function zoneKey(gpuDocId: string, zoneCode: string): string {
  return `${gpuDocId}::${zoneCode}`;
}

/** Count of rules in a set that are confirmed + usable by the engine. */
export function confirmedCount(rules: PluRule[]): number {
  return rules.filter((r) => isUsableForLogic(r)).length;
}
