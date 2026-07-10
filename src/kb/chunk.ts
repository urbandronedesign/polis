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

// Zone-chapter heading patterns. The capture group is the zone code.
const HEADING =
  /(?:DISPOSITIONS\s+APPLICABLES\s+(?:À|A)\s+LA\s+ZONE|R[ÈE]GLES\s+APPLICABLES\s+(?:À|A)\s+LA\s+ZONE|CHAPITRE[^\n]{0,40}?\bZONE|TITRE[^\n]{0,40}?\bZONE|^\s*ZONE)\s+([A-Z][A-Za-z0-9]{0,7})\b/gim;

export interface Heading {
  code: string;
  index: number;
}

/** All zone-chapter headings in document order. */
export function scanHeadings(text: string): Heading[] {
  const out: Heading[] = [];
  HEADING.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = HEADING.exec(text)) !== null) {
    out.push({ code: m[1], index: m.index });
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
export function findZoneChapter(text: string, zoneCode: string, maxChars = 40_000): ZoneChapter {
  const headings = scanHeadings(text);
  if (!headings.length || !zoneCode) {
    return { text: cap(text, maxChars), matchedCode: null, whole: true };
  }

  const cands = zoneCandidates(zoneCode).map((c) => c.toLowerCase());
  let hi = -1;
  let matched: string | null = null;
  for (const cand of cands) {
    // most specific candidate first
    const idx = headings.findIndex((h) => h.code.toLowerCase() === cand);
    if (idx >= 0) {
      hi = idx;
      matched = headings[idx].code;
      break;
    }
  }
  if (hi < 0 || matched === null) {
    return { text: cap(text, maxChars), matchedCode: null, whole: true };
  }

  const start = headings[hi].index;
  // Chapter ends at the next heading whose code is NOT the matched code or a
  // sub-zone of it (so UC chapter keeps its UCe1b sub-sections).
  const m = matched.toLowerCase();
  let end = text.length;
  for (let j = hi + 1; j < headings.length; j++) {
    if (!headings[j].code.toLowerCase().startsWith(m)) {
      end = headings[j].index;
      break;
    }
  }
  return { text: cap(text.slice(start, end).trim(), maxChars), matchedCode: matched, whole: false };
}

/** Split the whole règlement into { code → chapter text } by heading. */
export function splitReglementByZone(text: string): Record<string, string> {
  const headings = scanHeadings(text);
  const out: Record<string, string> = {};
  for (let i = 0; i < headings.length; i++) {
    const start = headings[i].index;
    const end = i + 1 < headings.length ? headings[i + 1].index : text.length;
    // First heading for a code wins (chapter start); later repeats are body refs.
    if (!(headings[i].code in out)) out[headings[i].code] = text.slice(start, end).trim();
  }
  return out;
}
