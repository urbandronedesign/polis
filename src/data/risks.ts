/**
 * Natural/technological risks from Géorisques (keyless official API). Reported
 * by commune (code INSEE) — flood (inondation), ground movement, seismic, clay
 * shrink-swell (RGA), etc. The service closes on some days and then answers with
 * a web page: that throws here, and is never cached or shown as "no risk".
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
  /** The clay service did not answer: unknown, not "none". */
  clayUnavailable?: boolean;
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

async function getData<T>(url: string): Promise<{ data: T[] }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Géorisques HTTP ${res.status}`);
  const json = (await res.json()) as { data?: T[] }; // throws on the closure page (HTML)
  if (!Array.isArray(json?.data)) throw new Error('Géorisques : réponse sans données');
  return { data: json.data };
}

/** Risks recorded for a commune (GASPAR). Throws when the service cannot answer. */
export async function risksForCommune(codeInsee: string): Promise<RisksResult> {
  // "risks2": entries written before failures were excluded are ignored.
  return cached(`risks2:${codeInsee}`, 30 * 24 * 60 * 60 * 1000, async () =>
    parseGasparRisks(await getData<GasparCommuneRow>(`${GEORISQUES}/gaspar/risques?code_insee=${encodeURIComponent(codeInsee)}`), codeInsee));
}

/** Clay shrink-swell (RGA) exposure at a point; null = no exposure listed. Throws when unavailable. */
export async function clayHazardAt(lon: number, lat: number): Promise<string | null> {
  const { data } = await getData<{ exposition?: string; codeExposition?: string }>(`${GEORISQUES}/rga?latlon=${lon},${lat}`);
  return data[0]?.exposition ?? data[0]?.codeExposition ?? null;
}
