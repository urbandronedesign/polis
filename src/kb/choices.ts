/**
 * What the reader kept, parcel by parcel. The règlement of a zone is read once and shared; the choice
 * of a value is not: it depends on the sector, the street, the special case of one parcel. Pure.
 */

import { blankRuleSet } from '../plu/catalog';
import { markUndetermined, validateRule, type PluRule, type RuleKey } from '../plu/rules';

/** The rules kept for one parcel, under the document and zone they were kept for. */
export type Choices = Partial<Record<RuleKey, PluRule>>;

const bare = ({ readings: _, ...rule }: PluRule): PluRule => rule;
/** A rule that waits for the official text is stored as it was kept (reread.ts). */
const asKept = (r: PluRule): PluRule => r.held ?? r;

/** The parcel's own confirmed rules, to be stored with the parcel. */
export function choicesOf(rules: PluRule[]): Choices {
  return Object.fromEntries(rules.map(asKept).filter((r) => r.tier === 'B' && r.confirmed && r.value !== null && !r.typed).map((r) => [r.key, bare(r)]));
}

/** What another parcel of the zone may start from: values to be confirmed again, and no special case. */
export function forZone(rules: PluRule[]): PluRule[] {
  return rules.map(asKept).map((r) => {
    if (r.tier !== 'B' || r.value === null) return r;
    if (r.special || r.typed) return { ...markUndetermined(r), special: undefined, typed: undefined, note: undefined, citation: undefined };
    return r.confirmed ? { ...r, confirmed: false, atTable: undefined } : r;
  });
}

/** From a file: the figure and its quote, for someone to confirm once they are found in the official text. Nothing else of the file counts. */
export function fromFile(rules: PluRule[]): PluRule[] {
  return blankRuleSet().map((r) => {
    const { value, citation, tier, typed, special } = rules.find((x) => x?.key === r.key) ?? {};
    if (tier !== 'B' || typed || special || value === null || value === undefined || typeof citation?.quote !== 'string' || typeof citation.article !== 'string') return r;
    return validateRule({ ...r, value, provenance: 'confirmed', citation: { quote: citation.quote, article: citation.article, page: Number(citation.page) || undefined } });
  });
}

/** A parcel opened again: the zone's rules, with the choices made on this very parcel. */
export function withChoices(zone: PluRule[], own: Choices | undefined): PluRule[] {
  return forZone(zone).map((r) => {
    const mine = own?.[r.key];
    // The zone's readings stay: they are newer, and what was kept is checked against them.
    return mine && !mine.typed ? { ...mine, readings: r.readings, review: r.review } : r;
  });
}
