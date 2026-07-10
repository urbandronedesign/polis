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

interface GasparRisqueRow {
  libelle_risque_long?: string;
  libelle_risque?: string;
  code_nature_risque?: string;
  libelle_commune?: string;
}

/** Risks recorded for a commune (GASPAR). */
export async function risksForCommune(codeInsee: string): Promise<RisksResult> {
  return cached(`risks:${codeInsee}`, 30 * 24 * 60 * 60 * 1000, async () => {
    const out: RisksResult = { codeInsee, risks: [] };
    try {
      const url = `${GEORISQUES}/gaspar/risques?code_insee=${encodeURIComponent(codeInsee)}`;
      const res = await fetch(url);
      if (res.ok) {
        const json = (await res.json()) as { data?: GasparRisqueRow[] };
        for (const r of json.data ?? []) {
          out.commune ??= r.libelle_commune;
          const label = r.libelle_risque_long ?? r.libelle_risque;
          if (label) out.risks.push({ label, category: r.code_nature_risque });
        }
      }
    } catch {
      /* leave risks empty — reported honestly as "none retrieved" */
    }
    return out;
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
