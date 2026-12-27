/**
 * A saved zone keeps the readings of the day it was read. When the reader has
 * been corrected since, read the saved text again, and withdraw any retained
 * value that the corrected reader no longer offers for this zone.
 */

import { findZoneChapter } from '../kb/chunk';
import { withReadings, READER_VERSION, type Reading } from './readings';
import { isUnreadPsmv, withdrawRules } from './psmv';
import { givesFigures, readFor, withholdFigures } from './unchecked';
import { markUndetermined, type PluRule } from './rules';
import type { ParcelDossier } from './fetch';

export interface Reread {
  rules: PluRule[];
  /** Version behind `rules`; older than READER_VERSION when the text could not be read again. */
  readerVersion?: number;
}

const squash = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Withdraw the values retained from an earlier reading that `readings` no longer offers. */
export function checkRetained(rules: PluRule[], readings: Reading[]): PluRule[] {
  return rules.map((rule) => {
    if (rule.value === null || rule.provenance !== 'confirmed') return rule;
    const same = (r: Reading) => r.key === rule.key && r.kind === 'value' && r.value === rule.value && r.article === rule.citation?.article;
    // Only values that came from the reader: one confirmed by another route is the user's own.
    const before = rule.readings?.find((r) => same(r) && squash(r.quote) === squash(rule.citation?.quote));
    if (!before) return rule;
    const now = readings.filter(same);
    if (now.some((r) => !r.otherSector || before.otherSector)) return rule;
    return {
      ...markUndetermined(rule),
      review: {
        value: rule.value,
        article: rule.citation?.article,
        why: now.length ? 'elle vise un autre secteur ou un cas particulier' : 'ce chiffre n’est plus lu comme la règle elle-même',
      },
    };
  });
}

export function rereadZone(d: Pick<ParcelDossier, 'parcel'>, saved: PluRule[], savedVersion: number | undefined, fullText: string | undefined, zoneCode: string): Reread {
  const asSaved = { rules: saved, readerVersion: savedVersion };
  if (savedVersion === READER_VERSION || !fullText) return asSaved;
  const chapter = findZoneChapter(fullText, zoneCode);
  if (chapter.whole) return asSaved;
  const { readings } = readFor(d, chapter.text, zoneCode, chapter.firstPage);
  if (!readings.length) return asSaved;
  return { rules: withReadings(checkRetained(saved, readings), readings), readerVersion: READER_VERSION };
}

/**
 * The rules kept for a parcel opened again. In a PSMV Polis does not read, and in a town whose reading was not checked,
 * no value counts, whatever was confirmed, when, or by which route.
 */
export function restoreRules(d: Pick<ParcelDossier, 'parcel' | 'tierA'>, saved: PluRule[], savedVersion: number | undefined, fullText: string | undefined): Reread {
  if (isUnreadPsmv(d)) return { rules: withdrawRules(saved), readerVersion: savedVersion };
  if (givesFigures(d)) return rereadZone(d, saved, savedVersion, fullText, d.tierA.zoneCode ?? '');
  const bare = withholdFigures(saved);
  // Read by this very version, the extracts carry no figure of their own: they stay.
  if (savedVersion === READER_VERSION && saved.every((r) => (r.readings ?? []).every((x) => x.kind === 'a_lire'))) return { rules: bare.map((r, i) => ({ ...r, readings: saved[i].readings })), readerVersion: savedVersion };
  const fresh = rereadZone(d, bare, undefined, fullText, d.tierA.zoneCode ?? '');
  return { ...fresh, readerVersion: fresh.readerVersion ?? savedVersion };
}
