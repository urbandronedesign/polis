/**
 * Trust bridge — turns *confirmed* PLU rules into inputs the feasibility engine
 * accepts, and models the machine-sourced Tier-A facts (GPU zoning/document).
 *
 * Hard rule: `toFeasibilityPluRules` emits ONLY user-confirmed, determined rules.
 * An undetermined rule is simply absent from the payload — never defaulted — so
 * the Python engine leaves that dimension undetermined (e.g. sdp_max = 0).
 */

import type { PlanFact } from '../data/parisHeights';
import { isUsableForLogic, type Citation, type PluRule, type RuleKey } from './rules';

/** Regulatory document kind as returned by API Carto GPU. */
export type DocumentType = 'PLU' | 'PLUi' | 'POS' | 'CC' | 'PSMV' | 'RNU';

/** Tier-A cited facts: the applicable document + zone, straight from the GPU. */
export interface TierAFacts {
  documentType: DocumentType;
  /** e.g. "UA", "AUc", "N" — null when RNU / no document. */
  zoneCode: string | null;
  zoneLabel?: string;
  /** ISO date of the approved document, when known. */
  approvalDate?: string;
  partition?: string;
  /** GPU document id — the KB version boundary (changes on PLU revision). */
  gpuDocId?: string;
  citation: Citation;
  /** Prescriptions surfaciques/linéaires and SUP touching the parcel. */
  prescriptions: string[];
  /** Prescriptions whose official type is the subject of a rule. Quoted as published, never read as a value. */
  planRules?: PlanRule[];
  servitudes: string[];
  /** True when the parcel is governed by the Règlement National d'Urbanisme. */
  isRnu: boolean;
}

export interface PlanRule {
  key: RuleKey;
  text: string;
  /** `text` is a sentence of Polis about published data, with its own quotes: not the words of the plan. */
  said?: true;
}

/** CNIG types with a rule of the same subject. 11 (implantation), 40 and 42 mix several subjects, and 15 (recul / retrait) does not say whether from the street or the neighbours: left in the list only. */
const PLAN_RULES: Record<string, RuleKey> = { '38': 'ces', '39': 'hauteur_max_m', '41': 'aspect_exterieur', '44': 'stationnement_per_logement' };

export const planRulesOf = (typed: { type: string; text: string }[] = []): PlanRule[] =>
  typed.flatMap(({ type, text }) => (PLAN_RULES[type] && !/en limite de parcelle$/.test(text) ? [{ key: PLAN_RULES[type], text }] : []));

/** Heights the GPU lists for a parcel (CNIG type 39). */
export const HEIGHT_TYPE = '39';
/**
 * The GPU's texts, then what the city's own data say of the same rules. Where the city says the heights (`own`), those of the
 * GPU are left out: it answers for the exact outline of the parcel and misses a street line drawn a few centimetres off
 * (44109 MR 0019: R+3+C on the street, the GPU gives R+1+C alone). `facts` null: the city did not answer, and that is said.
 */
export function besideRules(gpu: PlanRule[] = [], facts: PlanFact[] | null | undefined, own = false): PlanRule[] {
  const said = (facts ?? []).flatMap((f) => (f.beside ?? []).map((key) => ({ key, text: `${f.label} : ${f.value}`, said: true as const })));
  if (!own) return [...gpu, ...said];
  const lost = facts ? [] : (['hauteur_max_m', 'niveaux_max'] as const).map((key) => ({ key, text: 'Hauteurs au plan : non récupérées', said: true as const }));
  return [...gpu.filter((r) => r.key !== 'hauteur_max_m'), ...said, ...lost];
}

/** Subset of RuleKey the Python engine consumes directly. */
const ENGINE_KEYS: ReadonlySet<RuleKey> = new Set<RuleKey>([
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
  'destinations_autorisees',
]);

/** Shape matching `polis_feasibility` PluRules (only confirmed keys included). */
export interface FeasibilityPluRules {
  ces?: number;
  emprise_max_m2?: number;
  hauteur_max_m?: number;
  niveaux_max?: number;
  recul_voie_m?: number;
  retrait_limites_m?: number;
  sdp_max_m2?: number;
  pleine_terre_pct?: number;
  stationnement_per_logement?: number;
  stationnement_per_100m2_sdp?: number;
  destinations_autorisees?: string[];
}

/**
 * Build the feasibility PluRules payload from a rule set. Every included field
 * is user-confirmed and sourced; undetermined rules are omitted entirely.
 */
export function toFeasibilityPluRules(rules: PluRule[]): FeasibilityPluRules {
  const out: FeasibilityPluRules = {};
  for (const rule of rules) {
    if (!ENGINE_KEYS.has(rule.key)) continue;
    if (!isUsableForLogic(rule)) continue; // excludes undetermined + unconfirmed
    (out as Record<string, unknown>)[rule.key] = rule.value;
  }
  return out;
}

/** Count how many extractable rules still await confirmation (for the gate UI). */
export function pendingConfirmations(rules: PluRule[]): number {
  return rules.filter(
    (r) => r.tier === 'B' && r.provenance === 'confirmed' && !r.confirmed,
  ).length;
}

/** Rules the tool could not source — surfaced honestly, not hidden. */
export function undeterminedRules(rules: PluRule[]): PluRule[] {
  return rules.filter((r) => r.provenance === 'undetermined');
}
