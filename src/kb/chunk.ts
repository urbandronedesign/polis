/**
 * Split a règlement's text by zone (pure, unit-tested).
 *
 * PLU règlements are organised by zone ("DISPOSITIONS APPLICABLES À LA ZONE UA…").
 * `findZoneChapter` narrows the full text to a single zone's chapter so extraction
 * sees ~10 pages (fits a 4B model) instead of the whole 200-page document — and
 * that chapter is exactly the KB's per-zone unit.
 *
 * Zone codes are hierarchical (UCe1b ⊂ UCe ⊂ UC): we try the exact code first,
 * then progressively broader prefixes. Heading detection is heuristic (plain text
 * loses layout) and always falls back to the whole text (capped) — the user
 * reviews every extracted rule regardless (the trust gate).
 */

import { PAGE_BREAK, pageAt } from '../plu/pdfText';

// Zone-chapter heading patterns (capture group = zone code). The CNIG-standard
// "Dispositions/Règles applicables à la zone X" is primary; a "ZONE X" line covers
// simpler documents, but only when the line holds nothing else (or "ZONE X – title"):
// wrapped body text often starts a line with "zone UM dès lors que…".
const HEADING =
  /(?:(?:dispositions|r[èe]gles|r[èe]glement)\s+applicables?\s+(?:à|a)\s+la\s+zone\s+([A-Z0-9][A-Za-z0-9]{0,7})\b|dispositions\s+applicables\s+aux\s+zones\s+[^().]{3,80}\(([A-Z0-9][A-Za-z0-9]{0,7})\)|(?:^|[\n\f])[ \t]*(?:chapitre\s+[IVXLC\d]+\s*[-–:]\s*(?:la\s+)?|r[èe]glement\s+de\s+la\s+)?zone\s+([A-Z0-9][A-Za-z0-9]{0,7})(?=[ \t]*(?:[\n\f]|$|[-–—:.])))/gi;

/** Is this really a zone code (UA, URm1, 1AUh, N…) and not a word ("dans", "AGRICOLE")? */
export function isZoneCode(s: string): boolean {
  return /^(?:[0-9]?AU|U|A|N)[A-Za-z0-9]{0,6}$/.test(s) && !/^(?:urbain|agricol|naturel)/i.test(s) && !/^[A-Z]{6,}$/.test(s);
}

export interface Heading {
  code: string;
  index: number;
  /** True when this is a table-of-contents entry (dot leaders follow), not a chapter. */
  isToc: boolean;
}

/** All zone-chapter headings in document order (TOC entries flagged). */
export function scanHeadings(text: string): Heading[] {
  const out: Heading[] = [];
  HEADING.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEADING.exec(text)) !== null) {
    const code = m[1] ?? m[2] ?? m[3];
    if (!isZoneCode(code)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    out.push({ code, index: m.index, isToc: /\.{4,}|…{2,}|^[ \t.…]*(?:p\.\s?)?\d{1,3}[ \t]*(?:[\n\f]|$)/.test(after) });
  }
  return out;
}

/** Candidate codes from specific to broad: UCe1b → UCe1 → UCe → UC. */
export function zoneCandidates(code: string): string[] {
  const out = [code];
  let c = code.slice(0, -1);
  while (c.length >= 2) {
    out.push(c);
    c = c.slice(0, -1);
  }
  return [...new Set(out)];
}

/** A zone can be called "UA-2+". */
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface ZoneChapter {
  text: string;
  /** The heading code we matched (may be a broader parent), or null if none. */
  matchedCode: string | null;
  /** True when we could not isolate a chapter and returned the whole (capped) text. */
  whole: boolean;
  /** PDF page the chapter starts on, when the text carries page breaks. */
  firstPage?: number;
}

/**
 * Find a zone by its running page header/footer ("… PARTIE II Zone URm 1"), which
 * gives exact chapter bounds. Needs page breaks; returns the longest run of pages.
 */
export function chapterByRunningHeader(
  text: string,
  code: string,
): { start: number; end: number } | null {
  if (!text.includes(PAGE_BREAK)) return null;
  const spaced = code.split('').map(escaped).join(' ?'); // PDFs split codes: "URm 1", "UB c"
  // "Zone URm 1" (Lyon) or "ZONE URBAINE GÉNÉRALE (UG)" (Paris).
  const re = new RegExp(`(?:^|\\s)(?:[Zz]one|ZONE) (?:${spaced}|[^()]{3,80}\\(${spaced}\\))$`);
  const pages = text.split(PAGE_BREAK);
  type Run = { start: number; end: number; hits: number; last: number };
  let offset = 0;
  let run: Run | null = null;
  let best: Run | null = null;
  for (const [i, page] of pages.entries()) {
    const lines = page.split('\n').map((l) => l.trim());
    const edge = [...lines.slice(0, 4), ...lines.slice(-3)];
    if (edge.some((l) => re.test(l))) {
      // One unlabelled page (a full-page figure) does not end the chapter.
      if (run && i - run.last <= 2) {
        run.end = offset + page.length;
        run.last = i;
        run.hits++;
      } else run = { start: offset, end: offset + page.length, hits: 1, last: i };
      if (!best || run.hits > best.hits) best = run;
    }
    offset += page.length + 1;
  }
  return best && best.hits >= 3 ? { start: best.start, end: best.end } : null;
}

