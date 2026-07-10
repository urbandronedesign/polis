/**
 * Rough regulatory capacity — mirrors polis_feasibility/capacity.py so the app
 * can flag "brief GFA vs PLU envelope" instantly, using ONLY confirmed rules.
 *
 *   footprint = emprise_max ?? (ces × terrain)          [undetermined → null]
 *   n_levels  = niveaux_max ?? floor(hauteur / ftf)     [undetermined → null]
 *   sdp_max   = footprint × n_levels × gabarit          [capped by PLU sdp_max]
 *   program_fit = target_gfa / sdp_max                  (feasible iff ≤ 1)
 *
 * Pure + unit-tested; the full economic bilan is the Python engine (config
 * exported via feasibilityConfig.ts). Clearly labelled INDICATIVE.
 */

import type { FeasibilityPluRules } from '../plu/trust';

export type RoughVerdict = 'fits' | 'tight' | 'infeasible' | 'indeterminate';

export interface RoughCapacity {
  footprintM2: number | null;
  nLevels: number | null;
  sdpMaxM2: number | null;
  programFit: number | null;
  verdict: RoughVerdict;
  /** Dimensions we could not determine from confirmed rules (excluded, not guessed). */
  missing: string[];
}

export interface RoughInputs {
  rules: FeasibilityPluRules;
  terrainAreaM2: number;
  targetGfaM2: number | null;
  floorToFloorM?: number;
  gabaritFactor?: number;
  /** GFA over-envelope tolerance for the "tight" band (default 10%). */
  tightBand?: number;
}

export function roughCapacity(input: RoughInputs): RoughCapacity {
  const { rules, terrainAreaM2, targetGfaM2 } = input;
  const ftf = input.floorToFloorM ?? 3.0;
  const gabarit = input.gabaritFactor ?? 1.0;
  const tightBand = input.tightBand ?? 0.1;
  const missing: string[] = [];

  // Footprint
  let footprint: number | null = null;
  if (rules.emprise_max_m2 != null) footprint = rules.emprise_max_m2;
  else if (rules.ces != null) footprint = rules.ces * terrainAreaM2;
  else missing.push('emprise au sol (CES)');

  // Levels
  let nLevels: number | null = null;
  if (rules.niveaux_max != null) nLevels = Math.floor(rules.niveaux_max);
  else if (rules.hauteur_max_m != null) nLevels = Math.floor(rules.hauteur_max_m / ftf);
  else missing.push('hauteur / niveaux');

  // SdP max
  let sdpMax: number | null = null;
  if (footprint != null && nLevels != null) {
    sdpMax = footprint * nLevels * gabarit;
    if (rules.sdp_max_m2 != null && rules.sdp_max_m2 < sdpMax) sdpMax = rules.sdp_max_m2;
  }

  // Program fit + verdict
  let programFit: number | null = null;
  let verdict: RoughVerdict = 'indeterminate';
  if (sdpMax != null && sdpMax > 0 && targetGfaM2 != null && targetGfaM2 > 0) {
    programFit = targetGfaM2 / sdpMax;
    if (programFit <= 1) verdict = 'fits';
    else if (programFit <= 1 + tightBand) verdict = 'tight';
    else verdict = 'infeasible';
  }
  if (targetGfaM2 == null || targetGfaM2 <= 0) missing.push('SdP cible (brief)');

  return {
    footprintM2: footprint == null ? null : Math.round(footprint * 100) / 100,
    nLevels,
    sdpMaxM2: sdpMax == null ? null : Math.round(sdpMax * 100) / 100,
    programFit: programFit == null ? null : Math.round(programFit * 1000) / 1000,
    verdict,
    missing,
  };
}
