/**
 * PLU knowledge-base records. The durable, versioned store of confirmed règlement
 * rules, keyed by (document, zone) so each PLU is processed once. See
 * design/plu-knowledge-base.md.
 */

import type { Choices } from './choices';
import type { PluRule } from '../plu/rules';

/** A PLU/PLUi document, identified by its GPU document id (the version boundary). */
export interface KbDocument {
  gpuDocId: string;
  partition?: string;
  type?: string; // PLU / PLUi / POS / CC / PSMV
  /** INSEE codes of communes seen under this document. */
  communes: string[];
  approvalDate?: string;
  reglementUrl?: string;
  /** Parsed full règlement text (cache — parse the PDF once per document). */
  cachedText?: string;
  /** Set only for a text taken from the GPU's own file, with its pages counted as they are now (TEXT_VERSION). */
  textVersion?: number;
  updatedAt: number;
}

/** The rule-set for one zone of one document — the reusable asset. */
export interface KbZone {
  /** `${gpuDocId}::${zoneCode}` */
  key: string;
  gpuDocId: string;
  zoneCode: string;
  libelong?: string;
  /** Snapshot of the zone's rules (confirmed + undetermined), with citations. */
  rules: PluRule[];
  confirmedCount: number;
  /** Version of the reader that produced the readings (absent = before versions). */
  readerVersion?: number;
  updatedAt: number;
}

/** Cheap parcel → zone memo, so a revisited parcel skips the API round-trip. */
export interface KbParcel {
  parcelId: string;
  gpuDocId?: string;
  zoneCode?: string;
  /** Rules the user kept on this parcel, for this document and zone (choices.ts). */
  choices?: Choices;
  updatedAt: number;
}

/** Serialised KB for export / import / backup. */
export interface KbExport {
  version: 1;
  exportedAt: number;
  documents: KbDocument[];
  zones: KbZone[];
  parcels: KbParcel[];
}
