/**
 * Cities whose own open data says more than the national sources about what the règlement leaves to its plans.
 * One entry per city, never an "if Nantes" elsewhere. (Paris came first and keeps its own path: `parisPlan`.)
 *
 * To add one: check its document on the GPU, its data at a real address, its licence, and that a browser may call it.
 */

import type { ParcelFeature } from './apicarto';
import { nantesPlan } from './nantesPlan';
import type { PlanFact } from './parisHeights';

export interface City {
  name: string;
  /** Partition of its document on the Géoportail de l'Urbanisme. */
  partition: string;
  /** INSEE codes of the communes the document covers. */
  communes: readonly string[];
  /** What is published for the parcel, cited, to check on the plan: never a rule. Throws when the service cannot answer. */
  planFacts(parcel: ParcelFeature): Promise<PlanFact[]>;
  /** The GPU's words for a prescription, put right when they mislead. */
  officialText?(text: string): string;
  /** What is known of the dates and of the reading of the document in force, and of this zone. Shown as warnings. */
  documentNotes(gpuDocId: string | undefined, idurba: string | undefined, dataDate?: string, zoneCode?: string | null): string[];
}

/** What was established about one version of the document: said for that version only. */
/** Shown for every town but Paris, and for the Marais: tests compared the reading with the document, no person did. */
export const NOT_VERIFIED = 'Lecture non vérifiée : personne n’a encore comparé les extraits de Polis au document. Vérifiez chaque extrait dans le PDF.';

const PLUM_CHECKED = {
  gpuDocId: '00d5d5935bba6df9b11602134164c02a',
  /** Set to true once a person has compared the readings with the document. */
  readingChecked: false,
  dates: 'Règlement : texte du 6 février 2026 (modification simplifiée n°4). Document du GPU daté du 3 décembre 2026 (mise à jour n°10 : annexes seulement).',
};

function plumNotes(gpuDocId: string | undefined, idurba: string | undefined, dataDate?: string, zoneCode?: string | null): string[] {
  const known = gpuDocId === PLUM_CHECKED.gpuDocId;
  const out: string[] = [];
  if (!known || !PLUM_CHECKED.readingChecked) out.push(NOT_VERIFIED);
  out.push(known ? PLUM_CHECKED.dates : 'Le document du GPU a changé depuis le dernier contrôle de Polis : date du texte à lire dans le document.');
  const doc = /_(\d{4})(\d{2})(\d{2})$/.exec(idurba ?? '');
  const data = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(dataDate ?? '');
  if (doc && data && `${data[3]}${data[2]}${data[1]}` < doc.slice(1).join('')) out.push(`Les données des plans (open data, ${dataDate}) sont plus anciennes que le document du GPU (${doc[3]}/${doc[2]}/${doc[1]}).`);
  if (/^2AU/.test(zoneCode ?? '')) out.push('Zone 2AU : inconstructible pour l’instant. Le règlement n’y admet que des travaux limités sur l’existant et les équipements liés aux réseaux ; l’ouvrir demande de modifier ou réviser le PLUm.');
  return out;
}

const NANTES = [
  '44009', '44018', '44020', '44024', '44026', '44035', '44047', '44074', '44094', '44101', '44109', '44114',
  '44120', '44143', '44150', '44162', '44166', '44171', '44172', '44190', '44194', '44198', '44204', '44215',
] as const;

export const CITIES: readonly City[] = [
  {
    name: 'Nantes Métropole',
    partition: 'DU_244400404',
    communes: NANTES,
    planFacts: nantesPlan,
    documentNotes: plumNotes,
    officialText: (t) => t.replace(/^hauteur de référence \((<[^)]+)\)/i, 'hauteur maximale hors tout « $1 » (m), avec une hauteur de référence (moyenne) à lire au plan'),
  },
];

export const cityOf = (codeInsee: string): City | undefined => CITIES.find((c) => c.communes.includes(codeInsee));

/**
 * The only towns where Polis offers a figure, a formula or "non réglementé" from the règlement. Everywhere else it shows the
 * articles, to be read (src/plu/unchecked.ts).
 *
 * To add a town: compare line by line, with the PDF open, every figure offered in every one of its zones (value, sector,
 * condition, article, page), correct the reader, add a test on whole pages, then add it here and raise READER_VERSION.
 * The faults already known, town by town, are in design/plu-knowledge-base.md. A test that passes elsewhere is no check.
 */
export const CHECKED_TOWNS: readonly { name: string; communes: readonly string[] }[] = [
  // The GPU and the cadastre give 75056; a source may give the arrondissement.
  { name: 'Paris', communes: ['75056', ...Array.from({ length: 20 }, (_, i) => String(75101 + i))] },
  { name: 'Nantes Métropole', communes: NANTES },
];

export const isCheckedTown = (codeInsee: string): boolean => CHECKED_TOWNS.some((t) => t.communes.includes(codeInsee));
