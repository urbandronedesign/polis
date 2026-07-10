/**
 * Natural/technological risks from Géorisques (keyless official API). Reported
 * by commune (code INSEE) — flood (inondation), ground movement, seismic, clay
 * shrink-swell (RGA), etc. A section of the dossier; honest "none reported" when
 * the API returns nothing.
 */

import { cached } from './cache';

const GEORISQUES = '/api/georisques/api/v1';

export interface RiskItem {
  label: string;
  category?: string;
}

export interface RisksResult {
  codeInsee: string;
  commune?: string;
  risks: RiskItem[];
  /** RGA (retrait-gonflement des argiles) exposure level if available. */
  clayHazard?: string;
}

// Verified against the live API: each commune row nests its risks under
// `risques_detail[]`, each carrying `libelle_risque_long` + `num_risque`.
export interface GasparRiskDetail {
  libelle_risque_long?: string;
  num_risque?: string;
  zone_sismicite?: string;
}
export interface GasparCommuneRow {
  code_insee?: string;
  libelle_commune?: string;
  risques_detail?: GasparRiskDetail[];
}

/** Pure parse of the GASPAR response (deduped). Unit-tested against live shape. */
export function parseGasparRisks(
  json: { data?: GasparCommuneRow[] },
  codeInsee: string,
): RisksResult {
  const out: RisksResult = { codeInsee, risks: [] };
  const seen = new Set<string>();
  for (const row of json.data ?? []) {
    out.commune ??= row.libelle_commune;
    for (const d of row.risques_detail ?? []) {
      const label = d.libelle_risque_long;
      if (label && !seen.has(label)) {
        seen.add(label);
        out.risks.push({ label, category: d.num_risque });
      }
    }
  }
  return out;
}

/** Risks recorded for a commune (GASPAR). */
export async function risksForCommune(codeInsee: string): Promise<RisksResult> {
  return cached(`risks:${codeInsee}`, 30 * 24 * 60 * 60 * 1000, async () => {
    try {
      const url = `${GEORISQUES}/gaspar/risques?code_insee=${encodeURIComponent(codeInsee)}`;
      const res = await fetch(url);
      if (res.ok) {
        return parseGasparRisks(await res.json(), codeInsee);
      }
    } catch {
      /* leave risks empty — reported honestly as "none retrieved" */
    }
    return { codeInsee, risks: [] };
  });
}

/** Clay shrink-swell (RGA) exposure at a point, if the endpoint answers. */
export async function clayHazardAt(lon: number, lat: number): Promise<string | null> {
  try {
    const url = `${GEORISQUES}/rga?latlon=${lon},${lat}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: { exposition?: string; codeExposition?: string }[] };
    return json.data?.[0]?.exposition ?? json.data?.[0]?.codeExposition ?? null;
  } catch {
    return null;
  }
}
