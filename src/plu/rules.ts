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

const PLACE = /(?:au[-\s]del[àa]\s+d|[àa]\s+l['’]int[ée]rieur\s+d|en\s+dehors\s+d|en\s+(?:bordure|fond|limite|c(?:œ|oe)ur)\s+d|dans\s+(?:la|une|les)\s+(?:bande|marge|profondeur)|sur\s+une\s+profondeur|(?:sur|pour)\s+les\s+terrains)[^,.;:()]{3,140}/gi;
const EXCEPTION = /(?:sauf|toutefois|except[ée]|hormis|[àa]\s+l['’]exception|par\s+d[ée]rogation)[^.;]*$/i;
/** The sentence of the figure, in the passage on one line. */
function sentenceOf(quote: string, value: number) {
  const text = quote.replace(/\*/g, '').replace(/\s+/g, ' ');
  const figures = [value, Math.round(value * 1e4) / 100].map((v) => String(v).replace('.', '[.,]')).join('|');
  const at = text.search(new RegExp(`(?<![\\d.,])(?:${figures})(?![.,]?\\d)\\s*(?:m\\b|m[èe]tres?|%)`, 'i'));
  if (at < 0) return null;
  const from = Math.max(text.lastIndexOf('. ', at) + 1, text.lastIndexOf(';', at) + 1);
  const stop = text.slice(at).search(/\.(?:\s|$)|;/);
  return { text, at, from, sentence: text.slice(from, stop < 0 ? undefined : at + stop) };
}
/**
 * The words of the passage that say where on the parcel a value holds ("Au-delà de la bande de constructibilité principale"),
 * copied, or null. Looked for in the sentence of the figure only. Null does not mean "everywhere": the passage stays to be read.
 */
export function placeSaid(quote: string, value: RuleValue | null): string | null {
  if (typeof value !== 'number') return null;
  const read = sentenceOf(quote, value);
  if (!read) return null;
  const { at, from, sentence } = read;
  // "…principale Au-delà de…": a title runs into its sentence once the lines are joined. The nearest words before the figure win.
  const found = [...sentence.matchAll(PLACE)].flatMap((m) => {
    const last = Math.max(0, ...[...m[0].matchAll(/\s(?=Au[-\s]del|En\s|Dans\s|Sur\s|Pour\s)/g)].map((x) => x.index + 1));
    return EXCEPTION.test(sentence.slice(0, m.index)) ? [] : [{ at: from + m.index + last, words: m[0].slice(last).trim() }];
  });
  return (found.filter((f) => f.at < at).pop() ?? found[0])?.words ?? null;
}
const WHEN = /(?<!\p{L})(?:lorsqu(?:e\s|['’])|en\s+cas\s+d|si\s+(?:l|un|c|s|d))[^,.;:]{3,260}/giu;
/** "4° Façades ne comportant pas de baie Les façades…": a title that names a case, up to the sentence it runs into. */
const CASE_TITLE = /^\d{1,2}°\s*((?:Façades?|Terrains?|Constructions?|Bâtiments?|Parties?)\s.{4,160}?)(?=\s[A-ZÀ-Ý][a-zà-ÿ’']*\s|\s*$)/u;
/**
 * Every condition printed with the value, copied: the title that names the case, "Lorsqu’une façade comporte…", the place.
 * An empty list does not mean "everywhere": the passage stays to be read.
 */
export function caseSaid(quote: string, value: RuleValue | null, scope?: string): string[] {
  if (typeof value !== 'number') return [];
  const place = placeSaid(quote, value);
  const { text, at, from, sentence } = sentenceOf(quote, value) ?? {};
  const when = text === undefined ? [] : [...sentence!.matchAll(WHEN)].map((m) => ({ at: from! + m.index, words: m[0].trim(), except: EXCEPTION.test(sentence!.slice(0, m.index)) }));
  const before = when.filter((w) => w.at < at!);
  // "15 m, sauf lorsque…" is an exception; "Toutefois, lorsque…, 15 m" is a condition.
  const said = before.length ? before : when.filter((w) => !w.except).slice(0, 1);
  const title = CASE_TITLE.exec((scope ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim())?.[1];
  const all = [title, ...said.map((w) => w.words), place].filter((x): x is string => !!x);
  return all.filter((x, i) => !all.some((y, j) => j !== i && y.includes(x) && (y.length > x.length || j < i)));
}
/** The words that follow a value: ", seulement : « … » et « … »". */
export const caseText = (said: string[]): string => (said.length ? `, seulement : ${said.map((x) => `« ${x} »`).join(' et ')}` : '');
/** Printed right after a kept value: 15 m alone would be read as the height of the whole parcel. */
export const onlyWhere = (rule: Pick<PluRule, 'typed' | 'confirmed' | 'citation' | 'value' | 'note'>): string =>
  (rule.confirmed && !rule.typed && rule.citation ? caseText(caseSaid(rule.citation.quote, rule.value, rule.note)) : '');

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
