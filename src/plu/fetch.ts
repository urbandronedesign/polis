/**
 * Milestone A spine — assemble the Tier-A cited facts for a parcel from the GPU.
 *
 * Everything here is a *machine-sourced cited fact*. The zoning, document and
 * approval date come straight from API Carto GPU; an empty zone + RNU commune is
 * reported honestly as "no local document (RNU)", not papered over.
 */

import {
  municipalityIsRnu,
  parcelAtPoint,
  prescriptionsAtPoint,
  servitudesAtPoint,
  zoneAtPoint,
  type ParcelFeature,
} from '../data/apicarto';
import { polygonAreaM2 } from '../data/geometry';
import type { Citation } from './rules';
import { blankRuleSet } from './catalog';
import type { DocumentType, TierAFacts } from './trust';
import type { PluRule } from './rules';

export interface ParcelDossier {
  parcel: ParcelFeature;
  /** Surface used downstream: cadastre `contenance`, geometry as a cross-check. */
  terrainAreaM2: number;
  geometryAreaM2: number;
  tierA: TierAFacts;
  /** Tier-B rule skeleton (all `not determined` until extraction + confirm). */
  rules: PluRule[];
  /** True when the rules were reused from the knowledge base (no re-extraction). */
  kbReused?: boolean;
}

function inferDocumentType(gpuStatus: string | undefined, isRnu: boolean): DocumentType {
  if (isRnu) return 'RNU';
  const s = (gpuStatus ?? '').toUpperCase();
  if (s.includes('PLUI')) return 'PLUi';
  if (s.includes('PLU')) return 'PLU';
  if (s.includes('POS')) return 'POS';
  if (s.includes('CC')) return 'CC';
  if (s.includes('PSMV')) return 'PSMV';
  return 'PLU';
}

/**
 * Look up the parcel + its Tier-A zoning facts at a map point.
 * Returns null only when no cadastre parcel exists at the point.
 */
export async function fetchParcelDossier(lon: number, lat: number): Promise<ParcelDossier | null> {
  const parcel = await parcelAtPoint(lon, lat);
  if (!parcel) return null;

  const [zone, prescriptions, servitudes] = await Promise.all([
    zoneAtPoint(lon, lat),
    prescriptionsAtPoint(lon, lat),
    servitudesAtPoint(lon, lat),
  ]);

  // No zone polygon here → check the commune's status. A commune can be RNU
  // (no local document), OR have a document (is_rnu=false) yet still return no
  // zone at this point (a real GPU coverage gap — verified on Bordeaux). We
  // report each case honestly rather than guessing a zone.
  let isRnu = false;
  let hasDocumentNoZone = false;
  if (!zone || !zone.zoneCode) {
    const rnuFlag = await municipalityIsRnu(parcel.codeInsee);
    isRnu = rnuFlag ?? false;
    hasDocumentNoZone = rnuFlag === false;
  }

  const citation: Citation = zone
    ? {
        quote: zone.zoneLabel ?? zone.zoneCode ?? 'zone urbaine',
        documentId: zone.documentId,
        documentTitle: zone.partition,
        url: zone.reglementUrl,
        article: zone.zoneCode ?? undefined,
      }
    : {
        quote: isRnu
          ? "Commune au Règlement National d'Urbanisme (aucun document local)."
          : hasDocumentNoZone
            ? 'Document d’urbanisme présent mais aucun zonage retourné à ce point (GPU incomplet) — essayez un autre point de la parcelle.'
            : 'Aucune zone GPU trouvée à ce point.',
      };

  const tierA: TierAFacts = {
    documentType: inferDocumentType(zone?.raw.gpu_status, isRnu),
    zoneCode: zone?.zoneCode ?? null,
    zoneLabel: zone?.zoneLabel,
    approvalDate: zone?.approvalDate,
    partition: zone?.partition,
    gpuDocId: zone?.documentId,
    citation,
    prescriptions,
    servitudes,
    isRnu,
  };

  const geometryAreaM2 = polygonAreaM2(parcel.geometry);

  return {
    parcel,
    terrainAreaM2: parcel.contenanceM2 || geometryAreaM2,
    geometryAreaM2,
    tierA,
    rules: blankRuleSet(),
  };
}
