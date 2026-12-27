/**
 * Outside the towns of `CHECKED_TOWNS` (src/data/cities.ts) Polis gives no figure: it finds the articles and shows their
 * words, with article, page and link. A check of 16 zones in 16 towns (27 December 2026) found 60 wrong figures in 166.
 */

import { isCheckedTown } from '../data/cities';
import type { ParcelDossier } from './fetch';
import { isUnreadPsmv, withdrawRules } from './psmv';
import { articlesToRead, readChapter, type ChapterReading, type Reading } from './readings';
import type { PluRule } from './rules';

type Place = Pick<ParcelDossier, 'parcel'>;

export const givesFigures = (d: Place): boolean => isCheckedTown(d.parcel.codeInsee);

/** Said to students, wherever the articles of such a town are. */
export const NO_FIGURES = 'Polis a trouvé les articles, mais ne donne pas de chiffres ici ; lisez-les dans le règlement.';
export const NO_FIGURES_WHY = 'la lecture du règlement n’a pas été contrôlée dans cette ville. Lisez l’article dans le règlement';

/** The one way from a chapter to readings: every caller in the app comes through here. */
export const readFor = (d: Place, chapter: string, zone: string, firstPage?: number): ChapterReading =>
  (givesFigures(d) ? readChapter : articlesToRead)(chapter, zone, firstPage);

/** Passages the reader takes for another sector or a special case. Their words only: no figure leaves here. */
export function forOthers(chapter: string, zone: string, firstPage?: number): Pick<Reading, 'key' | 'page' | 'quote'>[] {
  const all = readChapter(chapter, zone, firstPage).readings.filter((r) => r.kind === 'value');
  return all.filter((r) => all.every((x) => x.key !== r.key || x.page !== r.page || x.quote !== r.quote || x.otherSector)).map(({ key, page, quote }) => ({ key, page, quote }));
}

/** Values kept before this rule existed: withdrawn, and said. */
export const withholdFigures = (rules: PluRule[]): PluRule[] => withdrawRules(rules, NO_FIGURES_WHY);

/** Opened again, are the values kept in this browser set aside? */
export const setsAside = (d: Pick<ParcelDossier, 'parcel' | 'tierA'>): boolean => isUnreadPsmv(d) || !givesFigures(d);
