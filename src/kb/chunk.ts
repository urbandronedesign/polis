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
  /(?:(?:dispositions|r[èe]gles)\s+applicables\s+(?:à|a)\s+la\s+zone\s+([A-Z0-9][A-Za-z0-9]{0,7})\b|(?:^|[\n\f])[ \t]*zone\s+([A-Z0-9][A-Za-z0-9]{0,7})(?=[ \t]*(?:[\n\f]|$|[-–—:.])))/gi;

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
    const code = m[1] ?? m[2];
    if (!isZoneCode(code)) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    out.push({ code, index: m.index, isToc: /\.{4,}/.test(after) });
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
  const spaced = code.split('').join(' ?'); // PDFs split codes: "URm 1", "UB c"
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
  const re = new RegExp(`(?:^|[\\n\\f])ARTI ?CLE ${code}[ .]*1(?![\\d.]*\\d)`, 'g');
  const last = [...text.matchAll(re)].pop();
  return last ? last.index + (/[\n\f]/.test(last[0][0]) ? 1 : 0) : null;
}

function cap(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

/**
 * Return the chapter of `text` covering `zoneCode`. Falls back to the whole
 * (capped) text when no heading matches. Sub-zone headings under the matched
 * chapter (e.g. UCe1b inside a UC chapter) are kept, not treated as the end.
 */
export function findZoneChapter(text: string, zoneCode: string, maxChars = 400_000): ZoneChapter {
  for (const c of zoneCode ? zoneCandidates(zoneCode) : []) {
    const r = chapterByRunningHeader(text, c);
    if (r) {
      return {
        text: cap(text.slice(r.start, r.end), maxChars),
        matchedCode: c,
        whole: false,
        firstPage: pageAt(text, r.start),
      };
    }
    if (scanHeadings(text).some((h) => !h.isToc && h.code === c)) break; // exact heading wins over a parent
  }

  if (zoneCode && !scanHeadings(text).some((h) => !h.isToc)) {
    const start = chapterByFirstArticle(text, zoneCode);
    if (start !== null) {
      return { text: cap(text.slice(start), maxChars), matchedCode: zoneCode, whole: false, firstPage: pageAt(text, start) };
    }
  }

  // Real chapters only (drop table-of-contents entries with dot leaders).
  const headings = scanHeadings(text).filter((h) => !h.isToc);
  if (!headings.length || !zoneCode) {
    return { text: cap(text, Math.min(maxChars, 40_000)), matchedCode: null, whole: true };
  }

  const cands = zoneCandidates(zoneCode).map((c) => c.toLowerCase());
  let start: Heading | null = null;
  let matched: string | null = null;
  for (const cand of cands) {
    // First real chapter for the most specific candidate that appears.
    const h = headings.find((x) => x.code.toLowerCase() === cand);
    if (h) {
      start = h;
      matched = h.code;
      break;
    }
  }
  if (!start || matched === null) {
    return { text: cap(text, Math.min(maxChars, 40_000)), matchedCode: null, whole: true };
  }

  // Chapter ends at the next real heading whose code is NOT the matched code or a
  // sub-zone of it (so a UM chapter keeps its UMa/UMb sub-sections).
  const m = matched.toLowerCase();
  const next = headings.find((h) => h.index > start!.index && !h.code.toLowerCase().startsWith(m));
  const end = next ? next.index : text.length;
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
