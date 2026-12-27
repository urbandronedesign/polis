/**
 * PLU legal-trust core — schema + validator.
 *
 * The crown jewel of Polis. A règlement rule is shown ONLY when it can be
 * sourced. The validator enforces the contract:
 *
 *   No verbatim quote (and, for Tier B, an article reference) ⇒ `not determined`.
 *   The tool NEVER guesses. Downstream capacity/feasibility logic reads only
 *   rules that are BOTH determined and user-confirmed.
 *
 * Pure, dependency-free, unit-tested (rules.test.ts).
 */

import type { Reading } from './readings';

export type Provenance = 'confirmed' | 'undetermined' | 'assumption';
export type Tier = 'A' | 'B';

/** Every stated fact points back at its source. */
export interface Citation {
  /** Verbatim text copied from the source — never paraphrased. */
  quote: string;
  /** Article / section reference, e.g. "UA 7" or "art. R.151-2". */
  article?: string;
  /** GPU document id / partition (Tier A) or règlement doc id (Tier B). */
  documentId?: string;
  documentTitle?: string;
  url?: string;
  page?: number;
}

/** The règlement rules we extract and check (architect vocabulary). */
export type RuleKey =
  | 'ces'
  | 'emprise_max_m2'
  | 'hauteur_max_m'
  | 'niveaux_max'
  | 'recul_voie_m'
  | 'retrait_limites_m'
  | 'sdp_max_m2'
  | 'pleine_terre_pct'
  | 'stationnement_per_logement'
  | 'stationnement_per_100m2_sdp'
  | 'destinations_autorisees'
  | 'aspect_exterieur';

export type RuleValue = number | string | string[];

export interface PluRule<T extends RuleValue = RuleValue> {
  key: RuleKey;
  /** Human label in an architect's voice (e.g. "Emprise au sol (CES)"). */
  label: string;
  tier: Tier;
  /** `null` === not determined. A number/string/array === a determined value. */
  value: T | null;
  unit?: string;
  provenance: Provenance;
  citation?: Citation;
  /** True once the user has confirmed a Tier-B rule (Tier-A facts accepted on load). */
  confirmed: boolean;
  /** Confirmed by a finger, on the shared table: by the class, nobody knows who. Shown wherever the value is, for the teacher to review. */
  atTable?: boolean;
  note?: string;
  /** Kept from a passage about a sector or a special case, after the user said the parcel is in it. Shown wherever the value is. */
  special?: boolean;
  /** Typed by a person with its proof (typed.ts), never read by Polis. Said wherever the value is. */
  typed?: true;
  /** What the règlement says on this topic (values with conditions, formulas, plan…). */
  readings?: Reading[];
  /** Set when a value retained earlier is withdrawn by a better reading: said to the user, never silent. */
  review?: { value: RuleValue; article?: string; why: string };
  /** The rule as it was kept, while the official text is not at hand to look for its quote. Never used, never shown as a rule (reread.ts). */
  held?: PluRule;
}

const NUMERIC_KEYS: ReadonlySet<RuleKey> = new Set<RuleKey>([
  'ces',
  'emprise_max_m2',
  'hauteur_max_m',
  'niveaux_max',
  'recul_voie_m',
  'retrait_limites_m',
  'sdp_max_m2',
  'pleine_terre_pct',
  'stationnement_per_logement',
  'stationnement_per_100m2_sdp',
]);

/** A citation counts as sourcing only if it carries a non-empty verbatim quote. */
export function hasQuote(c: Citation | undefined): c is Citation {
  return !!c && typeof c.quote === 'string' && c.quote.trim().length > 0;
}

/**
 * Enforce the legal-trust contract on a single rule, returning a *new* rule.
 *
 *  - An `assumption` is left as-is (assumptions are economic inputs, not PLU facts).
 *  - A determined value with no verbatim quote is COERCED to `not determined`.
 *  - For Tier B, an article reference is also required (a quote with no article
 *    is not a citable règlement rule).
 *  - A determined numeric value must be a finite, non-negative number.
 *  - A rule that is `undetermined` never carries a value.
 */
export function validateRule<T extends RuleValue>(rule: PluRule<T>): PluRule<T> {
  if (rule.provenance === 'assumption') {
    return { ...rule };
  }

  const coerce = (note: string): PluRule<T> => ({
    ...rule,
    value: null,
    provenance: 'undetermined',
    confirmed: false,
    note: rule.note ? `${rule.note} · ${note}` : note,
  });

  // No value at all ⇒ not determined (drop any stray citation/confirm flag).
  if (rule.value === null || rule.value === undefined) {
    return {
      ...rule,
      value: null,
      provenance: 'undetermined',
      confirmed: false,
    };
  }

  // A stated value must be quoted.
  if (!hasQuote(rule.citation)) {
    return coerce('no verbatim source → not determined');
  }
  // Tier-B règlement rules additionally need an article reference.
  if (rule.tier === 'B' && !rule.citation?.article?.trim()) {
    return coerce('no article reference → not determined');
  }

  // Numeric sanity: finite, non-negative.
  if (NUMERIC_KEYS.has(rule.key)) {
    const n = rule.value as unknown as number;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
      return coerce('non-numeric / negative value → not determined');
    }
  }

  // Domain guards for ratios.
  if (rule.key === 'ces' || rule.key === 'pleine_terre_pct') {
    const n = rule.value as unknown as number;
    if (n > 1) {
      return coerce(`${rule.key} > 1 is out of range → not determined`);
    }
  }

  // Determined + sourced ⇒ a citable fact. The `confirmed` boolean (separate)
  // records whether the *user* has accepted it; that gates logic use.
  return {
    ...rule,
    provenance: 'confirmed',
  };
}

/** Validate a whole set, preserving order. */
export function validateRules(rules: PluRule[]): PluRule[] {
  return rules.map((r) => validateRule(r));
}

/**
 * Only these rules may feed capacity/feasibility: a determined value, a valid
 * citation, provenance `confirmed`, AND user-confirmed. Everything else is
 * excluded (never defaulted).
 */
export function isUsableForLogic(rule: PluRule): boolean {
  const v = validateRule(rule);
  return (
    v.provenance === 'confirmed' &&
    v.confirmed === true &&
    v.value !== null &&
    hasQuote(v.citation)
  );
}

/** Mark a Tier-B rule confirmed by the user (after validation). */
export function confirmRule<T extends RuleValue>(rule: PluRule<T>, atTable = false): PluRule<T> {
  const v = validateRule(rule);
  if (v.provenance !== 'confirmed') {
    // Cannot confirm an unsourced rule — it stays not determined.
    return v;
  }
  return { ...v, confirmed: true, atTable: atTable || undefined };
}

/** User explicitly marks a rule as not determined (refuses to guess). */
export function markUndetermined<T extends RuleValue>(rule: PluRule<T>): PluRule<T> {
  return {
    ...rule,
    value: null,
    provenance: 'undetermined',
    confirmed: false,
    atTable: undefined,
    special: undefined,
    held: undefined,
  };
}

/** Never a name: the table does not know who touches it. */
export const AT_TABLE = 'confirmée à la table, par la classe';

export const DISCLAIMER =
  'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel avant de vous en servir.';
