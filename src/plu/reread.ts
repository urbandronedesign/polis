/**
 * The rules kept for a zone, set against the official règlement each time it is at hand. A saved rule cannot vouch for
 * itself: it may come from an older reader, from a text that was not the GPU's, or from the local model.
 */

import { findZoneChapter } from '../kb/chunk';
import type { ParcelDossier } from './fetch';
import { isUnreadPsmv, withdrawRules } from './psmv';
import { READER_VERSION, withReadings, type Reading } from './readings';
import { markUndetermined, type PluRule } from './rules';
import { tight } from './typed';
import { givesFigures, readFor, withholdFigures } from './unchecked';

export interface Reread {
  rules: PluRule[];
  /** Version behind `rules`; older than READER_VERSION when the text could not be read again. */
  readerVersion?: number;
}
type Source = { documentTitle?: string; url?: string };

/** Why a rule waits: without the official text, its quote cannot be looked for. */
export const WAITS_WHY = 'cliquez « Récupérer via le GPU » : Polis vérifiera vos règles retenues';
const NOT_THERE = 'sa citation n’est pas dans le chapitre de votre zone, dans le règlement officiel';
const OTHERS = 'elle vise un autre secteur ou un cas particulier';
const OTHER_WORDS = 'Polis lit ce chiffre dans un autre passage que celui que vous aviez confirmé';
const NO_MORE = 'ce chiffre n’est plus lu comme la règle elle-même';

const stated = (r: PluRule) => r.value !== null && r.provenance === 'confirmed';

/** Without the official text no kept value counts and no extract is shown. Nothing is lost: `held` waits for the text. */
export function holdRules(rules: PluRule[]): PluRule[] {
  return rules.map((r) => {
    const rule = r.held ?? r;
    if (!stated(rule)) return { ...r, readings: undefined };
    return {
      ...markUndetermined(rule), citation: undefined, note: undefined, readings: undefined, held: rule,
      review: rule.confirmed ? { value: rule.value!, article: rule.citation?.article, why: WAITS_WHY } : undefined,
    };
  });
}

/**
 * Keeps a retained rule only if its quote stands in `chapter`, the official one of its zone. Its quote and page are then
 * those of the new reading. Otherwise it is withdrawn, and said.
 */
export function checkRetained(rules: PluRule[], readings: Reading[], chapter: string, source: Source = {}): PluRule[] {
  const words = tight(chapter);
  return rules.map((r) => {
    const rule = r.held ?? r;
    if (!stated(rule)) return r;
    const back = (why: string): PluRule => ({ ...markUndetermined(rule), citation: undefined, note: undefined, review: { value: rule.value!, article: rule.citation?.article, why } });
    const { quote = '', article, page } = rule.citation ?? {};
    const mine = tight(quote);
    if (!mine || !words.includes(mine)) return back(NOT_THERE);

    const values = readings.filter((x) => x.key === rule.key && x.kind === 'value' && x.value === rule.value);
    const same = values.filter((x) => x.article === article);
    // Kept from a passage for another sector only by someone who ticked that the parcel is in it. That the reader says
    // "other sector" proves nothing about what they ticked.
    const known = rule.special;
    // The passage confirmed, whole or cut elsewhere by a newer reader. The same figure in other words was not confirmed.
    const now = same.filter((x) => (!x.otherSector || known) && (tight(x.quote).includes(mine) || mine.includes(tight(x.quote))));
    const read = now.find((x) => tight(x.quote) === mine && x.page === page) ?? now.find((x) => tight(x.quote) === mine) ?? now[0];
    if (read) return { ...rule, held: undefined, special: read.otherSector || undefined, citation: { ...rule.citation, ...source, quote: read.quote, article: read.article, page: read.page } };
    return back(values.length ? (values.every((x) => x.otherSector) && !known ? OTHERS : OTHER_WORDS) : NO_MORE);
  });
}

/** The rules of the open zone, read in the official text. Null when its chapter, or any article in it, is not found. */
export function readZone(d: Pick<ParcelDossier, 'parcel' | 'tierA'>, rules: PluRule[], fullText: string): Reread | null {
  const zone = d.tierA.zoneCode ?? '';
  const chapter = findZoneChapter(fullText, zone);
  if (chapter.whole) return null;
  const { readings } = readFor(d, chapter.text, zone, chapter.firstPage);
  if (!readings.length) return null;
  const kept = givesFigures(d) ? checkRetained(rules, readings, chapter.text, { documentTitle: d.tierA.partition, url: d.tierA.citation?.url }) : withholdFigures(rules);
  return { rules: withReadings(kept, readings), readerVersion: READER_VERSION };
}

/**
 * The rules kept for a parcel opened again. In a PSMV Polis does not read, and in a town whose reading was not checked,
 * no value counts, whatever was confirmed, when, or by which route. In the checked towns a value counts once found again
 * in the official text.
 */
export function restoreRules(d: Pick<ParcelDossier, 'parcel' | 'tierA'>, saved: PluRule[], savedVersion: number | undefined, fullText: string | undefined): Reread {
  if (isUnreadPsmv(d)) return { rules: withdrawRules(saved), readerVersion: savedVersion };
  const read = fullText ? readZone(d, saved, fullText) : null;
  return read ?? { rules: givesFigures(d) ? holdRules(saved) : withholdFigures(saved), readerVersion: savedVersion };
}
