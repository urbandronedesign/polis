/**
 * Milestone A spine — assemble the Tier-A cited facts for a parcel from the GPU.
 *
 * Everything here is a *machine-sourced cited fact*. The zoning, document and
 * approval date come straight from API Carto GPU; an empty zone + RNU commune is
 * reported honestly as "no local document (RNU)", not papered over.
 */

import {
  documentsForParcel,
  formatShare,
  municipalityIsRnu,
  parcelAtPoint,
  prescriptionsForParcel,
  servitudesForParcel,
  zonesForParcel,
  type GpuDocument,
  type GpuZone,
  type LayerFacts,
  type ParcelFeature,
} from '../data/apicarto';
import { polygonAreaM2 } from '../data/geometry';
import { cityOf, NOT_VERIFIED } from '../data/cities';
import type { Definition } from './definitions';
import { isUnreadPsmv } from './psmv';
import { parisPlan, withoutTwins, type ParisPlan, type PlanFact } from '../data/parisHeights';
import type { Citation } from './rules';
import { blankRuleSet } from './catalog';
import type { DocumentType, TierAFacts } from './trust';
import { besideRules, HEIGHT_TYPE, planRulesOf } from './trust';
import type { PluRule } from './rules';
import type { TypedState } from './typed';

/** Where the GPU stores the document's written file (see `reglementFromGpu`). */
export interface ReglementFile {
  partition: string;
  nomfic: string;
}

export interface ParcelDossier {
  parcel: ParcelFeature;
  /** Surface used downstream: cadastre `contenance`, geometry as a cross-check. */
  terrainAreaM2: number;
  geometryAreaM2: number;
  tierA: TierAFacts;
  /** Every zone meeting the parcel, the one in `tierA` first. */
  zones?: GpuZone[];
  /** What the architect must know before relying on `tierA` (straddled zones, failed checks…). */
  warnings?: string[];
  /** What the city publishes from its graphic documents (Paris, Nantes) — cited, to check on the plan. */
  planFacts?: PlanFact[];
  /** Paris only: plan data behind the formulas and the volume workshop. */
  paris?: ParisPlan;
  /** Street width P measured by the user, in metres (never looked up). */
  streetWidthM?: number;
  /** Paris only: key definitions quoted from the general provisions. */
  definitions?: Definition[];
  reglementFile?: ReglementFile;
  /** Tier-B rule skeleton (all `not determined` until extraction + confirm). */
  rules: PluRule[];
  /** What a person typed on this parcel (typed.ts). Read the rules through `rulesOf`, which lays them over `rules`. */
  typed?: TypedState[];
  /** True when the rules were reused from the knowledge base (no re-extraction). */
  kbReused?: boolean;
  /** Version of the reader behind `rules`' readings (see READER_VERSION). */
  readerVersion?: number;
}

const DOCUMENT_TYPES: Record<string, DocumentType> = {
  PLU: 'PLU',
  PLUI: 'PLUi',
  POS: 'POS',
  CC: 'CC',
  PSMV: 'PSMV',
};

// Shown as is by the UI and the dossier. `DocumentType` has no member for it yet.
const UNKNOWN_TYPE = 'type de document non déterminé' as DocumentType;

/** Document type as the GPU states it (du_type, else the type inside idurba). Never assumed. */
export function documentTypeOf(
  zone: GpuZone | undefined,
  documents: GpuDocument[],
  isRnu: boolean,
): DocumentType {
  if (isRnu) return 'RNU';
  const stated = zone
    ? (documents.find((d) => d.id === zone.documentId)?.type ?? zone.raw.idurba?.split('_')[1])
    : documents.length === 1
      ? documents[0].type
      : undefined;
  return DOCUMENT_TYPES[(stated ?? '').toUpperCase()] ?? UNKNOWN_TYPE;
}

/** A layer that could not be read must show in the list, not look like "none". */
function withFailures(facts: LayerFacts): string[] {
  return facts.failed.length
    ? [...facts.items, `⚠ non vérifiées : ${facts.failed.join(', ')} (API Carto indisponible)`]
    : facts.items;
}

