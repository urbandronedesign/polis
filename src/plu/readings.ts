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

/** Raise when the reader offers different values: zones saved before are then read again. */
export const READER_VERSION = 2;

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
  /** Its figure is a side measure (overrun, depth, threshold…), not the rule: readable, never offered as the value. */
  detail?: boolean;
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

/** Around a number: what makes it a side measure rather than the rule. Tested on the words just before / after. */
const SIDE: Record<'any' | 'hauteur' | 'voies' | 'limites', { before: RegExp; after: RegExp }> = {
  any: {
    before: /(?:\b(?:plus|moins)\s+de|\bdes|entre\s+0\s+et|concurrence\s+de|p[ée]rim[èe]tre\s+de|\+\s*ou\s*[–-]|\bh\s*=|(?:saillie|d[ée]passement|[ée]paisseur|[ée]mergeant)[^.;]{0,70})\s*$/i,
    after: /^\s*(?:suppl[ée]ment|de\s+(?:profondeur|largeur|fa[çc]ade|long)|lin[ée]aire|vis[ée]e|d['’]emprise|NGF)/i,
  },
  hauteur: {
    before: /(?:sous\s+plafond|ramen[ée]e|\bretrait|plancher|\bRDC1?\s+de|limites?\s+s[ée]parative|hors\s+tout|rez-de-chauss|\bprofil\b|inf[ée]rieurs?\s+ou\s+[ée]gaux)[^.;]{0,70}$/i,
    after: /^\s*(?:minim|de\s+plancher|sous\s+plafond|pour\s+les\s+voies|au\s?-?\s?dessus)/i,
  },
  voies: {
    before: /(?:exc[èeé]d(?:e|er|ant)\s+pas|exc[ée]der|d[ée]passer?(?:\s+pas)?|jusqu['’][àa]|dans\s+la\s+limite\s+(?:de|d['’]un\s+retrait\s+\w*\s*de)|port[ée]e\s+[àa][^.;]{0,40}|maximum[^.;]{0,30}|hauteur[^.;]{0,30})\s*$/i,
    after: /^\s*(?:maxi|\(?[^.;]{0,30}l['’]axe\b)/i,
  },
  limites: {
    before: /(?:ne\s+soi(?:t|ent)\s+pas\s+sup[ée]rieure?s?\s+[àa]|d[ée]passer?(?:\s+pas)?|exc[èeé]d(?:e|er)(?:\s+pas)?|dans\s+la\s+limite\s+(?:de|d['’]un\s+retrait\s+\w*\s*de)|retrait\s+maximum\s+de|hauteur[^.;]{0,60})\s*$/i,
    after: /^\s*(?:maxi|entre\s+fa[çc]ades)/i,
  },
};
/** "supérieures à 6 m" sets a threshold; "ne peut être supérieure à 12 m" sets the rule. */
const THRESHOLD = /sup[ée]rieure?s?\s+(?:ou\s+[ée]gale?s?\s+)?[àa]\s*$/i;
const NEGATED = /\b(?:ne|sans|ni)\b[^.;]{0,60}$/i;

/** A printed sector code, also when the PDF splits it ("UA c"). */
const LABEL = `(?:U[A-Z] [a-z](?![a-zà-ÿ])|${CODE})`;
const LABELLED = new RegExp(`(?:^|[-–•\\s])((?:${LABEL}(?:\\s*(?:,|et)\\s*)?)+)\\s*(?:\\([^)]*\\))?\\s*:\\s*$`);
const LABEL_AFTER = new RegExp(`^\\s*en\\s+(${LABEL})`);

interface Found {
  key: RuleKey;
  value: number;
  /** Sectors printed next to this very number ("UBc : 14 m"). */
  sectors?: string[];
}
interface Values {
  main: Found[];
  /** The statement has figures, but none states the rule. */
  side: boolean;
}

const codes = (list: string) => (list.match(new RegExp(LABEL, 'g')) ?? []).map((c) => c.replace(/\s/g, '').toLowerCase());

function metres(text: string, topic: 'hauteur' | 'voies' | 'limites', reject?: RegExp): { value: number; sectors?: string[] }[] {
  const out: { value: number; sectors?: string[] }[] = [];
  for (const m of text.matchAll(METRES)) {
    const before = text.slice(0, m.index).replace(/\s+/g, ' ');
    const after = text.slice(m.index + m[0].length).replace(/\s+/g, ' ');
    if (LOCATOR.test(before) || reject?.test(before)) continue;
    const near = before.slice(-110);
    if ([SIDE.any, SIDE[topic]].some((x) => x.before.test(near) || x.after.test(after))) continue;
    if (THRESHOLD.test(near) && !NEGATED.test(near.replace(THRESHOLD, ''))) continue;
    const named = LABELLED.exec(before)?.[1] ?? LABEL_AFTER.exec(after)?.[1];
    out.push({ value: num(m[1]), sectors: named ? codes(named) : undefined });
  }
  return out;
}

function valuesFor(topic: Topic, text: string): Values {
  const lengths = (key: RuleKey, vs: { value: number; sectors?: string[] }[]): Values => ({
    main: vs.map((v) => ({ key, ...v })),
    side: !vs.length && [...text.matchAll(METRES)].length > 0,
  });
  const shares = (key: RuleKey, all: { value: number; at: number; len: number }[], side: { before: RegExp; after: RegExp }): Values => {
    const main = all.filter((v) => v.value <= 1 && !side.before.test(text.slice(0, v.at).replace(/\s+/g, ' ').slice(-90)) && !side.after.test(text.slice(v.at + v.len).replace(/\s+/g, ' ')));
    return { main: main.map(({ value }) => ({ key, value })), side: !main.length && all.length > 0 };
  };
  const percents = () => [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => ({ value: num(m[1]) / 100, at: m.index, len: m[0].length }));
  switch (topic) {
    case 'hauteur': {
      const h = lengths('hauteur_max_m', metres(text, 'hauteur', /(?:minim|sup[ée]rieure\s+ou\s+[ée]gale|lorsqu)[^.;]{0,30}$/i));
      // A correspondence table (levels ↔ metres), not one maximum.
      if (h.main.filter((v) => !v.sectors).length >= 5) return { main: [], side: false };
      // "R+3" is a limit only when the sentence limits; elsewhere it describes a project.
      const levels = [...text.matchAll(/\bR\s*\+\s*(\d+)/g)]
        .filter((m) => /(?:maxim|limit[ée]|exc[ée]der|exc[èe]de|d[ée]passer|au\s+plus)[^.;]{0,50}$/i.test(text.slice(0, m.index).replace(/\s+/g, ' ')) || /^[^.;]{0,20}maxim/i.test(text.slice(m.index + m[0].length)))
        .map((m): Found => ({ key: 'niveaux_max', value: Number(m[1]) + 1 }));
      return { main: [...h.main, ...levels], side: h.side && !levels.length };
    }
    case 'voies':
      return lengths('recul_voie_m', metres(text, 'voies'));
    case 'limites':
      return lengths('retrait_limites_m', metres(text, 'limites'));
    case 'emprise': {
      const coef = [...text.matchAll(/coefficient[^.;]*?\b(0[.,]\d+)/gi)].map((m) => ({ value: num(m[1]), at: m.index + m[0].length - m[1].length, len: m[1].length }));
      return shares('ces', [...coef, ...percents()], { before: /(?:augmentation|extension|suppl[ée]ment)[^.;]{0,50}$/i, after: /^[^.;]{0,30}(?:existante|jardin)/i });
    }
    case 'espaces_verts':
      // "Espaces libres" are not pleine terre: never offer one as the other.
      if (!/pleine\s+terre/i.test(text) || /espaces?\s+(?:libres|verts)/i.test(text)) return { main: [], side: false };
      return shares('pleine_terre_pct', percents(), { before: /compl[ée]mentaire[^.;]{0,50}$/i, after: /^\s*de\s+leur\s+surface/i });
    case 'stationnement': {
      const out: Found[] = [];
      for (const m of text.matchAll(/(\d+(?:[.,]\d+)?|une)\s+(?:places?|emplacements?)((?:(?!places?\b)[^.;]){0,60})/gi)) {
        const n = /une/i.test(m[1]) ? 1 : num(m[1]);
        const per = /(?:par|pour|\/)\s*(?:tranche\s+(?:enti[èe]re\s+)?de\s+)?(\d+)\s*m\s?[²2]/i.exec(m[2]);
        if (per) out.push({ key: 'stationnement_per_100m2_sdp', value: Math.round((n * 10000) / Number(per[1])) / 100 });
        else if (/(?:par|\/)\s*logement/i.test(m[2])) out.push({ key: 'stationnement_per_logement', value: n });
      }
      return { main: out, side: false };
    }
    default:
      return { main: [], side: false };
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
    `^\\s*(?:[-–•>]\\s*)?(?:(?:[Dd]ans|[Ee]n)\\s+)?(?:[Ll]es?\\s+)?(?:(?:[Ss]ous-)?[Ss]ecteurs?|[Zz]ones?)?\\s*((?:${CODE}(?:\\s*(?:,|et)\\s*)?)+)(?![a-zà-ÿ'’])`,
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

/** Named before the figure: a distance or height for that object only. */
const SPECIAL_CASE = /piscine|\bbassins?\b|\bannexes?\b|service\s+public|services\s+publics|int[ée]r[êe]t\s+(?:collectif|g[ée]n[ée]ral)|dont\s+la\s+(?:sous-)?destination/i;

/** "Dans le secteur indicé « p »" is this zone's own rule only when its code ends in that letter. */
function indexedFor(intro: string, zone: string): boolean {
  const letter = /indic[ée]s?\s+«\s*([a-z0-9])\s*»/i.exec(intro)?.[1].toLowerCase();
  return !!letter && /^[0-9]?[a-z]{2,}[a-z0-9]$/.test(zone) && zone.endsWith(letter);
}

/** "sauf dans les secteurs indicés « n » et « p »" leaves out UCn and UCp. */
function indexedOut(intro: string, zone: string): boolean {
  const list = /\b(?:sauf|hors)\b[^.:]*?indic[ée]s?\s+((?:«\s*[a-z0-9]\s*»(?:\s*(?:,|et|ou)\s*)?)+)/i.exec(intro)?.[1] ?? '';
  return zone.length > 2 && [...list.matchAll(/«\s*([a-z0-9])\s*»/gi)].some((m) => zone.endsWith(m[1].toLowerCase()));
}

/** A line that opens a part of the article for some sectors; it holds until the next one, across "Pour tout projet :". */
const SECTOR_INTRO = /(?:^|\n)((?:Secteurs?|Zones?|Dans\s+(?:les?\s+(?:autres\s+)?secteurs?|l['’]ensemble|toute?\s+la\s+zone|la\s+zone))\b[\s\S]*:)$/;

function readArticle(topic: Topic, art: Article, subs: Article[], zoneCode: string): Reading[] {
  const out: Reading[] = [];
  const primary = PRIMARY[topic];
  const base = { article: art.ref, page: art.page };
  if (topic === 'destinations' || topic === 'aspect') {
    return [{ ...base, key: primary, kind: 'a_lire', quote: art.text.slice(0, 600).trim(), scope: art.title }];
  }

  const zone = zoneCode.toLowerCase();
  const labelled: { reading: Reading; sectors: string[] }[] = [];
  let intro = '';
  let outer = '';
  let plans = 0;
  let para = ''; // current "1° …" / "a) …" paragraph title
  let special = false;
  for (const st of statements(art.text)) {
    const abs = art.start + st.start;
    const sub = subs.filter((a) => a.start <= abs && abs < a.end).sort((a, b) => b.start - a.start)[0] ?? art;
    const isHeading = abs === sub.start;
    if (isHeading) para = outer = '';
    outer = SECTOR_INTRO.exec(st.text)?.[1] ?? outer;
    if (/^\d{1,2}°\s/.test(st.text)) para = st.text.split('\n').slice(0, 2).join(' ').slice(0, 140);
    // Overruns and "dispositions particulières … certains secteurs" are not the general rule.
    special = /particuli[èe]res\s+applicables|certains\s+secteurs|d[ée]passements?/i.test(`${para} ${sub.title} ${art.title}`);
    if (/:$/.test(st.text) || /^(?:Secteurs?|Zones?|Dans\s+les?\s+secteurs?)\b/.test(st.text)) intro = st.text;
    else if (isHeading) intro = '';
    // Exceptions the règlement lists as such, and equipment with its own distances.
    const exception = /autres?\s+(?:implantations|hauteurs)|r[èe]gles\s+particuli[èe]res|en\s+saillie|sp[ée]cifiques?\s+autour|secteurs?[^.]{0,60}«/i.test(
      [para, sub.title, outer, intro].map((t) => t.replace(/\(?\s*\b(?:sauf|hors)\b[\s\S]*$/i, '')).join(' | '),
    ) && !indexedFor(outer || intro, zone);
    const { main: found, side } = /:$/.test(st.text) ? { main: [], side: false } : valuesFor(topic, st.text);
    // A list with a sector beside each figure is sorted figure by figure, below.
    const listed = found.some((f) => f.sectors);
    const own = !listed && (sectorsNamed(st.text).length || /^Dans\s+les?\s+secteurs?\b/.test(st.text));
    const heads = [own ? st.text : intro, own ? '' : outer].filter((h) => h && !(listed && h === st.text));
    const other = heads.some((h) => excludesZone(h, zone) || indexedOut(h, zone));
    const pagesIn = (art.text.slice(0, st.start).match(/\f/g) ?? []).length;
    const push = (kind: ReadingKind, key: RuleKey, value?: number, more: Partial<Reading> = {}): Reading => {
      const reading: Reading = {
        key,
        kind,
        value,
        quote: st.text,
        article: sub.ref,
        page: art.page === undefined ? undefined : art.page + pagesIn,
        scope: [sub !== art ? sub.title : '', para && !st.text.startsWith(para.slice(0, 20)) ? para : '', outer && outer !== intro && outer !== st.text ? outer : '', intro && intro !== st.text ? intro : ''].filter(Boolean).join(' — ') || undefined,
        otherSector: other || special || exception || undefined,
        ...more,
      };
      out.push(reading);
      return reading;
    };

    const ownCase = (SPECIAL_CASE.test(st.text.split(METRES)[0]) || /au\s+maximum\s+dans\s+le\s+cas/i.test(st.text)) || undefined;
    // A "non réglementé" cell in a tree-spacing table says nothing about pleine terre.
    const aside = topic === 'espaces_verts' && !/pleine\s+terre|espaces?\s+(?:libres|verts)/i.test(`${st.text} ${st.text.length < 60 && art.text.length < 400 ? art.title : ''}`);
    if (NOT_REGULATED.test(st.text) && !aside) push('non_reglemente', primary);
    else if (topic !== 'stationnement' && FORMULA.test(st.text)) push('formula', primary);
    else if (found.length) {
      const seen = new Set<string>();
      for (const f of found) {
        const id = `${f.key}:${f.value}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const reading = push('value', f.key, f.value, ownCase ? { otherSector: true } : {});
        if (f.sectors) labelled.push({ reading, sectors: f.sectors });
      }
    } else if (side) push('a_lire', primary, undefined, { detail: true });
    else if (topic === 'hauteur' && [...st.text.matchAll(METRES)].length >= 5) push('a_lire', primary);
    else if (topic === 'espaces_verts' && /\d\s*%/.test(st.text)) push('a_lire', primary);
    else if (topic !== 'espaces_verts' && topic !== 'stationnement' && ON_PLAN.test(st.text) && plans < 3) {
      plans++;
      push('plan', primary);
    } else if (ELSEWHERE.test(st.text) && art.text.length < 600) push('renvoi', primary);
  }
  // "UB : 11,30 m – UBc : 14 m": keep the parcel's own line, else its parent zone's.
  for (const { reading, sectors } of labelled) {
    const exact = labelled.some((l) => l.reading.article === reading.article && l.sectors.includes(zone));
    if (!(exact ? sectors.includes(zone) : sectors.some((c) => zone.startsWith(c)))) reading.otherSector = true;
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
    review: undefined,
  });
}
