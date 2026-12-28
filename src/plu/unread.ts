/** Before the règlement is read, a rule is not "non déterminé": nobody looked. */

import type { ParcelDossier } from './fetch';
import { isUnreadPsmv } from './psmv';

export const notReadYet = (d: Pick<ParcelDossier, 'parcel' | 'tierA' | 'rules'>): boolean =>
  !!d.tierA.gpuDocId && !d.tierA.isRnu && !isUnreadPsmv(d) && !d.rules.some((r) => r.tier === 'B' && (r.readings?.length || r.confirmed || r.value !== null || r.review));
