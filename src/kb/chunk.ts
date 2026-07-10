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

// Zone-chapter heading patterns (capture group = zone code). The CNIG-standard
// "Dispositions/Règles applicables à la zone X" is primary; a line-start "ZONE X"
// covers simpler documents. Loose body mentions ("en zone UM") are NOT matched.
const HEADING =
  /(?:dispositions\s+applicables\s+(?:à|a)\s+la\s+zone|r[èe]gles\s+applicables\s+(?:à|a)\s+la\s+zone|(?:^|\n)\s*zone)\s+([A-Z][A-Za-z0-9]{0,7})\b/gim;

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
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 40);
    out.push({ code: m[1], index: m.index, isToc: /\.{4,}/.test(after) });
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
}

function cap(text: string, maxChars: number): string {
  return text.length > maxChars ? text.slice(0, maxChars) : text;
}

/**
 * Return the chapter of `text` covering `zoneCode`. Falls back to the whole
 * (capped) text when no heading matches. Sub-zone headings under the matched
 * chapter (e.g. UCe1b inside a UC chapter) are kept, not treated as the end.
 */
export function findZoneChapter(text: string, zoneCode: string, maxChars = 150_000): ZoneChapter {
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
  return { text: cap(text.slice(start.index, end).trim(), maxChars), matchedCode: matched, whole: false };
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