function zoneWarnings(zones: GpuZone[]): string[] {
  // The same zone can stand in two versions of the document.
  const real = zones.filter((z, i) => !z.limitOnly && zones.findIndex((y) => !y.limitOnly && y.zoneCode === z.zoneCode) === i);
  const out: string[] = [];
  if (real.length > 1) {
    const list = real.map((z) => `${z.zoneCode ?? '?'} (${formatShare(z.share)})`).join(', ');
    out.push(
      `Parcelle à cheval sur ${real.length} zones : ${list}. Chaque zone a ses propres règles ; ` +
        `seule la zone ${real[0].zoneCode ?? '?'} est retenue ici.`,
    );
  }
  const covered = real.reduce((sum, z) => sum + z.share, 0);
  if (real.length && covered < 0.95) {
    out.push(`${formatShare(1 - covered)} de la parcelle n’a aucun zonage dans le GPU.`);
  }
  return out;
}

/**
 * Look up the parcel + its Tier-A zoning facts at a map point.
 * Returns null only when no cadastre parcel exists at the point; throws when the
 * cadastre or the zoning cannot be read.
 */
export async function fetchParcelDossier(lon: number, lat: number): Promise<ParcelDossier | null> {
  const parcel = await parcelAtPoint(lon, lat);
  if (!parcel) return null;

  const warnings: string[] = [];
  // Together: none of them needs the answer of another.
  const [zones, documents, prescriptions, servitudes] = await Promise.all([
    zonesForParcel(parcel, lon, lat),
    documentsForParcel(parcel).catch((): GpuDocument[] => []),
    prescriptionsForParcel(parcel),
    servitudesForParcel(parcel),
  ]);

  // A zone that merely touches the parcel's limit never governs it.
  const zone = zones.find((z) => !z.limitOnly);

  // No zone polygon here → check the commune's status. A commune can be RNU
  // (no local document), OR have a document (is_rnu=false) yet still return no
  // zone at this point (a real GPU coverage gap — verified on Bordeaux). We
  // report each case honestly rather than guessing a zone.
  let rnuFlag: boolean | null = null;
  let rnuUnchecked = false;
  if (!zone) {
    try {
      rnuFlag = await municipalityIsRnu(parcel.codeInsee);
    } catch {
      rnuUnchecked = true;
      warnings.push('Statut RNU de la commune non vérifié (API Carto indisponible).');
    }
  }
  const isRnu = rnuFlag === true;
  const documentType = documentTypeOf(zone, documents, isRnu);

  if (parcel.distanceM !== undefined) {
    warnings.push(
      parcel.distanceM < 0.5
        ? 'Le point tombe sur la limite de la parcelle : parcelle la plus proche retenue. Vérifiez la référence cadastrale.'
        : 'Le point est hors parcelle (voie publique) : parcelle la plus proche retenue, à ' +
          `${parcel.distanceM.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m. Vérifiez la référence cadastrale.`,
    );
  }
  warnings.push(...zoneWarnings(zones));
  if (documentType === 'CC') {
    warnings.push(
      'Carte communale : elle délimite les secteurs constructibles mais n’a pas de règlement écrit (le RNU s’applique).',
    );
  }

  const citation: Citation = zone
    ? {
        quote: zone.zoneLabel ?? zone.zoneCode ?? 'zone sans libellé',
        documentId: zone.documentId,
        documentTitle: zone.partition,
        url: zone.reglementUrl,
        article: zone.zoneCode ?? undefined,
      }
    : {
        quote: isRnu
          ? "Commune au Règlement National d'Urbanisme (aucun document local)."
          : rnuFlag === false
            ? 'Document d’urbanisme présent mais aucun zonage retourné sur cette parcelle (GPU incomplet).'
            : rnuUnchecked
              ? 'Aucune zone GPU sur cette parcelle ; statut RNU non vérifié (API Carto indisponible).'
              : 'Aucune zone GPU trouvée sur cette parcelle.',
      };

  const tierA: TierAFacts = {
    documentType,
    zoneCode: zone?.zoneCode ?? null,
    zoneLabel: zone?.zoneLabel,
    approvalDate: zone?.approvalDate,
    partition: zone?.partition,
    gpuDocId: zone?.documentId,
    citation,
    prescriptions: withFailures(prescriptions),
    planRules: planRulesOf(prescriptions.typed),
    servitudes: withFailures(servitudes),
    isRnu,
  };

  let paris: ParisPlan | undefined;
  try {
    if (documentType !== 'PSMV') paris = (await parisPlan(parcel)) ?? undefined;
    else if (parcel.codeInsee.startsWith('75')) {
      warnings.push('Site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV) : hauteurs, filets et protections sont sur les plans du PSMV, que Polis ne lit pas.');
    }
    if (paris) tierA.planRules = besideRules(withoutTwins(tierA.planRules, paris.facts), paris.facts);
  } catch {
    warnings.push('Plafond des hauteurs, filets et secteurs non vérifiés (open data de la Ville de Paris indisponible).');
  }

  // Another city with its own data (src/data/cities.ts): only where its own document applies.
  const city = cityOf(parcel.codeInsee);
  let cityFacts: PlanFact[] | undefined;
  if (city && zone?.partition === city.partition) {
    try {
      cityFacts = await city.planFacts(parcel);
    } catch {
      warnings.push(`Hauteurs, reculs dessinés, normes de stationnement et feuilles des plans non vérifiées (open data de ${city.name} indisponible).`);
    }
    // Its heights are in the city's facts, the street line included: the GPU's list would give the block alone.
    const heights = new Set((prescriptions.typed ?? []).filter((x) => x.type === HEIGHT_TYPE).map((x) => x.text));
    tierA.prescriptions = [...tierA.prescriptions.filter((x) => !heights.has(x)), ...(cityFacts ? [] : ['⚠ hauteurs au plan : non récupérées'])];
    const fix = city.officialText;
    if (fix) {
      tierA.prescriptions = tierA.prescriptions.map(fix);
      tierA.planRules = tierA.planRules?.map((r) => ({ ...r, text: fix(r.text) }));
    }
    tierA.planRules = besideRules(tierA.planRules, cityFacts ?? null, true);
    const dataDate = cityFacts?.map((f) => /données du (\d{2}\/\d{2}\/\d{4})/.exec(f.source)?.[1]).find(Boolean);
    warnings.unshift(...city.documentNotes(zone.documentId, zone.raw.idurba, dataDate, zone.zoneCode));
  } else if (city && documentType === 'PSMV') {
    warnings.push(`Site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV) : ses règles sont dans son propre règlement et sur ses plans, que Polis ne lit pas. Le règlement du PLUm de ${city.name} ne s’applique pas ici.`);
  }

  // Said in every town but Paris, and in the Marais (a PSMV), wherever a règlement can be read.
  const written = !!zone && !isRnu && documentType !== 'CC';
  const unread = isUnreadPsmv({ parcel, tierA });
  if (written && !unread && (documentType === 'PSMV' || !parcel.codeInsee.startsWith('75')) && !warnings.includes(NOT_VERIFIED)) warnings.unshift(NOT_VERIFIED);

  const geometryAreaM2 = polygonAreaM2(parcel.geometry);
  const { partition, nomfic } = zone?.raw ?? {};

  return {
    parcel,
    terrainAreaM2: parcel.contenanceM2 || geometryAreaM2,
    geometryAreaM2,
    tierA,
    zones,
    warnings,
    planFacts: paris?.facts ?? cityFacts,
    paris,
    // A carte communale only has a "rapport de présentation": nothing to extract.
    reglementFile: partition && nomfic && documentType !== 'CC' ? { partition, nomfic } : undefined,
    rules: blankRuleSet(),
  };
}
