/**
 * The articles that apply to every zone, outside the zone's chapter, so that a passage found there can be
 * cited with its article. Only for documents whose layout was read by a person or checked page by page: the
 * part must open and close with its own printed titles, otherwise nothing is returned and the passage keeps
 * no article. They complete a zone's rule or give way to it: never the rule of the parcel alone.
 */

import { splitArticles } from './articles';
import { isPlum } from './nantes';
import { pageAt } from './pdfText';

export interface GeneralArticle {
  /** Reference with the part it belongs to: "B.1.2.1" also exists in the zones of the PLUm. */
  ref: string;
  title: string;
  start: number;
  end: number;
  page?: number;
}

const between = (text: string, from: RegExp, to: RegExp): { start: number; end: number } | null => {
  const start = text.search(from);
  if (start < 0) return null;
  const length = text.slice(start).search(to);
  return length > 0 ? { start, end: start + length } : null;
};

/** Paris: "I. STATUT…", "II.2 Travaux…". Capitals on the first level: a list item is not a title. */
const ROMAN = /(?<=^|[\n\f])(?:([IVX]+)\. ([A-ZÀ-Ý][A-ZÀ-Ý’' *]{5,})|([IVX]+\.\d+)\.? ([A-ZÀ-Ý][^\n\f]*))(?=[\n\f]|$)/g;

export function generalArticles(text: string): GeneralArticle[] {
  if (isPlum(text)) {
    // 1re partie, 4.2. Part 5 (flood, ground movement) numbers its articles the same way and holds only in risk areas.
    const part = between(text, /4\.2 Les autres dispositions communes à toutes les zones\s+Les règles formulées ci-après/, /[\n\f]5\. LES DISPOSITIONS APPLICABLES AUX ZONES À RISQUES/);
    if (!part) return [];
    return splitArticles(text.slice(part.start, part.end)).filter((a) => /^[A-C]\.\d/.test(a.ref)).map((a) => ({
      ref: `${a.ref} des dispositions communes à toutes les zones (1re partie, 4.2)`, title: a.title, start: part.start + a.start, end: part.start + a.end, page: pageAt(text, part.start + a.start + 1),
    }));
  }
  if (/PLU DE PARIS \d+ \/ \d+/.test(text)) {
    const part = between(text, /PARTIE 2 : DISPOSITIONS GÉNÉRALES\s+APPLICABLES À L’ENSEMBLE DU\s+TERRITOIRE COUVERT PAR LE PLU(?![ .]*\d)/, /[\n\f]PARTIE 3 : RÈGLEMENTS DES ZONES/);
    if (!part) return [];
    const heads = [...text.slice(part.start, part.end).matchAll(ROMAN)];
    return heads.map((m, i) => ({
      ref: `${m[1] ?? m[3]} des dispositions générales (partie 2)`, title: (m[2] ?? m[4]).trim(), start: part.start + m.index,
      end: part.start + (heads[i + 1]?.index ?? part.end - part.start), page: pageAt(text, part.start + m.index + 1),
    }));
  }
  return [];
}

/** The innermost article a position is in. */
export const generalArticleAt = (articles: GeneralArticle[], at: number): GeneralArticle | undefined =>
  articles.filter((a) => a.start <= at && at < a.end).at(-1);
