/**
 * Read a zone chapter the way an architect does: for each topic, list what the
 * règlement actually says — values WITH their conditions, formulas, "non
 * réglementé", "see the plan", "see the general provisions".
 *
 * One number per rule is not how a PLU works (sectors, bandes, exceptions), so
 * nothing here picks a value: the user retains the reading that applies. Quotes,
 * article references and pages are cut straight from the text (no LLM), so they
 * cannot be invented. Pure, unit-tested on real règlement excerpts.
 */

import { articlesByTopic, articlesForZone, splitArticles, type Article, type Topic } from './articles';
import { confirmRule, type PluRule, type RuleKey } from './rules';

export type ReadingKind =
  | 'value'
  | 'formula' // e.g. R ≥ Hf/3, min 4 m — needs the project's geometry
  | 'non_reglemente'
  | 'plan' // the value is on a graphic document
  | 'renvoi' // set by the general provisions
  | 'a_lire'; // qualitative article: read it

export interface Reading {
  key: RuleKey;
  kind: ReadingKind;
  /** Only for kind === 'value'. */
  value?: number;
  /** Verbatim statement. */
  quote: string;
  article: string;
  page?: number;
  /** Where it applies, as printed (sub-article title, sector, introductory line). */
  scope?: string;
  /** Names another sector or a special site of the zone, not the parcel's zone at large. */
  otherSector?: boolean;
}

interface Statement {
  text: string;
  start: number;
}

const BULLET = /^(?:[-–•>■▪º◦\uf000-\uf0ff]\s|[a-z][.)]\s|\d{1,2}°\s|\d+(?:\.\d+)*\.?\s*[-–]?\s*[A-ZÀ-Ý]|Secteurs?\b|Zones?\b|Dans\s+les?\s+secteurs?\b|ARTICLE\b)/;
// A printed sector code: UBc, URm1a, 1AUh, Uac1, Nl — never a word like "Une".
const CODE = '(?:[0-9]?AU[A-Za-z0-9]{0,4}|U[A-Z][A-Za-z0-9]{0,5}|U[a-z]{1,2}[0-9][a-z0-9]?|[AN][a-z0-9]{1,2}(?![-a-zà-ÿ’\']))';
const SECTOR_ROW = new RegExp(`^${CODE}\\s`);

/** Rebuild whole statements from wrapped PDF lines; each is an exact slice of the text. */
export function statements(text: string): Statement[] {
  const out: Statement[] = [];
  let start = -1;
  let end = 0;
  let prev = '';
  const flush = () => {
    if (start >= 0 && end > start) out.push({ text: text.slice(start, end).trim(), start });
    start = -1;
  };
  let pos = 0;
  for (const raw of text.split(/(?<=[\n\f])/)) {
    const line = raw.trim();
    if (line) {
      if (BULLET.test(line) || SECTOR_ROW.test(line) || /[.:;]$/.test(prev)) flush();
      if (start < 0) start = pos;
      end = pos + raw.trimEnd().length;
      prev = line;
    }
    pos += raw.length;
    if (raw.endsWith('\f')) flush(); // never glue a page footer to the next page
  }
  flush();
  return out;
}

