/**
 * What the reader kept, parcel by parcel. The règlement of a zone is read once and shared; the choice
 * of a value is not: it depends on the sector, the street, the special case of one parcel. Pure.
 */

import { markUndetermined, type PluRule, type RuleKey } from '../plu/rules';

/** The rules kept for one parcel, under the document and zone they were kept for. */
export type Choices = Partial<Record<RuleKey, PluRule>>;

const bare = ({ readings: _, ...rule }: PluRule): PluRule => rule;

/** The parcel's own confirmed rules, to be stored with the parcel. */
export function choicesOf(rules: PluRule[]): Choices {
  return Object.fromEntries(rules.filter((r) => r.tier === 'B' && r.confirmed && r.value !== null).map((r) => [r.key, bare(r)]));
}

/** What another parcel of the zone may start from: values to be confirmed again, and no special case. */
export function forZone(rules: PluRule[]): PluRule[] {
  return rules.map((r) => {
    if (r.tier !== 'B' || r.value === null) return r;
    if (r.special) return { ...markUndetermined(r), special: undefined, note: undefined, citation: undefined };
    return r.confirmed ? { ...r, confirmed: false, atTable: undefined } : r;
  });
}

/** A parcel opened again: the zone's rules, with the choices made on this very parcel. */
export function withChoices(zone: PluRule[], own: Choices | undefined): PluRule[] {
  return forZone(zone).map((r) => {
    const mine = own?.[r.key];
    // The zone's readings stay: they are newer, and what was kept is checked against them.
    return mine ? { ...mine, readings: r.readings, review: r.review } : r;
  });
}
