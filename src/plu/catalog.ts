/**
 * The catalog of règlement rules Polis tries to extract (Tier B), in the order
 * they appear in the confirm gate. Each starts life as `not determined` — a
 * value only ever arrives with a verbatim citation, or it stays undetermined.
 */

import type { PluRule, RuleKey } from './rules';

export interface RuleSpec {
  key: RuleKey;
  label: string;
  unit?: string;
  /** French règlement keywords that hint where the rule lives (for extraction). */
  hints: string[];
}

export const RULE_CATALOG: RuleSpec[] = [
  { key: 'ces', label: 'Emprise au sol (CES)', unit: '', hints: ['emprise au sol', 'CES', 'coefficient'] },
  { key: 'emprise_max_m2', label: 'Emprise au sol max', unit: 'm²', hints: ['emprise', 'm²'] },
  { key: 'hauteur_max_m', label: 'Hauteur maximale', unit: 'm', hints: ['hauteur', 'mètres', 'égout', 'faîtage'] },
  { key: 'niveaux_max', label: 'Nombre de niveaux (R+n)', unit: 'niveaux', hints: ['niveaux', 'étages', 'R+'] },
  { key: 'recul_voie_m', label: 'Recul / voie', unit: 'm', hints: ['recul', 'voie', 'alignement', 'implantation'] },
  { key: 'retrait_limites_m', label: 'Retrait / limites séparatives', unit: 'm', hints: ['retrait', 'limites séparatives', 'prospect'] },
  { key: 'sdp_max_m2', label: 'Surface de plancher max', unit: 'm²', hints: ['surface de plancher', 'SdP', 'densité'] },
  { key: 'pleine_terre_pct', label: 'Pleine terre / espaces verts', unit: '%', hints: ['pleine terre', 'espaces verts', 'biotope', 'végétalisé'] },
  { key: 'stationnement_per_logement', label: 'Stationnement / logement', unit: 'places/log', hints: ['stationnement', 'places', 'logement'] },
  { key: 'stationnement_per_100m2_sdp', label: 'Stationnement / 100 m² SdP', unit: 'places/100 m²', hints: ['stationnement', '100 m²', 'surface de plancher'] },
  { key: 'destinations_autorisees', label: 'Destinations autorisées', hints: ['destinations', 'autorisées', 'interdites', 'usage'] },
  { key: 'aspect_exterieur', label: 'Aspect extérieur', hints: ['aspect', 'toiture', 'façade', 'matériaux'] },
];

/** A fresh rule set, everything `not determined` (the honest default). */
export function blankRuleSet(): PluRule[] {
  return RULE_CATALOG.map((spec) => ({
    key: spec.key,
    label: spec.label,
    tier: 'B' as const,
    value: null,
    unit: spec.unit,
    provenance: 'undetermined' as const,
    confirmed: false,
  }));
}
