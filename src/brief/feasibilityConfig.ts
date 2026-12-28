/**
 * Build a ready-to-run `polis_feasibility` CLI config from the confirmed PLU
 * rules + the brief. This is the bridge to the Python economic engine: the
 * browser can't run Python, so it exports the JSON the CLI consumes
 * (`python -m polis_feasibility.cli config.json`).
 *
 * Only confirmed rules enter `plu` (via toFeasibilityPluRules upstream); costs
 * and market are French-default placeholders the user tunes. Pure + tested.
 */

import { typedMark } from '../plu/typed';
import type { PluRule } from '../plu/rules';
import type { FeasibilityPluRules } from '../plu/trust';
import type { Brief, BriefUse } from './brief';

export type EngineMode = 'sale' | 'investment';

const USE_TO_PRODUCT: Record<BriefUse, string> = {
  residential_sale: 'residential_sale',
  residential_rent: 'residential_rent',
  office: 'office',
  retail: 'retail',
  mixed: 'residential_sale',
};

export function engineMode(use: BriefUse): EngineMode {
  return use === 'residential_sale' || use === 'mixed' ? 'sale' : 'investment';
}

export interface FeasibilityConfig {
  mode: EngineMode;
  parking_type: string;
  parcel: { terrain_area_m2: number };
  plu: FeasibilityPluRules;
  /** Which values of `plu` a person typed, with their proof. The engine does not read it: it is for whoever opens the file. */
  plu_saisies?: { regle: string; origine: string; article?: string; page?: number; citation?: string; document?: string; a_verifier?: string }[];
  program: {
    floor_to_floor_m: number;
    products: {
      product_type: string;
      target_sdp_m2: number;
      avg_unit_shab_m2?: number;
      shab_efficiency: number;
    }[];
  };
  costs: Record<string, unknown>;
  market: Record<string, unknown>;
  finance: Record<string, unknown>;
}

/** Assemble the config. `target_sdp_m2` falls back to 0 when the brief is blank. */
export function buildFeasibilityConfig(
  rules: FeasibilityPluRules,
  brief: Brief,
  terrainAreaM2: number,
  all: PluRule[] = [],
): FeasibilityConfig {
  const use = brief.use || 'residential_sale';
  const product = USE_TO_PRODUCT[use];
  const mode = engineMode(use);

  // The engine has no setback inputs yet, and its product codes are not French
  // destinations: passing these confirmed rules would crash it. They stay in the dossier.
  const { recul_voie_m: _r, retrait_limites_m: _l, destinations_autorisees: _d, ...plu } = rules;

  const typed = all.filter((r) => r.typed && r.key in plu).map((r) => ({
    regle: r.key, origine: typedMark(r), article: r.citation?.article, page: r.citation?.page, citation: r.citation?.quote, document: r.citation?.url, ...(r.note ? { a_verifier: r.note } : {}) }));

  return {
    mode,
    parking_type: 'sous_sol',
    parcel: { terrain_area_m2: terrainAreaM2 },
    plu,
    ...(typed.length ? { plu_saisies: typed } : {}),
    program: {
      floor_to_floor_m: 3.0,
      products: [
        {
          product_type: product,
          target_sdp_m2: brief.targetGfaM2 ?? 0,
          ...(brief.avgUnitShabM2 ? { avg_unit_shab_m2: brief.avgUnitShabM2 } : {}),
          shab_efficiency: 0.9,
        },
      ],
    },
    // French-default placeholders — EDIT with real benchmarks (FFB/Batiprix, DVF).
    costs: {
      cost_per_m2_by_product: { [product]: 1800 },
      parking_cost_sous_sol: 25000,
      vrd_cost: 0,
      moe_pct: 0.12,
      bureau_controle_pct: 0.01,
      assurance_do_pct: 0.015,
      autres_fees_pct: 0.005,
      contingency_pct: 0.05,
      ta_valeur_forfaitaire_m2: 930,
      ta_taux_commune: 0.03,
      ta_taux_departement: 0.025,
      ta_forfait_parking: 3000,
    },
    market:
      mode === 'sale'
        ? { sale_price_per_m2_by_product: { [product]: 4500 }, parking_sale_price: 15000, tva_rate: 0.2 }
        : { rent_per_m2_yr_by_product: { [product]: 200 }, cap_rate: 0.045, tva_rate: 0.2 },
    finance: {
      land_price_asking: brief.landPriceEur ?? 0,
      debt_ratio: 1.0,
      interest_rate: 0.06,
      duration_months: brief.timelineMonths ?? 24,
      commercialisation_pct: 0.04,
      target_margin_pct: 0.1,
      hurdle_irr: 0.12,
      required_yield_on_cost: 0.06,
    },
  };
}
