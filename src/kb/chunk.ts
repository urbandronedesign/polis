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

import { sameZone } from '../plu/articles';
import { isPlum, plumRulesZone } from '../plu/nantes';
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

/** Zones A and N have one letter, and only their own sectors come under them: "Ad" and "Nl", never "AUc" nor "NATU". */
const UNDER_ONE_LETTER = /^[AN](?=[a-z])/;

/** Candidate codes from specific to broad: UCe1b → UCe1 → UCe → UC; Acl1 → Acl → Ac → A. */
export function zoneCandidates(code: string): string[] {
  const out = [code];
  let c = code.slice(0, -1);
  while (c.length >= (UNDER_ONE_LETTER.test(code) ? 1 : 2)) {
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

/**
 * One letter is little to go by: the chapter of zone A is kept for "Ad" only if it speaks of a sector Ad
 * (or Acl, for Acl1; "Ne sont admis…" is not a sector Ne). Otherwise the sector has its rules elsewhere, or nowhere in this text.
 */
function speaksOf(chapter: string, zoneCode: string): boolean {
  const codes = zoneCandidates(zoneCode).filter((c) => c.length > 1).map(escaped).join('|');
  return new RegExp(`(?:[Ss]ecteurs?|[Zz]ones?|SECTEURS?|ZONES?)\\b[^.;:]{0,80}(?<![A-Za-z0-9])(?:${codes})(?![a-zà-ÿ'’-]|\\s+(?:sont|est|peu[tv]|doi|seront|sera)\\w*)`).test(chapter);
}

function cap(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

/** "TITRE V : DISPOSITIONS APPLICABLES AUX ZONES NATURELLES ET AGRICOLES": no zone U or AU goes past it. */
const OTHER_TITLE = /(?:^|[\n\f])TITRE\s+[IVX\d]+\b[^.…]{0,80}?ZONES?\s+(?:NATURELLES?|AGRICOLES?)\b(?![^\n]{0,40}\.{4})/g;
function titleAfter(text: string, code: string, from: number): number {
  if (!/^\d?A?U/.test(code)) return text.length;
  OTHER_TITLE.lastIndex = from;
  return OTHER_TITLE.exec(text)?.index ?? text.length;
}

/**
 * "ARTICLE 2AU 1 :" or "Article 1 - 1AUY -" after the last article of this zone: another zone begins, though no heading
 * says so (Troyes, Colmar).
 */
const ARTICLE_OF = /(?:^|[\n\f])[ \t]*A(?:RTI ?CLE|rticle)[ \t]+(?:((?:\d?AU|U|A|N)[A-Za-z]{0,4})[ \t.]*(\d{1,2})(?![\d.])|(\d{1,2})[ \t]*[-–][ \t]*((?:\d?AU|U|A|N)[A-Za-z]{0,4}))[ \t]*[-–:]/g;
/** "B - ZONE 2AU", "Chapitre 2. Dispositions applicables à la zone 1AUY", "ZONE 2AU : …". */
const ZONE_LINE = /(?:^|[\n\f])[^\n\f]{0,60}?(?:(?<![A-Za-z])ZONE|[àÀA]\s+la\s+zone)\s+((?:\d?AU|U|A|N)[A-Za-z0-9]{0,4})[ \t]*(?=[\n\f:–-]|$)/g;
function beforeOtherZone(chapter: string, zone: string): string {
  if (!/^\d?A?U/.test(zone)) return chapter;
  const heads = [...chapter.matchAll(ARTICLE_OF)].map((m) => ({ at: m.index, mine: sameZone(m[1] ?? m[4], zone), first: Number(m[2] ?? m[3]) === 1 }));
  const last = heads.map((h) => h.mine).lastIndexOf(true);
  const next = last < 0 ? undefined : heads.slice(last + 1).find((h) => h.first);
  if (!next) return chapter;
  // Its title and presentation stand before its first article.
  const from = heads[last].at + 1;
  const between = chapter.slice(from, next.at);
  const title = [...between.matchAll(ZONE_LINE)].find((m) => !sameZone(m[1], zone));
  return chapter.slice(0, title ? from + title.index : next.at);
}

/** Characters: about two pages. */
const A_CHAPTER = 5000;

/** Is `sub` this zone or one of its sub-zones? "AUc" begins like "A" and is another zone. */
const isUnder = (sub: string, code: string) => sub.toLowerCase().startsWith(code.toLowerCase()) && !(code.length === 1 && /^AU/.test(sub));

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
    const end = Math.min(headings.find((h) => h.index > start.index && !isUnder(h.code, code))?.index ?? text.length, titleAfter(text, code, start.index));
    if (!best || end - start.index > best.end - best.start.index) best = { start, end };
  }
  return best;
}

/**
 * Return the chapter of `text` covering `zoneCode`. Falls back to the whole
 * (capped) text when no heading matches. Sub-zone headings under the matched
 * chapter (e.g. UCe1b inside a UC chapter) are kept, not treated as the end.
 */
export function findZoneChapter(text: string, zone: string, maxChars = 400_000): ZoneChapter {
  const zoneCode = isPlum(text) ? plumRulesZone(zone) : zone;
  const trusted = (code: string, start: number, end: number) => code.length > 1 || code === zoneCode || speaksOf(text.slice(start, end), zoneCode);
  // Real chapters only (drop table-of-contents entries).
  const headings = scanHeadings(text).filter((h) => !h.isToc);
  for (const c of zoneCode ? zoneCandidates(zoneCode) : []) {
    const r = chapterByRunningHeader(text, c);
    const titled = r && chapterFrom(text, headings, c);
    // A header printed only on the pages of a table is inside the real chapter.
    if (r && trusted(c, r.start, r.end) && !(titled && titled.start.index <= r.start && titled.end >= r.end && titled.end - titled.start.index > 2 * (r.end - r.start))) {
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

  const found = zoneCandidates(zoneCode).map((c) => chapterFrom(text, headings, c)).find((f) => f && trusted(f.start.code, f.start.index, f.end));
  if (!found) return { text: cap(text, Math.min(maxChars, 40_000)), matchedCode: null, whole: true };
  const { start, end } = found;
  const matched = start.code;
  return {
    text: cap(beforeOtherZone(text.slice(start.index, end), zoneCode).trim(), maxChars),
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
