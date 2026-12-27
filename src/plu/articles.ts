/**
 * Navigate a zone chapter: split it into numbered articles and find the ones that
 * govern each topic (hauteur, emprise, reculs…). Pure and deterministic — a small
 * local model should never have to search 50 pages; code does the searching and
 * article + page numbers come from here, never from the model.
 *
 * Handles the numbering styles seen in real règlements:
 *   "ARTICLE UA 7 …" · "UB 10 - …" · "2.2.1 - …" · "B.1.1.2 …"
 */

import { PAGE_BREAK, pageAt } from './pdfText';

export type Topic =
  | 'destinations'
  | 'voies'
  | 'limites'
  | 'emprise'
  | 'hauteur'
  | 'aspect'
  | 'espaces_verts'
  | 'stationnement';

export interface Article {
  /** Reference as printed, e.g. "UA 7.2", "2.2.1", "B.1.2". */
  ref: string;
  title: string;
  /** Depth in the numbering: "UA 7" = 1, "UA 7.2" = 2. */
  level: number;
  topic: Topic | null;
  /** Text including sub-articles, up to the next article of the same or a higher level. */
  text: string;
  page?: number;
  /** Character range inside the chapter. */
  start: number;
  end: number;
}

// Order matters: "emprises publiques" is about voies, not emprise au sol.
const TOPICS: [Topic, RegExp][] = [
  ['limites', /limites?\s+s[ée]parative/i],
  ['voies', /(?:implantation|recul|alignement)[\s\S]*(?:voies?|emprises?\s+publiques?|alignement)/i],
  ['emprise', /emprise\s+au\s+sol/i],
  ['hauteur', /hauteurs?/i],
  ['stationnement', /stationnement/i],
  ['espaces_verts', /espaces?\s+(?:libres|verts)|(?<!im)plantations?|pleine\s+terre|non\s+b[âa]tis?|biotope|v[ée]g[ée]talis/i],
  ['aspect', /aspect|fa[çc]ades?|toitures?|qualit[ée]\s+(?:urbaine|architecturale)/i],
  ['destinations', /destinations?|occupations?|utilisations?|usages?\s+(?:des\s+sols|et\s+affectations?)/i],
];

/** Some PDFs break words ("HAUTEUR M AXIM ALE"), so titles are matched without spaces. */
const TIGHT = TOPICS.map(([t, re]) => [t, new RegExp(re.source.replace(/\\s\+/g, ''), 'i')] as const);