const num = (s: string) => parseFloat(s.replace(/[\s\u00a0]/g, '').replace(',', '.'));
// "4 000 mètres" is one number; "4 000 mètres carrés" is not a length.
const METRES = /(?<![\d.,])((?:\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,]\d+)?)\s*m(?:[èe]tres?)?(?![a-zà-ÿ²]|\s?2\b|\s+carr[ée]s?)/gi;
// Lengths that locate a rule rather than state it ("bande de 15 mètres").
const LOCATOR = /(?:bande|profondeur|largeur|longueur|lin[ée]aire|pente|distants?|fa[çc]ade\s+(?:inf|sup)|emprise\s+(?:inf|sup)|voies?\s+(?:de|d['’]|inf|sup))[^.;:]{0,60}$/i;
const FORMULA = /\boblique\b|quart\s+de\s+cercle|moiti[ée]|\btiers\b|\bquart\b|[ée]gale?\s+[àa]\s+(?:sa|la)\s+hauteur|\bHf?\s*\/\s*\d|\bH\s*[-–]\s*\d|\bL\s*\+\s*\d|1\s*\/\s*2\s*L|\bST\s*×|\bH['’]?\s*=\s*[PLH]\b|sup[ée]rieure\s+[àa]\s+la\s+distance/i;
const NOT_REGULATED = /(?:\bnon|n['’](?:est|sont)\s+pas)\s+r[ée]gl[ée]ment[ée]/i;
const ON_PLAN = /(?:documents?|plans?|r[èe]glement|r[èe]gles?|hauteurs?|indications?)\s+graphiques?|plan\s+(?:g[ée]n[ée]ral\s+)?des\s+hauteurs/i;
const ELSEWHERE = /dispositions\s+(?:g[ée]n[ée]rales|communes)|\btitre\s+I{1,3}\b/i;

function metres(text: string, reject?: RegExp): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(METRES)) {
    const before = text.slice(0, m.index).replace(/\s+/g, ' ');
    if (LOCATOR.test(before) || reject?.test(before)) continue;
    out.push(num(m[1]));
  }
  return out;
}

type Found = { key: RuleKey; value: number };

function valuesFor(topic: Topic, text: string): Found[] {
  const all = (key: RuleKey, vs: number[]): Found[] => vs.map((value) => ({ key, value }));
  switch (topic) {
    case 'hauteur': {
      const levels = [...text.matchAll(/\bR\s*\+\s*(\d+)/g)].map((m) => Number(m[1]) + 1);
      return [
        ...all('hauteur_max_m', metres(text, /(?:minim|sup[ée]rieure\s+ou\s+[ée]gale|lorsqu)[^.;]{0,30}$/i)),
        ...all('niveaux_max', levels),
      ];
    }
    case 'voies':
      return all('recul_voie_m', metres(text, /(?:maximum|hauteur)[^.;]{0,30}$/i));
    case 'limites':
      return all('retrait_limites_m', metres(text, /hauteur[^.;]{0,60}$/i));
    case 'emprise': {
      const coef = [...text.matchAll(/coefficient[^.;]*?\b(0[.,]\d+)/gi)].map((m) => num(m[1]));
      const pct = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => num(m[1]) / 100);
      return all('ces', [...coef, ...pct].filter((v) => v <= 1));
    }
    case 'espaces_verts':
      // "Espaces libres" are not pleine terre: never offer one as the other.
      if (!/pleine\s+terre/i.test(text) || /espaces?\s+(?:libres|verts)/i.test(text)) return [];
      return all('pleine_terre_pct', [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => num(m[1]) / 100).filter((v) => v <= 1));
    case 'stationnement': {
      const out: Found[] = [];
      for (const m of text.matchAll(/(\d+(?:[.,]\d+)?|une)\s+(?:places?|emplacements?)((?:(?!places?\b)[^.;]){0,60})/gi)) {
        const n = /une/i.test(m[1]) ? 1 : num(m[1]);
        const per = /(?:par|pour|\/)\s*(?:tranche\s+(?:enti[èe]re\s+)?de\s+)?(\d+)\s*m\s?[²2]/i.exec(m[2]);
        if (per) out.push({ key: 'stationnement_per_100m2_sdp', value: Math.round((n * 10000) / Number(per[1])) / 100 });
        else if (/(?:par|\/)\s*logement/i.test(m[2])) out.push({ key: 'stationnement_per_logement', value: n });
      }
      return out;
    }
    default:
      return [];
  }
}

const PRIMARY: Record<Topic, RuleKey> = {
  hauteur: 'hauteur_max_m',
  emprise: 'ces',
  voies: 'recul_voie_m',
  limites: 'retrait_limites_m',
  espaces_verts: 'pleine_terre_pct',
  stationnement: 'stationnement_per_logement',
  destinations: 'destinations_autorisees',
  aspect: 'aspect_exterieur',
};

/** Sector codes named at the head of a statement: "Secteurs UBc, UBe : …" → [ubc, ube]. */
function sectorsNamed(s: string): string[] {
  const m = new RegExp(
    `^\\s*(?:[-–•]\\s*)?(?:(?:[Dd]ans|[Ee]n)\\s+)?(?:[Ll]es?\\s+)?(?:[Ss]ecteurs?|[Zz]ones?)?\\s*((?:${CODE}(?:\\s*(?:,|et)\\s*)?)+)(?![a-zà-ÿ'’])`,
  ).exec(s);
  // Bare A/N codes read like words ("Ne", "Au"): only trust them after "secteur/zone".
  if (m && /^\s*(?:[-–•]\s*)?[AN][a-z]/.test(s)) return [];
  return m ? (m[1].match(new RegExp(CODE, 'g')) ?? []).map((c) => c.toLowerCase()) : [];
}

/** Does a statement headed by `head` leave out this zone? ("Zone UB (sauf UBc…)" for UBc) */
function excludesZone(head: string, zone: string): boolean {
  // A named site inside the zone ("Dans le secteur à plan de masse « … »") is a special case.
  if (/^\s*(?:dans\s+)?(?:les?\s+)?secteurs?\s+à\s+plan\b/i.test(head)) return true;
  const named = sectorsNamed(head);
  if (!named.length) return false;
  const exact = SECTOR_ROW.test(head.trim()); // a table row is for that sector only
  if (!named.some((s) => (exact ? zone === s : zone.startsWith(s)))) return true;
  const except = /\((?:sauf|hors|[àa]\s+l['’]exception)([^)]*)\)/i.exec(head)?.[1] ?? '';
  return (except.match(new RegExp(CODE, 'g')) ?? []).some((c) => c.toLowerCase() === zone);
}

function readArticle(topic: Topic, art: Article, subs: Article[], zoneCode: string): Reading[] {
  const out: Reading[] = [];
  const primary = PRIMARY[topic];
  const base = { article: art.ref, page: art.page };
  if (topic === 'destinations' || topic === 'aspect') {
    return [{ ...base, key: primary, kind: 'a_lire', quote: art.text.slice(0, 600).trim(), scope: art.title }];
  }

  const zone = zoneCode.toLowerCase();
  let intro = '';
  let plans = 0;
  let para = ''; // current "1° …" / "a) …" paragraph title
  let special = false;
  for (const st of statements(art.text)) {
    const abs = art.start + st.start;
    const sub = subs.filter((a) => a.start <= abs && abs < a.end).sort((a, b) => b.start - a.start)[0] ?? art;
    const isHeading = abs === sub.start;
    if (isHeading) para = '';
    if (/^\d{1,2}°\s/.test(st.text)) para = st.text.split('\n').slice(0, 2).join(' ').slice(0, 140);
    // Overruns and "dispositions particulières … certains secteurs" are not the general rule.
    special = /particuli[èe]res\s+applicables|certains\s+secteurs|d[ée]passements?/i.test(`${para} ${sub.title} ${art.title}`);
    if (/:$/.test(st.text) || /^(?:Secteurs?|Zones?|Dans\s+les?\s+secteurs?)\b/.test(st.text)) intro = st.text;
    else if (isHeading) intro = '';
    const other = excludesZone(sectorsNamed(st.text).length || /^Dans\s+les?\s+secteurs?\b/.test(st.text) ? st.text : intro, zone);
    const pagesIn = (art.text.slice(0, st.start).match(/\f/g) ?? []).length;
    const push = (kind: ReadingKind, key: RuleKey, value?: number) =>
      out.push({
        key,
        kind,
        value,
        quote: st.text,
        article: sub.ref,
        page: art.page === undefined ? undefined : art.page + pagesIn,
        scope: [sub !== art ? sub.title : '', para && !st.text.startsWith(para.slice(0, 20)) ? para : '', intro && intro !== st.text ? intro : ''].filter(Boolean).join(' — ') || undefined,
        otherSector: other || special || undefined,
      });

    const found = /:$/.test(st.text) ? [] : valuesFor(topic, st.text);
    // A "non réglementé" cell in a tree-spacing table says nothing about pleine terre.
    const aside = topic === 'espaces_verts' && !/pleine\s+terre|espaces?\s+(?:libres|verts)/i.test(`${st.text} ${st.text.length < 60 && art.text.length < 400 ? art.title : ''}`);
    if (NOT_REGULATED.test(st.text) && !aside) push('non_reglemente', primary);
    else if (topic !== 'stationnement' && FORMULA.test(st.text)) push('formula', primary);
    else if (found.length) {
      const seen = new Set<string>();
      for (const f of found) {
        const id = `${f.key}:${f.value}`;
        if (!seen.has(id)) push('value', f.key, f.value);
        seen.add(id);
      }
    } else if (topic === 'espaces_verts' && /\d\s*%/.test(st.text)) push('a_lire', primary);
    else if (topic !== 'espaces_verts' && topic !== 'stationnement' && ON_PLAN.test(st.text) && plans < 3) {
      plans++;
      push('plan', primary);
    } else if (ELSEWHERE.test(st.text) && art.text.length < 600) push('renvoi', primary);
  }
  return out;
}

export interface ChapterReading {
  readings: Reading[];
  /** Topics for which no article was found — surfaced, never silently skipped. */
  missing: Topic[];
}

export function readChapter(chapter: string, zoneCode: string, firstPage?: number): ChapterReading {
  const articles = articlesForZone(splitArticles(chapter, firstPage), zoneCode);
  const topics = articlesByTopic(articles);
  const readings: Reading[] = [];
  for (const [topic, arts] of topics) {
    for (const a of arts) readings.push(...readArticle(topic, a, articles, zoneCode));
  }
  return { readings, missing: (Object.keys(PRIMARY) as Topic[]).filter((t) => !topics.has(t)) };
}

/** Attach readings to the rule set. Values stay `not determined` until one is retained. */
export function withReadings(rules: PluRule[], readings: Reading[]): PluRule[] {
  return rules.map((r) => ({ ...r, readings: readings.filter((x) => x.key === r.key) }));
}

/** The user retains a reading: it becomes the rule, cited and confirmed. */
export function retainReading(rule: PluRule, index: number, source: { documentTitle?: string; url?: string } = {}): PluRule {
  const r = rule.readings?.[index];
  if (!r || r.kind !== 'value' || r.value === undefined) return rule;
  return confirmRule({
    ...rule,
    value: r.value,
    provenance: 'confirmed',
    citation: { quote: r.quote, article: r.article, page: r.page, ...source },
    note: r.scope,
  });
}
