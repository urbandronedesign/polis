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
export const READER_VERSION = 4;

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

const BULLET = /^(?:[-–•>■▪º◦\uf000-\uf0ff]\s|[a-z][.)]\s|\d{1,2}°\s(?!(?:[àa]|et|ou)\s|ci-)|[IVX]{1,4}(?:-\d{1,2})?\s*[-–]\s*[A-ZÀ-Ý]|\d+(?:\.\d+)*\.?\s*[-–]?\s*[A-ZÀ-Ý]|Secteurs?\b|Zones?\b|Dans\s+les?\s+secteurs?\b|DANS\s+(?:LES?|LA|TOUTE|TOUS)\b|ARTICLE\b)/;
// A printed sector code: UBc, URm1a, 1AUh, Uac1, Nl — never a word like "Une".
const CODE = '(?:U[A-Z]-\\d\\+?(?![\\d.]|\\s*[-–:]\\s*[A-ZÀ-Ý])|[0-9]?AU[A-Za-z0-9]{0,4}|U[A-Z][A-Za-z0-9]{0,5}|U[a-z]{1,2}[0-9][a-z0-9]?|[AN][a-z0-9]{1,2}(?![-a-zà-ÿ’\']))';
const SECTOR_ROW = new RegExp(`^${CODE}\\s`);
const WHOLE_ZONE = /^Dans\s+l['’]ensemble\s/;
/** "En secteurs UA-2, UA-2+" alone on its line, without a colon: the title of a part. */
const SECTOR_LINE = new RegExp(`^(?:En|Dans\\s+les?)\\s+(?:sous-)?secteurs?\\s+(?:${CODE}(?:\\s*(?:,|et)\\s*)*)+$`);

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
      if (BULLET.test(line) || SECTOR_ROW.test(line) || SECTOR_LINE.test(line) || WHOLE_ZONE.test(line) || /[.:;]$/.test(prev)) flush();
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
const LOCATOR = /(?:bande|sections?|fl[èe]ches?|profondeur|largeur|longueur|lin[ée]aire|pente|distants?|\bretours?|fa[çc]ade\s+(?:inf|sup)|emprise\s+(?:inf|sup)|voies?\s+(?:de|d['’]|inf|sup))[^.;:]{0,60}$/i;
const FORMULA = /\boblique\b|quart\s+de\s+cercle|moiti[ée]|\btiers\b|\bquart\b|[ée]gale?\s+[àa]\s+(?:sa|la)\s+hauteur|\bHf?\s*\/\s*\d|\bH\s*[-–]\s*\d|\bL\s*\+\s*\d|1\s*\/\s*2\s*L|\bST\s*×|\bH['’]?\s*=\s*[PLH]\b|sup[ée]rieure\s+[àa]\s+la\s+distance/i;
const NOT_REGULATED = /(?:\bnon|n['’](?:est|sont)\s+pas)\s+r[ée]gl[ée]ment[ée]/i;
const ON_PLAN = /(?:documents?|plans?|r[èe]glement|r[èe]gles?|hauteurs?|indications?)\s+graphiques?|plan\s+(?:g[ée]n[ée]ral\s+)?des\s+hauteurs/i;
const ELSEWHERE = /dispositions\s+(?:g[ée]n[ée]rales|communes)|\btitre\s+I{1,3}\b/i;

/** Around a number: what makes it a side measure rather than the rule. Tested on the words just before / after. */
const SIDE: Record<'any' | 'hauteur' | 'voies' | 'limites', { before: RegExp; after: RegExp }> = {
  any: {
    before: /(?:\b(?:plus|moins)\s+de|\bde\s+0\s+[àa]|\bdes|entre\s+0\s+et|concurrence\s+de|p[ée]rim[èe]tre\s+de|\+\s*ou\s*[–-]|\bh\s*=|(?:saillie|d[ée]passement|[ée]paisseur|[ée]mergeant)[^.;]{0,70})\s*$/i,
    after: /^\s*(?:suppl[ée]ment|de\s+(?:profondeur|largeur|fa[çc]ade|long)|lin[ée]aire|vis[ée]e|d['’]emprise|NGF)/i,
  },
  hauteur: {
    before: /(?:sous\s+plafond|ramen[ée]e|\bretrait|plancher|\bRDC1?\s+de|limites?\s+s[ée]parative|hors\s+tout|rez-de-chauss|\bprofil\b|sup[ée]rieure\s+d['’]|limites?\s+s[ée]paratives[\s\S]*distance|inf[ée]rieurs?\s+ou\s+[ée]gaux)[^.;]{0,70}$/i,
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
/** "en recul inférieur ou égal à 5 m" caps a setback; "ne peut être inférieur à 5 m" sets it. */
const AT_MOST = /inf[ée]rieure?s?\s+(?:ou\s+[ée]gale?s?\s+)?[àa]\s*$/i;
const NEGATED = /\b(?:ne|sans|ni)\b[^.;]{0,60}$/i;

/** Any case for these words only: a zone code must keep its own. */
const ci = (s: string) => `(?:${s.replace(/[a-zé]/g, (c) => `[${c}${c.toUpperCase()}]`)})`;
const SECTOR_CLAUSE = new RegExp(
  `(${ci('sauf|hors|excepté')}[^.;:]{0,30}?|${ci('exception')}[^.;:]{0,30}?)?(?<![A-Za-zÀ-ÿ])(?:${ci('dans|en|pour|aux|au|des|du|de')})\\s+(?:${ci('les|le|la')}\\s+)?(?:${ci('seuls|seul')}\\s+)?(?:${ci('sous')}[- ])?(?:${ci('secteurs?|zones?')})\\s+((?:${CODE}(?:\\s*(?:,\\s*${ci('et|ou')}|,|;|${ci('et|ou')})\\s*)?)+)(?![a-zà-ÿ'’])`,
  'g',
);
interface Clause { at: number; codes: string[]; except: boolean }

/** Every "dans le(s) secteur(s) UP4, UP5" of a text, in any case, with "sauf …" told apart. */
function clauses(text: string): Clause[] {
  return [...text.matchAll(SECTOR_CLAUSE)].map((m) => ({
    at: m.index, codes: (m[2].match(new RegExp(CODE, 'g')) ?? []).map((c) => c.toLowerCase()), except: !!m[1],
  }));
}
/** Does a printed code cover the parcel's zone? "UB" covers UBc; "UA-2" does not cover UA-2+. */
const covers = (code: string, zone: string) => zone === code || (zone.startsWith(code) && !code.includes('-'));
const leavesOut = (c: Clause, zone: string) => (c.except ? c.codes.some((x) => covers(x, zone)) : !c.codes.some((x) => covers(x, zone)));

/** "IV – DANS LE SECTEUR UP4 …": the title of a part, which holds until the next one. */
const PART = /^(?:[IVX]{1,4}(?:-\d{1,2})?\s*[-–]\s*[A-ZÀ-Ý]|DANS\s+(?:LES?|LA|TOUTE|TOUS)\b)/;
const SUB_PART = /^[IVX]{1,4}-\d/;

/** A printed sector code, also when the PDF splits it ("UA c"). */
const LABEL = `(?:U[A-Z] [a-z](?![a-zà-ÿ])|${CODE})`;
const LABELLED = new RegExp(`(?:^|[-–•\\s])((?:${LABEL}(?:\\s*(?:,|et)\\s*)?)+)\\s*(?:\\([^)]*\\))?\\s*:\\s*$`);
const LABEL_AFTER = new RegExp(`^\\s*en\\s+(${LABEL})`);

interface Found {
  key: RuleKey;
  value: number;
  /** Sectors printed next to this very number ("UBc : 14 m"). */
  sectors?: string[];
  at?: number;
}
interface Values {
  main: Found[];
  /** The statement has figures, but none states the rule. */
  side: boolean;
}

const codes = (list: string) => (list.match(new RegExp(LABEL, 'g')) ?? []).map((c) => c.replace(/\s/g, '').toLowerCase());

/** What a length in an implantation article measures: the last such word before it decides. */
const MEASURES = /(retraits?|prospects?|reculs?|reculements?|distances?|[ée]loign\w*|marges?|[ée]carts?|implant\w*|align\w*)|(hauteurs?|longueurs?|lin[ée]aires?|largeurs?|profondeurs?|accroches?|[ée]paisseurs?|superficies?|bandes?|saillies?|fa[çc]ades?\s+sur\s+rue)/gi;
function measuresDistance(before: string): boolean {
  return !![...before.matchAll(MEASURES)].pop()?.[1];
}
/** In a height article: how far things stand from each other, not how high. */
const APART = /(?:\bdistance\b|implant[ée]e?s?\s+(?:[àa]\s+)?au\s+moins)(?:(?!hauteur)[^.;])*$/i;
/** The figure is inside "si / lorsque / dont …": the case, not the rule. */
const CONDITION = /(?:^|[\s(])(?:si|lorsqu\w*|quand|dont|n['’]exc[ée]dant)(?=[\s'’])[^.;:,]{0,140}$/i;

function metres(text: string, topic: 'hauteur' | 'voies' | 'limites', context: string, reject?: RegExp): { value: number; sectors?: string[]; at: number }[] {
  const out: { value: number; sectors?: string[]; at: number }[] = [];
  for (const m of text.matchAll(METRES)) {
    const before = text.slice(0, m.index).replace(/\s+/g, ' ');
    const after = text.slice(m.index + m[0].length).replace(/\s+/g, ' ');
    if (LOCATOR.test(before) || reject?.test(before)) continue;
    const near = before.slice(-110);
    if ([SIDE.any, SIDE[topic]].some((x) => x.before.test(near) || x.after.test(after))) continue;
    if (CONDITION.test(before)) continue;
    if (topic === 'hauteur' && (num(m[1]) < 2.5 || /distance\s+compt[ée]e/i.test(before) || APART.test(before) || /^\s*peut\s+[êe]tre\s+d[ée]pass/i.test(after))) continue; // no building is that low: an overrun, a parapet, a step
    if (topic !== 'hauteur' && (!measuresDistance(`${context} ${before}`) || /^\s*de\s+(?:haut|long)/i.test(after))) continue;
    if (topic !== 'hauteur' && AT_MOST.test(near) && !NEGATED.test(near.replace(AT_MOST, ''))) continue;
    if (THRESHOLD.test(near) && !NEGATED.test(near.replace(THRESHOLD, ''))) continue;
    const named = LABELLED.exec(before)?.[1] ?? LABEL_AFTER.exec(after)?.[1];
    const next = clauses(after.split(/[.;,]/)[0])[0]; // "16 mètres et 5 niveaux dans le secteur UCa"
    out.push({ value: num(m[1]), sectors: named ? codes(named) : next && !next.except && next.at < 40 ? next.codes : undefined, at: m.index });
  }
  return out;
}

/** "UR2, UR 3 ES ≤ 50 %": the sectors a table row starts with. */
const ROW = /^\s*((?:U[A-Z]{1,2}(?:\s?\d)?[a-z]{0,2}[+*]*(?:\s*[,/]\s*|\s+et\s+|(?=\s)))+)/;
function rowSectors(text: string, at: number): string[] | undefined {
  const row = ROW.exec(text.slice(text.lastIndexOf('\n', at) + 1, at))?.[1];
  return row?.split(/[,/]|\set\s/).map((c) => c.replace(/\s/g, '').toLowerCase()).filter(Boolean);
}

const BIKES = /v[ée]los?\b|\bcycles?\b|bicyclettes?|deux[- ]roues/i;

/** `context`: the titles and introductory line above the statement. */
function valuesFor(topic: Topic, text: string, context: string): Values {
  const lengths = (key: RuleKey, vs: { value: number; sectors?: string[]; at: number }[]): Values => ({
    // Five figures or more are a table (by road class, by level): read it, no single one is the rule.
    main: vs.filter((v) => !v.sectors).length >= 5 ? [] : vs.map((v) => ({ key, ...v })),
    side: (!vs.length || vs.length >= 5) && [...text.matchAll(METRES)].length > 0,
  });
  const shares = (key: RuleKey, all: { value: number; at: number; len: number }[], side: { before: RegExp; after: RegExp }): Values => {
    const main = all.filter((v) => v.value <= 1 && !side.before.test(text.slice(0, v.at).replace(/\s+/g, ' ').slice(-220)) && !side.after.test(text.slice(v.at + v.len).replace(/\s+/g, ' ')));
    return { main: main.map(({ value, at }) => ({ key, value, at, sectors: rowSectors(text, at) })), side: !main.length && all.length > 0 };
  };
  const percents = () => [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)].map((m) => ({ value: num(m[1]) / 100, at: m.index, len: m[0].length }));
  switch (topic) {
    case 'hauteur': {
      const h = lengths('hauteur_max_m', metres(text, 'hauteur', context, /(?:minim|sup[ée]rieure\s+ou\s+[ée]gale|lorsqu)[^.;]{0,30}$/i));
      // A correspondence table (levels ↔ metres), not one maximum.
      if (h.main.filter((v) => !v.sectors).length >= 5) return { main: [], side: false };
      // "R+3" is a limit only when the sentence limits; elsewhere it describes a project.
      const levels = [...text.matchAll(/\bR\s*\+\s*(\d+)/g)]
        .filter((m) => /(?:maxim|limit[ée]|exc[ée]der|exc[èe]de|d[ée]passer|au\s+plus)[^.;]{0,50}$/i.test(text.slice(0, m.index).replace(/\s+/g, ' ')) || /^[^.;]{0,20}maxim/i.test(text.slice(m.index + m[0].length)))
        .map((m): Found => ({ key: 'niveaux_max', value: Number(m[1]) + 1, at: m.index }));
      // "limitée à 5 niveaux"
      for (const m of text.matchAll(/(?<![\d.,+])(\d{1,2})\s+niveaux\b/gi)) {
        if (/(?:limit[ée]e?s?\s*(?:[^.;:]{0,40}\s)?[àa]|exc[ée]der|exc[èe]de\s+pas|d[ée]passer|au\s+plus|maximum\s+de)\s*$/i.test(text.slice(0, m.index).replace(/\s+/g, ' '))) levels.push({ key: 'niveaux_max', value: Number(m[1]), at: m.index });
      }
      return { main: [...h.main, ...levels], side: h.side && !levels.length };
    }
    case 'voies':
      return lengths('recul_voie_m', metres(text, 'voies', context));
    case 'limites':
      return lengths('retrait_limites_m', metres(text, 'limites', context));
    case 'emprise': {
      const coef = [...text.matchAll(/coefficient[^.;]*?\b(0[.,]\d+)/gi)].map((m) => ({ value: num(m[1]), at: m.index + m[0].length - m[1].length, len: m[1].length }));
      return shares('ces', [...coef, ...percents()], { before: /(?:(?:augmentation|extension|suppl[ée]ment)[^.;]{0,50}|(?:major[ée]|sous-sols?|bonus|constructions?\s+existantes?\s+ayant)[^.;]*|sup[ée]rieure?s?\s+de\s*)$/i, after: /^[^.;]{0,30}(?:existante|jardin)/i });
    }
    case 'espaces_verts':
      // "Espaces libres" are not pleine terre: never offer one as the other.
      if (!/pleine\s+terre/i.test(text) || /espaces?\s+(?:libres|verts)/i.test(text)) return { main: [], side: false };
      return shares('pleine_terre_pct', percents(), { before: /(?:compl[ée]mentaire[^.;]{0,50}|(?:bonus|major[ée]|r[ée]dui|minor[ée]|aires?\s+de\s+jeux)[^;]*)$/i, after: /^\s*de\s+leur\s+surface|^[^.;]{0,90}aires?\s+de\s+jeux/i });
    case 'stationnement': {
      const out: Found[] = [];
      let skipped = BIKES.test(context) && !/voitures?|automobiles?|v[ée]hicules/i.test(context);
      if (skipped) return { main: [], side: /\d\s+places?/i.test(text) };
      for (const m of text.matchAll(/(\d+(?:[.,]\d+)?|une)\s+(?:places?|emplacements?)((?:(?!places?\b)[^.;]){0,60})/gi)) {
        const clause = text.slice(0, m.index).split(/[.;:]\s/).pop()!;
        if (BIKES.test(clause) || BIKES.test(m[2].split(/logement|m\s?[²2]/)[0]) || /suppl[ée]mentaire|en\s+plus/i.test(m[2]) || /visiteurs/i.test(text) || /^[^.;:]{0,90}\bpou[^.;:]{0,20}r[ée]dui/i.test(text.slice(m.index))) {
          skipped = true;
          continue;
        }
        const n = /une/i.test(m[1]) ? 1 : num(m[1]);
        const per = /(?:par|pour|\/)\s*(?:tranche\s+(?:enti[èe]re\s+)?de\s+)?(\d+)\s*m\s?[²2]/i.exec(m[2]);
        if (per) out.push({ key: 'stationnement_per_100m2_sdp', value: Math.round((n * 10000) / Number(per[1])) / 100, at: m.index });
        else if (/(?:par|\/)\s*logement/i.test(m[2])) out.push({ key: 'stationnement_per_logement', value: n, at: m.index });
      }
      return { main: out, side: skipped && !out.length };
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

const ZONE_AND_SECTORS = new RegExp(`^\\s*[Dd]ans\\s+la\\s+[Zz]one\\s+(${CODE})\\s*(?:,|et)\\s+(?:dans\\s+)?(?:les?\\s+)?(?:sous-)?[Ss]ecteurs?\\s+((?:${CODE}(?:\\s*(?:,|et)\\s*)?)+)`);

/** Does a statement headed by `head` leave out this zone? ("Zone UB (sauf UBc…)" for UBc) */
function excludesZone(head: string, zone: string): boolean {
  // "Dans la zone UB et le secteur UB2": UB1 has its own rule elsewhere, or the second name would say nothing.
  const beside = ZONE_AND_SECTORS.exec(head);
  if (beside) {
    const listed = (beside[2].match(new RegExp(CODE, 'g')) ?? []).map((c) => c.toLowerCase());
    if (zone !== beside[1].toLowerCase() && !listed.some((c) => covers(c, zone))) return true;
  }
  if (clauses(head).some((c) => leavesOut(c, zone))) return true;
  // A named site inside the zone ("Dans le secteur à plan de masse « … »") is a special case.
  if (/^\s*(?:dans\s+)?(?:les?\s+)?secteurs?\s+à\s+plan\b/i.test(head)) return true;
  const named = sectorsNamed(head);
  if (!named.length) return false;
  const exact = SECTOR_ROW.test(head.trim()); // a table row is for that sector only
  if (!named.some((s) => (exact ? zone === s : covers(s, zone)))) return true;
  const except = /\((?:sauf|hors|[àa]\s+l['’]exception)([^)]*)\)/i.exec(head)?.[1] ?? '';
  return (except.match(new RegExp(CODE, 'g')) ?? []).some((c) => c.toLowerCase() === zone);
}

/** Named before the figure: a distance or height for that object only. */
const SPECIAL_CASE = /piscine|\babris?\s+de\s+jardin|\bbassins?\b|\bannexes?\b|service\s+public|services\s+publics|int[ée]r[êe]t\s+(?:collectif|g[ée]n[ée]ral)|r[ée]seaux\s+(?:publics|de\s+distribution)|berges?\b|fleuves?\b|cours?\s+communes?|cours\s+d['’]eau|^\s*(?:[-–•]\s*)?(?:toutefois|n[ée]anmoins|cependant|par\s+(?:exception|d[ée]rogation))|dont\s+la\s+(?:sous-)?destination|\best\s+port[ée]e?\s+[àa]\s/i;
/** The height allowed right on the neighbour's boundary, not the building's. */
const ON_BOUNDARY = /(?:autoris|implant|[ée]difi|situ)[ée]*e?s?\s+(?:en|sur\s+(?:les?\s+)?)\s*limites?\s+s[ée]parative/i;
/** "les parcelles situées à l'Ouest de la rue Saint-François" */
const ONE_PLACE = /(?:parcelles|terrains|constructions)\s+situ[ée]e?s\s+(?:[àa]\s+l['’](?:est|ouest)|au\s+(?:nord|sud))\s+d/i;
const OTHER_HOUSING = /r[ée]sidences?\s+(?:de\s+tourisme|[ée]tudiant|seniors?|universitaire)|maisons?\s+de\s+retraite|changements?\s+(?:d['’]affectation|de\s+destination)/i;
/** Set back from the façade below, not from the street or the neighbour. */
const TOP_FLOOR = /\battiques?\b|dernier\s+(?:volume|niveau|[ée]tage)/i;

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
    const within = subs.filter((a) => a.start <= abs && abs < a.end && a.start >= art.start).sort((a, b) => b.start - a.start);
    const sub = within[0] ?? art;
    const isHeading = abs === sub.start;
    if (isHeading) para = outer = '';
    outer = SECTOR_INTRO.exec(st.text)?.[1] ?? outer;
    const line = st.text.split('\n')[0].trim();
    if (SECTOR_LINE.test(line)) outer = line;
    else if (WHOLE_ZONE.test(line) && SECTOR_LINE.test(outer)) outer = '';
    if (PART.test(st.text)) {
      const named = clauses(st.text)[0];
      if (named && named.at < 40) outer = st.text.slice(0, 160).split(/\n/)[0];
      else if (!SUB_PART.test(st.text)) outer = /^[\s\S]*:$/.test(st.text) ? st.text : '';
      intro = '';
    }
    if (/^\d{1,2}°\s(?!(?:[àa]|et|ou)\s|ci-)/.test(st.text)) para = st.text.split('\n').slice(0, 2).join(' ').slice(0, 140);
    // Overruns and "dispositions particulières … certains secteurs" are not the general rule.
    special = /particuli[èe]res\s+applicables|certains\s+secteurs|d[ée]passements?/i.test(`${para} ${sub.title} ${art.title}`);
    if (/:$/.test(st.text) || /^(?:Secteurs?|Zones?|Dans\s+les?\s+secteurs?)\b/.test(st.text)) intro = st.text;
    else if (isHeading) intro = '';
    // Exceptions the règlement lists as such, and equipment with its own distances.
    const exception = /autres?\s+(?:implantations|hauteurs)|^\W*cas\s+particuliers|\|\s*cas\s+particuliers|r[èe]gles\s+particuli[èe]res|en\s+saillie|sp[ée]cifiques?\s+autour|secteurs?[^.]{0,60}«|cours\s+communes|servitudes\s+contractuelles|terrains?\*?\s+situ[ée]s\s+en\s+(?:limite|bordure)|ne\s+s['’]appliquent\s+pas/i.test(
      [para, sub.title, outer, intro].map((t) => t.replace(/\(?\s*\b(?:sauf|hors)\b[\s\S]*$/i, '')).join(' | '),
    ) && !indexedFor(outer || intro, zone);
    const { main: found, side } = /:$/.test(st.text) ? { main: [], side: false } : valuesFor(topic, st.text, [...within.map((a) => a.title).reverse(), para, intro].join(' '));
    // A list with a sector beside each figure is sorted figure by figure, below.
    const listed = found.some((f) => f.sectors);
    const own = !listed && (sectorsNamed(st.text).length || /^Dans\s+les?\s+secteurs?\b/.test(st.text));
    const lead = clauses(st.text).find((c) => c.at < 25);
    const heads = [own || lead ? st.text : intro, own || lead ? '' : outer].filter((h) => h && !(listed && h === st.text));
    const other = heads.some((h) => excludesZone(h, zone) || indexedOut(h, zone))
      || within.some((a) => clauses(a.title).some((c) => leavesOut(c, zone)));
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

    const ownCase = (/dans\s+le\s+secteur\s+d(?:u|es?)\s+(?:la\s+)?(?:boulevard|avenue|rue|place|quai|chemin)/i.test(st.text) || SPECIAL_CASE.test(st.text.split(METRES)[0]) || (topic !== 'hauteur' && TOP_FLOOR.test(st.text.split(METRES)[0])) || ONE_PLACE.test(st.text) || /^\W*(?:rue|avenue|boulevard|place|quai|impasse|passage)\s/i.test(st.text) || (topic === 'stationnement' && OTHER_HOUSING.test(st.text.split(/(?:\d|\bune)\s+(?:places?|emplacements?)/i)[0])) || (topic === 'hauteur' && /\blorsqu[e'’][^.]*:$/i.test(intro)) || /au\s+maximum\s+dans\s+le\s+cas/i.test(st.text)) || undefined;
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
        // "… 9 m. Dans le secteur UBc, 12 m": the last sector named before a figure is the figure's.
        const local = f.at === undefined ? undefined : clauses(st.text.slice(0, f.at)).pop();
        const elsewhere = !!local && leavesOut(local, zone);
        // The sentence the figure is in: "… en limites séparatives … ne peut excéder 3,50 m".
        const boundary = topic === 'hauteur' && f.at !== undefined && ON_BOUNDARY.test(st.text.slice(0, f.at).split(/[.;]\s/).pop()!);
        const reading = push('value', f.key, f.value, ownCase || elsewhere || boundary ? { otherSector: true } : {});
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
    if (!(exact ? sectors.includes(zone) : sectors.some((c) => covers(c, zone)))) reading.otherSector = true;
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