export function classifyTitle(title: string): Topic | null {
  const t = title.replace(/\s+/g, '');
  // Rules between buildings on one plot, and fences, are not zone capacity rules.
  if (/lesunesparrapport|vis-[àa]-vis|cl[ôo]tures?|coefficients?d['’]occupation/i.test(t)) return null;
  // An umbrella chapter ("IMPLANTATION, HAUTEUR ET VOLUMÉTRIE") is read through its sections.
  if (/implantation/i.test(t) && /hauteur|qualit[ée]/i.test(t)) return null;
  for (const [topic, re] of TIGHT) if (re.test(t)) return topic;
  return null;
}

const SEP = '[ \\t]*[-–—:.]*[ \\t]*';
const PATTERNS: RegExp[] = [
  // ARTICLE UA 7.2 : Title — a comma or lower-case follow-up is a body reference.
  new RegExp(`^(?:ARTI ?CLE|Article)[ \\t]+((?:[0-9]?[A-Z]{1,2}[A-Za-z0-9]{0,4}[ \\t]*[-.]?[ \\t]*)?\\d{1,2}(?:\\.\\d{1,2})*)(?![\\d,])${SEP}(.*)$`),
  // ZONE UC - ARTICLE 6 - Title, UC-ARTICLE 7 : Title (the zone and the number are joined below)
  /^(?:ZONES?[ \t]+)?([0-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4}[ \t]*[-–—][ \t]*ARTICLE[ \t]+\d{1,2})[ \t]*[-–—:.]?[ \t]*(.*)$/,
  // 4.1 / Title
  /^(\d{1,2}(?:\.\d{1,2})+)[ \t]*\/[ \t]*(.*)$/,
  // 1/ Title, inside an article
  /^(\d\/)[ \t]*([A-ZÀ-Ý][a-zà-ÿ].*)$/,
  // UB 10 - Title
  /^([0-9]?(?:AU|U|A|N)[A-Za-z]{0,3}[ \t]?\d{1,2}(?:\.\d{1,2})*)[ \t]*[-–—:][ \t]*(\S.*)$/,
  // UG.3.2.1 Title (Paris); "UG.3.2.1 (limitation…)" is a cross-reference
  /^((?:[0-9]?AU|U[A-Z]{0,4}|A|N)(?:\.\d{1,2})+)[ \t]+([A-ZÀ-Ý].*)$/,
  // B.1.1.2 - Title
  /^([A-H][. ]?\d{1,2}(?:\.\d{1,2})*)\.?[ \t]*[-–—:]?[ \t]+([A-ZÀ-Ý].*)$/,
  // 2.2.1 - Title
  /^(\d{1,2}(?:\.\d{1,2})+)\.?[ \t]*[-–—:]?[ \t]+([A-ZÀ-Ý].*)$/,
];

function levelOf(ref: string): number {
  return (ref.match(/\d+/g) ?? []).length - (/^\d?[A-Z]+[a-z]*\d[ .-]+\d/.test(ref) ? 1 : 0) || 1;
}

/** Is `b` a sub-article of `a`? "UG.3.2" ⊃ "UG.3.2.1" but not "UG.4.1.1"; "UB 10" ⊃ "10.3". */
function isNested(a: string, b: string): boolean {
  const nums = (r: string) => r.match(/\d+/g) ?? [];
  const prefix = (r: string) => (/^[0-9]?[A-Za-z]+/.exec(r)?.[0] ?? '').toLowerCase();
  if (prefix(a) !== prefix(b)) return prefix(b) === '' && levelOf(b) > levelOf(a);
  const [x, y] = [nums(a), nums(b)];
  return y.length > x.length && x.every((n, i) => n === y[i]);
}

/** All articles of a chapter, in order. `firstPage` = PDF page the chapter starts on. */
export function splitArticles(chapter: string, firstPage?: number): Article[] {
  const heads: { ref: string; title: string; level: number; index: number }[] = [];
  const lines = chapter.split(/[\n\f]/);
  let index = 0;
  lines.forEach((raw, i) => {
    const line = raw.trim();
    for (const re of PATTERNS) {
      const m = re.exec(line);
      if (!m) continue;
      const rest = m[2].trim();
      if (/\.{4,}|^[a-zà-ÿ]/.test(rest)) break; // table of contents, or a sentence
      const next = (lines[i + 1] ?? '').trim();
      // Titles wrap; join the next line when it continues the title, not when it opens a sector's part.
      const opens = /^(?:[IVX]+\s*[-–—.)]|DANS\s|EN\s+(?:ZONE|SECTEUR)|SECTEURS?\s|ZONES?\s)/.test(next);
      const title = !rest || (!opens && (/^[A-ZÀ-Ý'’\s,()-]+$/.test(next) || /^[a-zà-ÿ](?![.)]\s)/.test(next))) ? `${rest} ${next}`.trim() : rest;
      // "3/" alone does not say which article it is in.
      const parent = /^\d\/$/.test(m[1]) ? heads.filter((h) => !h.ref.endsWith('/')).pop()?.ref : undefined;
      const ref = parent ? `${parent}, ${m[1]}` : m[1].replace(/\s*[-–—]\s*ARTICLE\s+/, ' ');
      heads.push({ ref: ref.replace(/\s+/g, ' ').trim(), title: title.slice(0, 200), level: levelOf(ref), index });
      break;
    }
    index += raw.length + 1;
  });

  const paged = chapter.includes(PAGE_BREAK);
  return heads.map((h, i) => {
    const end = heads.slice(i + 1).find((n) => !isNested(h.ref, n.ref))?.index ?? chapter.length;
    const page = paged && firstPage !== undefined ? firstPage + pageAt(chapter, h.index)! - 1 : undefined;
    return {
      ref: h.ref,
      title: h.title,
      level: h.level,
      topic: classifyTitle(h.title),
      text: chapter.slice(h.index, end).trim(),
      page,
      start: h.index,
      end,
    };
  });
}

/** Zone code carried by an article reference: "UBP 6" → "UBP", "2.2.1" → null. */
export function refZone(ref: string): string | null {
  return /^([0-9]?(?:AU|U|A|N)[A-Za-z]{0,4})[ .-]?\d/.exec(ref)?.[1] ?? null;
}

/** May an article "AU 6" or "UA 6" be zone 1AUa's, or UAb's? "NE 6" and "2AU 6" are not. Without a code, it is the chapter's. */
export function sameZone(code: string | null, zone: string): boolean {
  if (!code) return true;
  const [c, z] = [code.toLowerCase(), zone.toLowerCase()];
  return z.startsWith(c) || c.startsWith(z) || (/^au/.test(c) && z.replace(/^\d/, '').startsWith(c));
}

/**
 * Keep only the articles of the requested zone. A "UB" chapter can be followed by
 * the separate zone "UBp" (UBp 1…UBp 14): mixing them would state the wrong rule.
 */
export function articlesForZone(articles: Article[], zoneCode: string): Article[] {
  const want = zoneCode.toLowerCase();
  const codes = [...new Set(articles.map((a) => refZone(a.ref)?.toLowerCase()).filter((c): c is string => !!c))];
  if (codes.length < 2) return articles;
  const own = codes.filter((c) => want.startsWith(c)).sort((x, y) => y.length - x.length)[0];
  if (!own) return articles;
  let current = own; // unprefixed sub-articles ("6.2") belong to the last prefixed one
  return articles.filter((a) => {
    current = refZone(a.ref)?.toLowerCase() ?? current;
    return current === own;
  });
}

/** The outermost article(s) for each topic; anything nested in one is part of it. */
export function articlesByTopic(articles: Article[]): Map<Topic, Article[]> {
  const out = new Map<Topic, Article[]>();
  let coveredTo = -1;
  for (const a of articles) {
    if (!a.topic || a.start < coveredTo) continue;
    coveredTo = a.end;
    out.set(a.topic, [...(out.get(a.topic) ?? []), a]);
  }
  return out;
}
