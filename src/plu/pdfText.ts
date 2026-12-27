/**
 * PDF text layout helpers (pure, unit-tested — no pdf.js import).
 *
 * Règlement structure lives in its lines ("ARTICLE UA 7", "Zone URm1") and every
 * citation needs a page, so we keep both: "\n" between lines, "\f" between pages.
 */

export interface PdfTextItem {
  str?: string;
  hasEOL?: boolean;
}

export const PAGE_BREAK = '\f';

/** One page's text items → text with its line breaks. */
export function pageItemsToText(items: PdfTextItem[]): string {
  let out = '';
  for (const it of items) {
    if (it.str === undefined) continue; // marked-content item, no text
    out += it.str;
    if (it.hasEOL) out += '\n';
  }
  return out
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\f/g, ' ')
    .trim();
}

/** Ends without their blank characters. Page breaks stay: a cover without text is still page 1. */
export const trimPages = (text: string): string => text.replace(/^[^\S\f]+|[^\S\f]+$/g, '');

export function joinPages(pages: string[]): string {
  return pages.join(PAGE_BREAK);
}

/** 1-based PDF page of a character offset; undefined when the text has no page breaks. */
export function pageAt(text: string, index: number): number | undefined {
  if (!text.includes(PAGE_BREAK)) return undefined;
  let page = 1;
  for (let i = text.indexOf(PAGE_BREAK); i !== -1 && i < index; i = text.indexOf(PAGE_BREAK, i + 1)) page++;
  return page;
}
