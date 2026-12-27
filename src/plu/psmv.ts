/**
 * A site patrimonial (PSMV) has its own règlement and its own plans; the PLU's do not apply there, though its zones
 * may have the same name (Nantes: "US" is the old centre in one, public facilities in the other).
 */

import type { ParcelDossier } from './fetch';
import { markUndetermined, type PluRule } from './rules';

/** Paris, Marais (3e and 4e): the only PSMV whose written règlement was compared with the reader (readings.test.ts). */
const READ = /^751(?:03|04)/;

export const isUnreadPsmv = (d: Pick<ParcelDossier, 'parcel' | 'tierA'>): boolean =>
  d.tierA.documentType === 'PSMV' && !READ.test(d.parcel.id);

export const PSMV_MESSAGE =
  'Cette parcelle est dans un site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV). Polis ne lit pas ce règlement, et celui du PLU ne s’y applique pas. Toute règle est non déterminée ici : ouvrez le document officiel.';

export const PSMV_WHY = 'cette parcelle est dans un site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV), dont Polis ne lit pas le règlement';

/** Rules kept from before Polis knew better: no value, no extract, nothing confirmed. The user is told what was withdrawn. */
export const withdrawRules = (rules: PluRule[], why = PSMV_WHY): PluRule[] => rules.map((rule) => ({
  ...markUndetermined(rule),
  readings: undefined,
  review: rule.value === null ? rule.review : { value: rule.value, article: rule.citation?.article, why },
}));