/**
 * Single-zone documents (e.g. a PSMV) have no zone heading at all: start at the last
 * "ARTICLE US 1" (earlier ones are the table of contents) and run to the end.
 */
function chapterByFirstArticle(text: string, code: string): number | null {
  const re = new RegExp(`(?:^|[\\n\\f])ARTI ?CLE ${escaped(code)}[ .]*1(?![\\d.]*\\d)`, 'g');
  const last = [...text.matchAll(re)].pop();
  return last ? last.index + (/[\n\f]/.test(last[0][0]) ? 1 : 0) : null;
}

function cap(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

/** Characters: about two pages. */
const A_CHAPTER = 5000;

/**
 * The chapter a zone's heading opens. The same words also stand in lists of zones, contents
 * pages and page headers, a few lines apart: the first stretch long enough is the chapter (a later
 * part of the document can come back to the same zones), else the longest. It ends at the next real heading
 * whose code is not this one or a sub-zone of it (a UM chapter keeps its UMa sections).
 */
function chapterFrom(text: string, headings: Heading[], code: string): { start: Heading; end: number } | null {
  const c = code.toLowerCase();
  let best: { start: Heading; end: number } | null = null;
  for (const start of headings) {
    if (best && best.end - best.start.index >= A_CHAPTER) break;
    if (start.code.toLowerCase() !== c) continue;
    const end = headings.find((h) => h.index > start.index && !h.code.toLowerCase().startsWith(c))?.index ?? text.length;
    if (!best || end - start.index > best.end - best.start.index) best = { start, end };
  }
  return best;
}

/**
 * Return the chapter of `text` covering `zoneCode`. Falls back to the whole
 * (capped) text when no heading matches. Sub-zone headings under the matched
 * chapter (e.g. UCe1b inside a UC chapter) are kept, not treated as the end.
 */
export function findZoneChapter(text: string, zoneCode: string, maxChars = 400_000): ZoneChapter {
  // Real chapters only (drop table-of-contents entries).
  const headings = scanHeadings(text).filter((h) => !h.isToc);
  for (const c of zoneCode ? zoneCandidates(zoneCode) : []) {
    const r = chapterByRunningHeader(text, c);
    const titled = r && chapterFrom(text, headings, c);
    // A header printed only on the pages of a table is inside the real chapter.
    if (r && !(titled && titled.start.index <= r.start && titled.end >= r.end && titled.end - titled.start.index > 2 * (r.end - r.start))) {
      return {
        text: cap(text.slice(r.start, r.end), maxChars),
        matchedCode: c,
        whole: false,
        firstPage: pageAt(text, r.start),
      };
    }
    if (headings.some((h) => h.code === c)) break; // exact heading wins over a parent
  }

  if (zoneCode && !headings.length) {
    const start = chapterByFirstArticle(text, zoneCode);
    if (start !== null) {
      return { text: cap(text.slice(start), maxChars), matchedCode: zoneCode, whole: false, firstPage: pageAt(text, start) };
    }
  }

  if (!headings.length || !zoneCode) {
    return { text: cap(text, Math.min(maxChars, 40_000)), matchedCode: null, whole: true };
  }

  const found = zoneCandidates(zoneCode).map((c) => chapterFrom(text, headings, c)).find(Boolean);
  if (!found) return { text: cap(text, Math.min(maxChars, 40_000)), matchedCode: null, whole: true };
  const { start, end } = found;
  const matched = start.code;
  return {
    text: cap(text.slice(start.index, end).trim(), maxChars),
    matchedCode: matched,
    whole: false,
    // +1: the match may begin on the line/page break that precedes the heading.
    firstPage: pageAt(text, start.index + 1),
  };
}

/** Split the whole règlement into { code → chapter text } by heading. */
export function splitReglementByZone(text: string): Record<string, string> {
  const headings = scanHeadings(text).filter((h) => !h.isToc);
  const out: Record<string, string> = {};
  for (let i = 0; i < headings.length; i++) {
    const start = headings[i].index;
    const end = i + 1 < headings.length ? headings[i + 1].index : text.length;
    // First heading for a code wins (chapter start); later repeats are body refs.
    if (!(headings[i].code in out)) out[headings[i].code] = text.slice(start, end).trim();
  }
  return out;
}
