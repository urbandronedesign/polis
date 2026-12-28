/**
 * A rule typed by a person, with its proof: article, page and exact words. The only way to a usable figure in a town where
 * Polis gives none (unchecked.ts). It is kept apart from the rules Polis reads, by parcel, and laid over them by `rulesOf`,
 * never written into them: so nothing here can reach the rules shared by a zone, and the withdrawal of old values is untouched.
 *
 * What was typed is checked again against the document each time, wherever it comes from: the form, this browser or a file.
 */

import { keep } from '../data/keep';
import { workKey } from '../project/pointer';
import { findZoneChapter, scanHeadings, type Heading } from '../kb/chunk';
import { sameZone, splitArticles, type Article } from './articles';
import { RULE_CATALOG } from './catalog';
import type { ParcelDossier } from './fetch';
import { PAGE_BREAK } from './pdfText';
import { planText } from './planText';
import { isUnreadPsmv } from './psmv';
import { clauses, CONDITION, covers, leavesOut, sectorsNamed, tableCodes } from './readings';
import { validateRule, type PluRule, type RuleKey, type RuleValue } from './rules';
import { forOthers, givesFigures } from './unchecked';

export const TYPED = 'Saisie par une personne';
export const SCANNED = 'Document scanné : Polis ne peut pas contrôler la citation. Cette note est à vérifier avec l’enseignant. Elle n’est utilisée nulle part.';

/** What the person writes, as written. */
export interface TypedFields { key: string; value: string; unit: string; article: string; page: string; quote: string }
export type Field = keyof TypedFields;

export interface TypedRule extends TypedFields {
  key: RuleKey;
  /** The document and zone it was typed for: another version of the règlement sends it back to "à vérifier". */
  documentId: string;
  zoneCode: string;
}
/** Kept in this browser: a person confirmed it here. Never true in a file, nor taken from one. */
export interface KeptRule extends TypedRule { confirmed: boolean; atTable?: true; /** The `said` of every box ticked, word for word: another fact asks again. */ ticks?: string[] }

/** Something Polis saw and cannot judge. The person ticks it, or the rule is not confirmed. */
export interface Tick { said: string; text: string; /** The rule is one of a sector: shown as such wherever the value is. */ special?: true; /** A table: the columns to choose from, and the only one that is the parcel's. */ choices?: string[]; answer?: string }

/** A typed rule, checked against the open parcel. Without `rule` it is not used, and `why` says it. */
export interface TypedState { entry: KeptRule; why?: string; notes: string[]; ticks: Tick[]; scan?: true; rule?: PluRule }

/** Units offered for each rule; the first is proposed. */
export const UNITS: Record<RuleKey, string[]> = {
  ces: ['%', 'coefficient'], emprise_max_m2: ['m²'], hauteur_max_m: ['m'], niveaux_max: ['niveaux', 'R+'], recul_voie_m: ['m'], retrait_limites_m: ['m'],
  sdp_max_m2: ['m²'], pleine_terre_pct: ['%', 'coefficient'], stationnement_per_logement: ['places par logement'], stationnement_per_100m2_sdp: ['places pour 100 m²'],
  destinations_autorisees: ['texte'], aspect_exterieur: ['texte'],
};
const MAX: Record<Exclude<Field, 'key'>, number> = { value: 300, unit: 30, article: 60, page: 5, quote: 1500 };
const KEYS = new Set<string>(RULE_CATALOG.map((s) => s.key));
const labelOf = (key: string) => RULE_CATALOG.find((s) => s.key === key)?.label ?? key;

// --- comparing words -----------------------------------------------------------

/** The same words in one writing: typographic signs, spaces and line breaks do not count. */
const plain = (s: string) => s.normalize('NFKC').replace(/[\u00ad\u200b-\u200d\ufeff]/g, '').replace(/[’‘ʼ´`′]/g, "'").replace(/[“”„«»″]/g, '"')
  .replace(/[‐‑‒–—−]/g, '-').replace(/\s+/g, ' ').trim();
/** Nor hyphens (a word cut at the end of a line) nor bullets. Between two figures both stay: "10-12" is not "1012". */
export const tight = (s: string) => plain(s).replace(/[•▪●◦·\uf000-\uf0ff]/g, '').replace(/(?<!\d ?)-|-(?! ?\d)/g, '').replace(/(?<!\d) | (?!\d)/g, '');

/** Where the quote is in the page; 'cut' when it would start or end inside a number. */
function locate(page: string, quote: string): number | 'cut' | null {
  let seen: 'cut' | null = null;
  for (let i = page.indexOf(quote); i !== -1; i = page.indexOf(quote, i + 1)) {
    const [before, after] = [page.slice(Math.max(0, i - 4), i), page.slice(i + quote.length, i + quote.length + 4)];
    const cut = (/^\d/.test(quote) && (/(?<!m)\d[.,]?$/.test(before) || (/\d $/.test(before) && /^\d{3}(?!\d)/.test(quote))))
      || (/\d$/.test(quote) && (/^[.,]?\d/.test(after) || (/^ \d{3}(?!\d)/.test(after))));
    if (!cut) return i;
    seen = 'cut';
  }
  return seen;
}

const WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100, cents: 100, mille: 1000,
};
const NUMBER_WORDS = new RegExp(`(?<![\\p{L}'])(?:${Object.keys(WORDS).join('|')})(?:(?:[ -]et)?[ -](?:${Object.keys(WORDS).join('|')}))*(?![\\p{L}])`, 'giu');
const inWords = (run: string) => {
  let [total, now] = [0, 0];
  for (const w of run.toLowerCase().split(/[ -]/)) {
    const n = WORDS[w];
    if (n === undefined) continue;
    if (n === 1000) { total += (now || 1) * 1000; now = 0; } else if (n === 100) now = (now || 1) * 100;
    else now = n === 20 && now === 4 ? 80 : now + n;
  }
  return total + now;
};
const toNumber = (s: string) => Number(s.replace(/ /g, '').replace(',', '.'));

/** Before the number of an article ("ARTICLE UC 10", "article R. 111-17"), a chapter, a page or "R+". */
const NO_FIGURE = /(?:(?:[Aa]rticles?|ARTICLES?|[Aa]rt\.) ?(?:[LRD]\.? ?\d+-|[A-Z0-9][A-Za-z0-9]{0,4}[ .-]?)?|[Cc]hapitre ?|CHAPITRE ?|[Pp]ages? ?|\bp\. ?|R ?\+ ?)$/;

interface Figure { n: number; at: number; end: number }
/** The figures of a quote in one writing (`plain`). Numbers of articles and pages, "m2" and the "3" of "R+3" are none: that one is a storey count, read apart. */
function figuresIn(text: string, storeys: boolean): Figure[] {
  const place = (m: RegExpMatchArray, n: number): Figure => ({ n, at: m.index!, end: m.index! + m[0].length });
  if (storeys) return [...text.matchAll(/(?<![\p{L}])R ?\+ ?(\d{1,2})(?!\d)/gu)].map((m) => place(m, Number(m[1])));
  const digits = [...text.matchAll(/(?<![\p{L}\d]|\d[.,])(?:\d{1,3}(?: \d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)(?!\d|[.,]\d)/gu)]
    .filter((m) => !NO_FIGURE.test(text.slice(Math.max(0, m.index - 24), m.index))).map((m) => place(m, toNumber(m[0])));
  const words = [...text.matchAll(NUMBER_WORDS)]
    .filter((m) => !/^une?$/i.test(m[0]) || /^ (?:places?|niveaux?|[ée]tages?|m[èe]tres?|emplacements?)/i.test(text.slice(m.index + m[0].length))).map((m) => place(m, inWords(m[0])));
  return [...digits, ...words].sort((a, b) => a.at - b.at);
}

// --- checking ------------------------------------------------------------------

export interface Checked { errors: Partial<Record<Field, string>>; value?: RuleValue; /** No page has text: only a note can be kept. */ scan?: true; notes: string[]; ticks: Tick[] }

/** Around a figure, not everywhere: a height above the rule, a use, a choice. "ne peut être inférieur à" is the rule itself. */
const NEAR = /port[ée]e?s? [àa](?!\p{L})|major[ée]\p{L}*|usages? exclusifs?|(?<!(?:^|[ '])(?:ne|n') ?)(?<!\p{L})(?:peu(?:ven)?t|pourr(?:a|ont|ait|aient)) (?:[êe]tre|atteindre)/iu;
const THEN_WORDS = /toutefois|cependant|en revanche|(?<!\p{L})(?:sauf|except[ée]|hormis)(?!\p{L})|par exception|[àa] l'exception|d[ée]rog\p{L}*|sous r[ée]serve|[àa] condition|d[èe]s lors qu|lorsqu|pas applicable|s'appliqu(?:e|ent) pas/iu;
/** The passage that holds the exception, in its own words. */
function wordsOf(text: string, re: RegExp): string {
  const flat = plain(text).replace(/(\p{L})- (?=\p{Ll})/gu, '$1'); // a word cut at the end of a line
  const m = re.exec(flat);
  if (!m) return '';
  const sentence = Math.max(flat.lastIndexOf('. ', m.index) + 2, flat.lastIndexOf('; ', m.index) + 2, 0);
  const start = sentence > m.index ? 0 : sentence;
  const from = m.index - start > 60 ? flat.indexOf(' ', m.index - 60) + 1 : start === 1 ? 0 : start;
  const stop = /[.;](?= |$)/.exec(flat.slice(m.index));
  const end = stop ? m.index + stop.index : flat.length;
  const to = end - m.index > 110 ? Math.max(flat.lastIndexOf(' ', m.index + 110), m.index + m[0].length) : end;
  return `${from > start ? '…' : ''}${flat.slice(from, to).replace(/^[\s,:)*-]+/, '').trim()}${to < end ? '…' : ''}`;
}
/** The first place of a page whose `tight` writing is this long. */
function rawAt(page: string, length: number): number {
  let [low, high] = [0, page.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if (tight(page.slice(0, mid)).length < length) low = mid + 1; else high = mid;
  }
  return low;
}

const THEN = /toutefois|cependant|enrevanche|saufs?i|saufen|saufdans|sauflorsque|parexception|àl'exception|dérog|sousréserve|àcondition|dèslorsqu|lorsqu|pasapplicable|s'appliqu(?:e|ent)pas/i;
/** Does this text hold an exception or a condition? For what a fold hides. */
export const hasException = (text: string): boolean => THEN.test(tight(text)) || /\b(?:sauf|excepté|hormis)\b/i.test(plain(text));

/** The unit, right after the figure: "12 m", "trois (3) mètres". "15 m 50" is not 15 m, nor "300 m2" 300 m. */
const NEXT = (unit: string) => new RegExp(`^(?: ?\\([^()]{1,14}\\)|\\))? ?${unit}`, 'iu');
const UNIT_AFTER: Record<string, RegExp> = {
  m: NEXT('(?:m|m[èe]tres?)(?![\\p{L}\\d]| ?carr| 2(?!\\d))(?! \\d{2}(?! ?[\\dm%.,]))'), 'm²': NEXT('(?:m ?2(?!\\d)|m[èe]tres? carr)'), '%': NEXT('(?:%|pour ?cent|p\\. ?100)'),
  niveaux: NEXT('niveaux?(?!\\p{L})'), 'places par logement': NEXT('(?:places?|emplacements?|aires?)(?!\\p{L})'), 'places pour 100 m²': NEXT('(?:places?|emplacements?|aires?)(?!\\p{L})'),
};
/** "par logement", "pour 100 m²": the other half of a parking norm. */
const PER: Record<string, RegExp> = { 'places par logement': /logement|habitation/i, 'places pour 100 m²': /(?<![\d,.])100 ?(?:m ?2|m[èe]tres? carr)/i };

export const NOT_TYPED = 'Cette norme ne peut pas être saisie ; notez-la dans le brief.';

/** The words that name the subject of a rule. "recul" and "retrait" alone do not say from what. */
const OWN: Partial<Record<RuleKey, RegExp>> = {
  hauteur_max_m: /hauteur|fa[iî]tage|[ée]gout|acrot[èe]re|gabarit|s'[ée]l[èe]v|surplomb/i,
  ces: /emprise(?!s? publi)|C\.?E\.?S\b/i, emprise_max_m2: /emprise(?!s? publi)/i,
  niveaux_max: /niveau|[ée]tage|R ?\+ ?\d/i,
  recul_voie_m: /alignement|voies?\b|voirie|emprises? publi|\brues?\b|routes?\b|domaine public|chemin|boulevard|avenue/i,
  retrait_limites_m: /limites?\b|mitoyen|lat[ée]ral|fonds? (?:de parcelle|voisin)/i,
  sdp_max_m2: /surfaces? de planchers?|\bS\.?D\.?P\b/i,
  pleine_terre_pct: /pleine terre|espaces? (?:verts?|libres?|plant)|v[ée]g[ée]tal|perm[ée]able/i,
  stationnement_per_logement: /stationnement|places?\b|emplacement|garage|parking/i, stationnement_per_100m2_sdp: /stationnement|places?\b|emplacement|garage|parking/i,
};
const SUBJECT: Partial<Record<RuleKey, string>> = { hauteur_max_m: 'la hauteur', ces: 'l’emprise au sol', emprise_max_m2: 'l’emprise au sol', niveaux_max: 'les niveaux', recul_voie_m: 'la voie ou l’alignement', retrait_limites_m: 'les limites séparatives',
  sdp_max_m2: 'la surface de plancher', pleine_terre_pct: 'la pleine terre', stationnement_per_logement: 'le stationnement', stationnement_per_100m2_sdp: 'le stationnement' };
/** Rules of these things are not the rule of the building. */
const FOREIGN = /cl[ôo]tures?|portails?|piscines?|cours d'eau|ruisseaux?|berges?|foss[ée]s?|rivi[èe]res?|enseignes?|antennes?/i;
/** Nor of these, even near a street or a boundary. "au plan annexé" and "dépôt du permis" are something else. */
const APART = /(?<!\p{L})(?:(?:constructions?|b[âa]timents?|locaux|b[âa]tis?) )?annexes?(?!\p{L}|s? (?:au|du) (?:pr[ée]sent )?r[èe]glement)|(?<!\p{L})(?:stockages?|stocks?|affouillements?|exhaussements?)(?!\p{L})|(?<!\p{L})d[ée]p[ôo]ts?(?! (?:de|du|d'une?) (?:la |une )?(?:demande|permis|dossier|d[ée]claration))(?!\p{L})/giu;
/** "y compris les annexes", "hors annexes", "en annexe", "la construction et ses annexes": the rule is still that of the building. */
const WITH = /(?:compris(?:es?)?|hors|sauf|except[ée]|hormis|ainsi que|(?<!\p{L})et|en)(?: (?:de|des|les?|leurs?|ses|celles?|ceux|aux?|la|du)){0,3} $/iu;
/** What a figure is about when it is not the building, in the words before it and right after it. */
function apart(text: string): string | null {
  const found = [...text.matchAll(APART)].filter((m) => !WITH.test(text.slice(0, m.index)));
  return found.length && !BUILDING.test(found.reduceRight((t, m) => t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length), text)) ? found[0][0] : null;
}
const BUILDING = /constructions?|b[âa]timents?|immeubles?|fa[çc]ades?/i;
/** What the figure measures, just before it. */
const MEASURED = /(largeurs?|longueurs?|profondeurs?|[ée]paisseurs?|lin[ée]aires?)(?![^.;]*(?:hauteurs?|reculs?|retraits?|distances?))[^.;]{0,40}$/i;

const HIGHEST = new Set<RuleKey>(['ces', 'emprise_max_m2', 'hauteur_max_m', 'niveaux_max', 'sdp_max_m2']);
const LOWEST = new Set<RuleKey>(['recul_voie_m', 'retrait_limites_m', 'pleine_terre_pct']);
const SETBACK = new Set<RuleKey>(['recul_voie_m', 'retrait_limites_m']);
/** Is the figure said to be a least or a most? Its nearest words decide: "minimale de 60 % sans excéder 70 %". */
function boundOf(clause: string, before: string, after: string): 'min' | 'max' | null {
  const next = /^ ?(?:\([^()]*\)|\))? ?(?:m ?2|m[èe]tres?(?: carr[ée]s?)?|m|%|pour ?cent|niveaux?|places?|emplacements?),? ?(?:(minim\w*|min\b|au min\w*|au moins)|(maxim\w*|max\b|au max\w*|au plus))/i.exec(after);
  if (next) return next[1] ? 'min' : 'max';
  const last = [...before.slice(-70).matchAll(/(inf[ée]rieure?s?)|(sup[ée]rieure?s?)|(exc[èeé]d\w*|d[ée]pass\w*|plafon\w*|limité(?:es?|s)?(?!\p{L})|au plus(?=.{0,25}$)|jusqu'[àa]|maxim\w*)|(minim\w*|au moins)/giu)].pop();
  if (!last) return /\bminim|au moins/i.test(clause) && !/maxim|exc[ée]d|d[ée]pass|au plus/i.test(clause) ? 'min' : null;
  if (last[3]) return 'max';
  if (last[4]) return 'min';
  const negated = /(?<!\p{L})(?:ne|n'|sans|ni)(?!\p{L}{2})[^.;]{0,60}$/iu.test(before.slice(-70).slice(0, last.index));
  return !!last[1] === negated ? 'min' : 'max';
}
/** From one "." or ";" to the next. */
function clauseAt(text: string, at: number): [number, number] {
  const from = Math.max(...[...text.slice(0, at).matchAll(/[.;](?= |$)/g)].map((m) => m.index + 1), 0);
  const to = /[.;](?= |$)/.exec(text.slice(at));
  return [from, to ? at + to.index : text.length];
}

const LEVELS: [RegExp, string][] = [[/[ée]gout/i, 'à l’égout du toit'], [/acrot[èe]re/i, 'à l’acrotère'], [/fa[iî]tage/i, 'au faîtage']];
const levelsIn = (s: string) => LEVELS.filter(([re]) => re.test(s)).map(([, name]) => name);

/** The PDF splits some codes: "UA c : 19,40 mètres" is sector UAc. */
const joined = (s: string) => s.replace(/(?<![\p{L}\d])(\dAU|AU|U[A-Z]) ([a-z])(?= ?[:,;/)]| (?:et|ou) |$)/gu, '$1$2');

/** "dans le secteur UQ+" is not UQ: such a code is read with those printed alone. */
const sectorsIn = (s: string) => clauses(s).filter((c) => s[c.end] !== '+');
/** Codes printed in the quote, not after "sauf": those said with "secteur" or "zone", and those that can only be codes ("UQa"). */
function codesSaid(s: string): string[] {
  const inside = sectorsIn(s);
  const out = inside.filter((c) => !c.except).flatMap((c) => [...(c.only ?? []), ...c.codes]);
  const rest = inside.reduce((t, c) => t.slice(0, c.at) + ' '.repeat(c.end - c.at) + t.slice(c.end), s);
  // Not "ARTICLE UC 10", nor words in capitals.
  const alone = [...rest.matchAll(/(?<![\p{L}\d])(?:\dAU[A-Za-z0-9]{0,4}|AU[a-z0-9]{1,3}|U[A-Z][A-Za-z0-9]{0,5})(?:-\d\+?|[+*])?(?![\p{L}]| \d)/gu)].map((m) => m[0]).filter((c) => !/^UN[EIS]{0,2}$|^[A-Z]{5,}$/.test(c));
  return [...new Set([...out, ...sectorsNamed(rest).filter((c) => !alone.some((x) => x.toLowerCase() === `${c}+`)), ...alone.map((c) => c.toLowerCase())])];
}
const names = (codes: string[], text: string) => codes.slice(0, 4).map((c) => new RegExp(c.replace(/[*+]/g, '\\$&'), 'i').exec(text)?.[0] ?? c).join(', ');

/** Which of the same figures is meant: the first with its unit. */
const figureOf = (quote: string, f: TypedFields): Figure | undefined => figuresIn(quote, f.unit === 'R+').find((x) => Math.abs(x.n - toNumber(f.value.trim().replace(/[\u00a0\u202f]/g, ' '))) < 1e-9 && (!UNIT_AFTER[f.unit] || UNIT_AFTER[f.unit].test(quote.slice(x.end))));

/** The value alone. A text must be made of words of the quote; destinations are a list. */
function readValue(f: TypedFields, errors: Checked['errors']): RuleValue | undefined {
  const raw = f.value.trim();
  const { key, unit } = f as { key: RuleKey; unit: string };
  if (unit === 'texte') {
    const parts = key === 'destinations_autorisees' ? raw.split(/[;,\n]/).map((x) => x.trim()).filter(Boolean) : [raw];
    const quote = plain(f.quote).toLowerCase();
    const absent = parts.find((x) => !quote.includes(plain(x).toLowerCase()));
    if (absent !== undefined) { errors.value = `« ${absent.slice(0, 60)} » n’est pas dans la citation. Écrivez les mots du règlement.`; return undefined; }
    return key === 'destinations_autorisees' ? parts : raw;
  }
  if (!/^(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+)(?:[.,]\d+)?$/.test(raw)) { errors.value = 'Écrivez seulement un nombre, par exemple 12 ou 12,5.'; return undefined; }
  const n = toNumber(raw.replace(/[\u00a0\u202f]/g, ' '));
  const value = unit === '%' ? Math.round(n * 1e4) / 1e6 : unit === 'R+' ? n + 1 : n;
  const limit = unit === '%' || unit === 'coefficient' ? 1 : unit === 'm' ? 400 : unit === 'niveaux' || unit === 'R+' ? 100 : 1e6;
  if (value > limit) { errors.value = unit === 'coefficient' ? 'Un coefficient ne dépasse pas 1. Pour un pourcentage, changez l’unité.' : 'Ce nombre est trop grand pour cette règle. Vérifiez le nombre et l’unité.'; return undefined; }
  if (/niveaux|R\+/.test(unit) && !Number.isInteger(n)) { errors.value = 'Un nombre de niveaux est un nombre entier.'; return undefined; }
  const quote = plain(f.quote);
  const mine = figuresIn(quote, unit === 'R+').filter((x) => Math.abs(x.n - n) < 1e-9);
  if (quote && !mine.length) {
    errors.value = unit === 'R+' ? `« R+${raw} » n’est pas dans la citation.` : `Le nombre ${raw} n’est pas dans la citation. Vérifiez le nombre, ou recopiez la phrase qui le donne.`;
    return undefined;
  }
  const after = UNIT_AFTER[unit];
  if (quote && after && !mine.some((x) => after.test(quote.slice(x.end)))) {
    errors.value = `Dans la citation, ${raw} n’est pas suivi de « ${unit === 'm²' || unit === 'm' || unit === '%' ? unit : unit.split(' ')[0]} ». ${unit === 'niveaux' && mine.some((x) => /^ [ée]tages?/i.test(quote.slice(x.end))) ? 'Des étages ne sont pas des niveaux : le rez-de-chaussée compte en plus.' : 'Vérifiez le nombre et l’unité.'}`;
    return undefined;
  }
  if (quote && PER[unit] && !PER[unit].test(quote) && /\d ?(?:m ?2|m[èe]tres? carr)/i.test(quote)) { errors.unit = NOT_TYPED; return undefined; }
  if (quote && PER[unit] && !PER[unit].test(quote)) { errors.unit = `La citation ne dit pas « ${unit.replace('places ', '')} ».`; return undefined; }
  return value;
}

// --- where the quote stands ------------------------------------------------------

interface Document_ { text: string; zone: string; pages: string[]; starts: number[]; headings: Heading[]; own: { from: number; to: number; articles: Article[]; others: ReturnType<typeof forOthers> } | null }
let open: Document_ | null = null;
/** The document cut once for the parcel's zone: a form is checked several times. */
function documentOf(text: string, zone: string): Document_ {
  if (open?.text === text && open.zone === zone) return open;
  const pages = text.split(PAGE_BREAK);
  const starts: number[] = [];
  for (let i = 0, at = 0; i < pages.length; at += pages[i].length + 1, i++) starts.push(at);
  const chapter = zone ? findZoneChapter(text, zone) : null;
  const from = chapter && !chapter.whole ? text.indexOf(chapter.text) : -1;
  open = { text, zone, pages, starts, headings: scanHeadings(text).filter((h) => !h.isToc),
    own: from < 0 ? null : { from: Math.max(text.lastIndexOf('\n', from), text.lastIndexOf(PAGE_BREAK, from)) + 1, to: from + chapter!.text.length, articles: splitArticles(chapter!.text, chapter!.firstPage), others: forOthers(chapter!.text, zone, chapter!.firstPage) } };
  return open;
}
const pageOf = (doc: Document_, at: number) => doc.starts.filter((x) => x <= at).length;

/** Where the line that holds this place of the `tight` page begins. */
function lineStart(page: string, at: number): number {
  let from = 0;
  for (let i = page.indexOf('\n'); i !== -1 && tight(page.slice(0, i + 1)).length <= at; i = page.indexOf('\n', i + 1)) from = i + 1;
  return from;
}

const PAGE_ZONE = /(?:^|\s)(?:[Zz]one|ZONE) ((?:\dAU|AU|U|A|N)[A-Za-z0-9]{0,6}(?: \d)?)$/;
const ARTICLE_ZONE = /(?:^|[\n\f])[ \t]*A(?:RTICLE|rticle)[ \t]+((?:\dAU|AU|U|A|N)[A-Za-z]{0,4})[ \t.-]*\d{1,2}(?!\d)/g;
const BACK_TO_ALL = /(?:^|[\n\f])[ \t]*(?:ANNEXES?|LEXIQUE|GLOSSAIRE|D[ÉE]FINITIONS|Annexes?|Lexique|Glossaire|(?:TITRE|PARTIE|CHAPITRE)[^\n]{0,20}DISPOSITIONS (?:G[ÉE]N[ÉE]RALES|COMMUNES))\b(?![^\n]*\.{4})/;
/** Outside the parcel's chapter: the other zone this place belongs to, or null (a rule for all zones, or one Polis cannot tell). */
function otherZone(doc: Document_, page: number, at: number): string | null {
  const strange = (code: string | undefined) => (code && !sameZone(code.replace(/\s/g, ''), doc.zone) ? code.replace(/\s/g, '') : null);
  const lines = doc.pages[page - 1].split('\n').map((l) => l.trim());
  const edge = [...lines.slice(0, 4), ...lines.slice(-3)].map((l) => PAGE_ZONE.exec(l)?.[1]).find(Boolean);
  if (edge) return strange(edge);
  const from = doc.starts[Math.max(0, page - 4)];
  const near = doc.text.slice(from, at);
  const article = [...near.matchAll(ARTICLE_ZONE)].pop();
  if (article && !BACK_TO_ALL.test(near.slice(article.index))) return strange(article[1]);
  const last = doc.headings.filter((h) => h.index < at).at(-1);
  return last && !BACK_TO_ALL.test(doc.text.slice(last.index, at)) ? strange(last.code) : null;
}

const SECTOR_HEAD = /^(?:[-–•>■*]\s*)?(?:[IVX\d]{1,4}[ .)°-]{1,3})?(?:(?:dans|en|pour)\s+)?(?:(?:les?|la)\s+)?(?:seuls?\s+)?(?:sous[- –])?(?:secteurs?|zones?)\s/i;
/** The last sector heading, or head of a table, above the quote in its article. True when it names others and not this very zone. */
function underOtherSector(doc: Document_, at: number): string | null {
  if (!doc.own || at < doc.own.from || at > doc.own.to) return null;
  const inside = at - doc.own.from;
  const article = doc.own.articles.filter((a) => a.start <= inside).at(-1);
  const lines = doc.text.slice(Math.max(doc.own.from + (article?.start ?? 0), at - 6000), at).split(/[\n\f]/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines.reverse()) {
    if (/^dans\s+(?:l['’]ensemble|toute\s+la)\s/i.test(line)) return null;
    const table = tableCodes(line);
    const codes = table.length ? table : line.length < 140 && (SECTOR_HEAD.test(line) || /:$/.test(line)) ? codesSaid(joined(plain(line))) : [];
    if (!codes.length) continue;
    return !table.length && codes.includes(doc.zone.toLowerCase()) ? null : table.length || !codes.some((c) => covers(c, doc.zone.toLowerCase())) ? line.slice(0, 90) : null;
  }
  return null;
}

/**
 * A row of a table: "UH1 UH2 UH3" above, "≤ 11 m ≤ 14 m ≤ 18 m" below. As many figures as columns: each belongs to its own.
 * Otherwise the person says which column it is in.
 */
function inTable(doc: Document_, page: number, first: number, last: number, n: number, f: TypedFields, errors: Checked['errors'], ticks: Tick[]): 'placed' | null {
  const text = doc.pages[page - 1];
  const head = text.slice(0, text.lastIndexOf('\n', first) + 1).split('\n').map((l) => l.trim()).filter(Boolean).slice(-12).reverse().find((l) => tableCodes(l).length > 1);
  if (!head) return null;
  const codes = tableCodes(head);
  const zone = doc.zone.toLowerCase();
  // The whole row, of which the quote may be a part.
  const from = text.lastIndexOf('\n', first) + 1;
  const end = text.indexOf('\n', last);
  const row = plain(text.slice(from, end < 0 ? undefined : end));
  if (codesSaid(row).length) return null; // each figure has its code beside it
  const unit = UNIT_AFTER[f.unit];
  const figures = figuresIn(row, f.unit === 'R+').filter((x) => !unit || unit.test(row.slice(x.end)));
  if (!figures.length) return null;
  const own = codes.indexOf(zone) >= 0 ? codes.indexOf(zone) : codes.findIndex((c) => covers(c, zone));
  const show = (c: string) => names([c], head);
  if (figures.length !== codes.length) {
    ticks.push({ said: `Tableau : Polis ne sait pas dans quelle colonne est ${f.value.trim()}.`, text: 'Choisissez la colonne :', choices: codes.map(show), answer: own < 0 ? undefined : show(codes[own]) });
    return 'placed';
  }
  if (own < 0) { errors.quote = `Ce tableau n’a pas de colonne pour la zone ${doc.zone} : ${codes.map(show).join(', ')}.`; return null; }
  if (Math.abs(figures[own].n - n) > 1e-9) { errors.quote = `Dans ce tableau, le nombre du secteur ${show(codes[own])} est ${String(figures[own].n).replace('.', ',')}, pas ${f.value.trim()}.`; return null; }
  ticks.push({ said: `Tableau : Polis lit ${f.value.trim()} dans la colonne ${show(codes[own])}.`, text: 'J’ai vérifié la colonne.' });
  return 'placed';
}

/** "UC 10" for "ARTICLE UC 10.2", "10" or "10.2": the same article, or the one that holds it. */
function sameArticle(typed: string, ref: string): boolean {
  const cut = (x: string) => ({ zone: /^([0-9]?[a-z]+)/.exec(x)?.[1] ?? '', nums: (x.replace(/^[0-9]?[a-z]+/, '').match(/\d+/g) ?? []).join('.') });
  const [a, b] = [typed, ref].map((x) => cut(plain(x).toLowerCase().replace(/^art(?:icle|\.)? ?/, '').replace(/^zone /, '').replace(/ /g, '')));
  return !!a.nums && a.nums === b.nums && (!a.zone || !b.zone || a.zone === b.zone);
}

// --- the whole check -------------------------------------------------------------

type Where = { tierA: Pick<ParcelDossier['tierA'], 'zoneCode' | 'planRules' | 'prescriptions'>; zones?: ParcelDossier['zones'] };

/** What the figure says, and of what. Stops the rule, or adds boxes to tick. `placed`: the column of a table already says whose figure it is. */
function checkMeaning(f: TypedFields & { key: RuleKey }, zone: string, placed: boolean, errors: Checked['errors'], notes: string[], ticks: Tick[]): void {
  const quote = joined(plain(f.quote));
  const stop = (why: string) => { errors.quote ??= why; };
  const mine = f.unit === 'texte' ? undefined : figureOf(quote, f);
  const code = zone.toLowerCase();
  const said = codesSaid(quote);

  if (zone && sectorsIn(quote).some((c) => c.except && leavesOut(c, code) && (!mine || c.at < mine.at))) return stop(`La citation exclut la zone ${zone}. Prenez la phrase qui vise votre parcelle.`);
  if (mine) {
    const [from, to] = clauseAt(quote, mine.at);
    const unit = UNIT_AFTER[f.unit];
    const [before, after] = [quote.slice(from, mine.at), quote.slice(mine.end, to)];
    // Whose figure is it: the sector printed right after it, else the last one before it.
    const figures = figuresIn(quote, f.unit === 'R+');
    const tail = after.slice(0, (figures.find((x) => x.at > mine.at && x.at < to)?.at ?? to) - mine.end);
    const next = sectorsIn(tail).find((c) => !c.except && c.at < 60);
    const previous = figures.filter((x) => x.at < mine.at && x.at >= from).at(-1);
    const head = quote.slice(from, mine.at);
    const taken = previous && sectorsIn(quote.slice(previous.end, mine.at)).some((c) => c.at < 40);
    const beside = NEIGHBOUR.test(head);
    const local = beside ? undefined : sectorsIn(head).filter((c) => !c.except).pop();
    const alone = beside ? [] : codesSaid(quote.slice(Math.max(from, figures.filter((x) => x.at < mine.at && (!unit || unit.test(quote.slice(x.end)))).at(-1)?.end ?? 0), mine.at));
    const whose = next ? [...(next.only ?? []), ...next.codes] : taken ? [] : local && !codesSaid(head.slice(local.end)).length ? [...(local.only ?? []), ...local.codes] : alone;
    if (zone && whose.length && !whose.some((c) => covers(c, code))) return stop(`Dans la citation, ce nombre est celui du secteur ${names(whose, quote)}, pas de la zone ${zone}.`);
    if (CONDITION.test(before)) return stop(`Dans la citation, ${f.value.trim()} fait partie d’une condition (« si », « lorsque »). Ce n’est pas la règle.`);

    const clause = quote.slice(from, to);
    const own = OWN[f.key]!;
    const thing = apart(before + tail);
    if (thing) return stop(`Cette phrase parle d’autre chose (« ${thing} »), pas de la règle « ${labelOf(f.key)} ».`);
    const foreign = FOREIGN.exec(clause);
    if (foreign && !(f.key === 'hauteur_max_m' ? BUILDING : own).test(clause)) return stop(`Cette phrase parle d’autre chose (« ${foreign[0]} »), pas de la règle « ${labelOf(f.key)} ».`);
    if (!own.test(quote)) {
      const other = (Object.keys(OWN) as RuleKey[]).find((k) => SUBJECT[k] !== SUBJECT[f.key] && !(f.key === 'hauteur_max_m' && k === 'niveaux_max')
        && !(k === 'hauteur_max_m' && SETBACK.has(f.key) && /retrait|recul|distance|implant/i.test(quote)) // "un retrait au moins égal à la moitié de la hauteur, avec un minimum de 2 mètres"
        && OWN[k]!.test(quote)); // "R+1+couronnement, correspondant à 9 mètres"
      if (other) return stop(`La citation parle de ${SUBJECT[other]}, pas de ${SUBJECT[f.key]}. Changez la règle, ou la citation.`.replaceAll('de les ', 'des ').replaceAll('de le ', 'du '));
      notes.push(`Le sujet de la règle (${SUBJECT[f.key]}) n’est pas dans la citation.`);
    }
    const measured = f.unit === 'm' && MEASURED.exec(before);
    if (measured) return stop(`Dans la citation, ce nombre mesure autre chose (« ${measured[1]} »).`);
    const bound = boundOf(clause, before, after);
    if (HIGHEST.has(f.key) && bound === 'min') return stop(`Dans la citation, ce nombre est un minimum. La règle « ${labelOf(f.key)} » demande un maximum.`);
    if (LOWEST.has(f.key) && bound === 'max') return stop(`Dans la citation, ce nombre est un maximum. La règle « ${labelOf(f.key)} » demande un minimum.`);

    const same = figures.filter((x) => !unit || unit.test(quote.slice(x.end)));
    const beforeMine = same.filter((x) => x.at < mine.at).at(-1);
    // Its own point of measure, not one said for several figures.
    const measured_ = levelsIn(tail).length === 1 || (same.length > 1 && levelsIn(quote.slice(beforeMine?.end ?? from, mine.at)).length === 1 && !levelsIn(tail).length && !!beforeMine);
    if (f.key === 'hauteur_max_m') {
      const at = levelsIn(tail).length ? levelsIn(tail) : levelsIn(before);
      const level = at.length === 1 || !levelsIn(tail).length ? at.at(-1) : at.join(' et ');
      if (level) ticks.push({ said: `Hauteur mesurée ${level}.`, text: 'J’ai vérifié ce point de mesure.' });
      else notes.push('La citation ne dit pas où la hauteur est mesurée : à l’égout, à l’acrotère ou au faîtage ? Cherchez-le dans l’article.');
    }
    const values = [...new Set(same.map((x) => x.n))];
    // Not asked again when its sector, its level or its column tells it from the others.
    if (values.length > 1 && !placed && !(zone && whose.length) && !(f.key === 'hauteur_max_m' && measured_)) ticks.push({ said: `La citation donne plusieurs nombres : ${values.slice(0, 6).map((n) => String(n).replace('.', ',')).join(' ; ')}.`, text: `${f.value.trim()} est celui de ma parcelle.` });
  }
  if (zone && said.length) {
    if (!said.some((c) => covers(c, code))) {
      if (!mine) return stop(`La citation vise le secteur ${names(said, quote)}, pas la zone ${zone}.`);
      ticks.push({ ...SECTOR, said: `La citation nomme un autre secteur : ${names(said, quote)}.` });
    } else if (said.length > 1) ticks.push({ ...SECTOR, said: `La citation nomme plusieurs secteurs : ${names(said, quote)}.` });
  }
}
/** "en cas de terrain contigu aux secteurs UMd et UMe": those are next door. */
const NEIGHBOUR = /(?:contigu\p{L}*|limitrophes?|voisin\p{L}*|jouxt\p{L}*|bordure) (?:aux?|avec|des?|du|en|la|les?|l')(?!\p{L})[^:]*secteurs?/iu;
const SECTOR = { text: 'J’ai vérifié que cette règle vaut pour le secteur de ma parcelle.', special: true as const };

/** Checks what was typed against the text of the document, page by page. */
export function checkTyped(f: TypedFields, text: string | undefined, d: Where): Checked {
  const errors: Checked['errors'] = {};
  const notes: string[] = [];
  const ticks: Tick[] = [];
  const zone = d.tierA.zoneCode ?? '';
  if (!KEYS.has(f.key)) errors.key = 'Choisissez la règle.';
  else if (!UNITS[f.key as RuleKey].includes(f.unit)) errors.unit = 'Choisissez l’unité.';
  if (!f.article.trim()) errors.article = 'Indiquez l’article, par exemple UC 10 ou 2.5.';
  else if (f.article.length > MAX.article || !/^[\p{L}\p{N} .,:°'’()/-]+$/u.test(f.article.trim())) errors.article = 'Écrivez seulement le numéro ou le nom court de l’article.';
  const quote = tight(f.quote);
  if (!f.quote.trim()) errors.quote = 'Recopiez la phrase exacte du règlement.';
  else if (f.quote.length > MAX.quote) errors.quote = `Citation trop longue (${f.quote.length} caractères, ${MAX.quote} au plus). Gardez la phrase qui donne la règle.`;
  else if (plain(f.quote).length < 20 || plain(f.quote).split(' ').length < 4) errors.quote = 'Citation trop courte. Recopiez la phrase entière.';
  const page = /^\d{1,5}$/.test(f.page.trim()) ? Number(f.page) : 0;
  if (!f.page.trim()) errors.page = 'Indiquez la page du PDF.';
  else if (!page) errors.page = 'Écrivez seulement le numéro de la page du PDF.';
  let value: RuleValue | undefined;
  if (!f.value.trim()) errors.value = 'Indiquez la valeur écrite dans le règlement.';
  else if (f.value.length > MAX.value) errors.value = `Valeur trop longue (${MAX.value} caractères au plus).`;
  else if (!errors.key && !errors.unit) value = readValue(f, errors);

  let scan: true | undefined;
  let column: 'placed' | null = null;
  const exceptions = new Map<string, string>(); // where → its words
  const exception = (where: string, text: string, re = THEN_WORDS) => { const words = wordsOf(text, re); if (!words || ![...exceptions.values()].includes(words)) exceptions.set(where, words); };
  if (page && !errors.quote) {
    const doc = text?.includes(PAGE_BREAK) || text === ONE_PAGE ? documentOf(text!, zone) : null;
    if (!doc) errors.quote = NO_TEXT;
    else if (page > doc.pages.length) errors.page = `Le document a ${doc.pages.length} pages. Prenez le numéro donné par le lecteur PDF, pas celui imprimé sur la feuille.`;
    else if (!doc.pages.some(hasText)) scan = true;
    else {
      const { pages, starts, own } = doc;
      const isOwn = (at: number) => !!own && at >= own.from && at < own.to;
      const body = tight(pages[page - 1]);
      const at = locate(body, quote);
      if (typeof at === 'number') {
        const place = starts[page - 1] + lineStart(pages[page - 1], at);
        const raw = pages[page - 1];
        const [first, last] = [rawAt(raw, at + 1) - 1, rawAt(raw, at + quote.length)];
        if (THEN.test(body.slice(Math.max(0, at - 200), at))) exception('juste avant la citation', raw.slice(rawAt(raw, Math.max(0, at - 200)), first).replace(at > 200 ? /^\S*\s/ : /^/, ''));
        const rest = body.slice(at + quote.length);
        // Past the foot of this page, and the head of the next.
        if (THEN.test(rest.slice(0, 300))) exception('juste après la citation', raw.slice(last, rawAt(raw, at + quote.length + 300)));
        else if (rest.length < 300 && THEN.test(tight(pages[page] ?? '').slice(0, 400))) exception('au début de la page suivante', (pages[page] ?? '').slice(0, rawAt(pages[page] ?? '', 400)));
        const mine = f.unit === 'texte' ? undefined : figureOf(plain(f.quote), f);
        if (mine) {
          const said = plain(f.quote);
          const past = said.length - mine.end;
          const before = `${mine.at < 80 ? `${plain(raw.slice(Math.max(0, first - 80 + mine.at), first))} ` : ''}${said.slice(Math.max(0, mine.at - 80), mine.at)}`.split(/[.;](?= )/).pop()!;
          const after = `${said.slice(mine.end, mine.end + 60)}${past < 60 ? ` ${plain(raw.slice(last, last + 60 - past))}` : ''}`.split(/[.;](?= |$)/)[0];
          const around = before + said.slice(mine.at, mine.end) + after;
          if (NEAR.test(around)) exception('près du nombre', around, NEAR);
          if (zone) column = inTable(doc, page, first, last, mine.n, f, errors, ticks);
        }
        if (zone && !isOwn(place)) {
          const other = otherZone(doc, page, place);
          if (other) errors.page = `La page ${page} est dans le chapitre de la zone ${other}, pas de la zone ${zone}.`;
          else if (!own) ticks.push({ said: `Polis n’a pas trouvé le chapitre de la zone ${zone} dans ce document.`, text: 'J’ai vérifié que cette page vaut pour ma zone.' });
          else ticks.push({ said: `La page ${page} n’est pas dans le chapitre de la zone ${zone} (p. ${pageOf(doc, own.from + 1)} à ${pageOf(doc, own.to - 1)}).`, text: 'Cette disposition générale s’applique à ma zone.' });
        }
        const above = column ? null : underOtherSector(doc, place);
        if (above) ticks.push({ ...SECTOR, said: `Au-dessus de la citation, un titre nomme d’autres secteurs : « ${above} ».` });
        else if (!column && own?.others.some((r) => r.key === f.key && r.page === page && tight(r.quote).includes(quote.slice(0, 60)))) ticks.push({ ...SECTOR, said: 'Ce passage semble écrit pour un secteur ou un cas particulier.' });
        const inside = place - (own?.from ?? 0);
        const holds = own && isOwn(place) ? own.articles.filter((a) => a.start <= inside + 1 && inside < a.end) : [];
        const wanted = plain(f.article);
        if (!holds.some((a) => sameArticle(wanted, a.ref))) ticks.push({ said: `Polis n’a pas retrouvé le numéro d’article « ${wanted} »${holds.length ? ` ; il lit ${holds.at(-1)!.ref}` : ''}.`, text: 'J’ai vérifié le numéro dans le document.' });
      } else if (at === 'cut') errors.quote = 'La citation coupe un nombre. Recopiez-le en entier.';
      else if (!hasText(pages[page - 1])) errors.page = `La page ${page} n’a pas de texte lisible (plan, image ou page blanche). Polis ne peut pas y contrôler une citation.`;
      else {
        const found = pages.flatMap((p, i) => { const x = i === page - 1 ? null : locate(tight(p), quote); return typeof x === 'number' ? [{ n: i + 1, at: starts[i] + lineStart(p, x) }] : []; });
        // The same sentence often stands in the chapter of every zone: the parcel's own first.
        const mine = found.filter((x) => isOwn(x.at));
        const elsewhere = (mine.length ? mine : found).slice(0, 3).map((x) => x.n);
        errors[elsewhere.length ? 'page' : 'quote'] = elsewhere.length
          ? `Cette citation n’est pas à la page ${page} du PDF. Elle est ${elsewhere.length > 1 ? `aux pages ${elsewhere.slice(0, -1).join(', ')} et ${elsewhere.at(-1)}` : `à la page ${elsewhere[0]}`}.`
          : `Cette citation n’est pas à la page ${page} du PDF. Recopiez les mots exacts, en un seul morceau.`;
      }
    }
  }
  if (value !== undefined && !errors.quote && !errors.page) {
    checkMeaning(f as TypedFields & { key: RuleKey }, zone, !!column, errors, notes, ticks);
    if (hasException(f.quote)) exception('dans la citation', f.quote);
    if (exceptions.size) ticks.push({ said: `Exception ou condition ${[...exceptions].map(([where, words]) => `${where}${words && ` : « ${words} »`}`).join(' ; ')}.`, text: 'Je l’ai lue. Elle ne change pas la valeur pour ma parcelle.' });
    const plan = planText(d.tierA.planRules, f.key as RuleKey);
    if (plan) ticks.push({ said: plan.length > 400 ? `${plan.slice(0, 399)}…` : plan, text: 'J’ai comparé avec le plan. La valeur reste juste.' });
    if (d.tierA.prescriptions.some((p) => /\bOAP\b|orientations? d.am[ée]nagement/i.test(p))) ticks.push({ said: 'La parcelle est dans une orientation d’aménagement (OAP).', text: 'J’ai lu cette OAP. La valeur reste juste.' });
    const zones = [...new Set((d.zones ?? []).filter((z) => !z.limitOnly).map((z) => z.zoneCode ?? '?'))];
    if (zones.length > 1) ticks.push({ said: `La parcelle est sur ${zones.length} zones : ${zones.join(', ')}.`, text: `Cette règle vaut pour la partie en zone ${zone} seulement.` });
    if (/^\s*[a-zà-ÿ]/.test(f.quote)) notes.push('La citation commence au milieu d’une phrase. Lisez le début : il peut limiter la règle.');
    if (f.unit === 'coefficient' && !/coefficient|C\.?E\.?S/i.test(f.quote)) notes.push('Le mot « coefficient » n’est pas dans la citation. Vérifiez l’unité.');
  }
  return { errors, notes, ticks: Object.keys(errors).length ? [] : merged(ticks), ...(Object.keys(errors).length ? {} : { value, ...(scan ? { scan } : {}) }) };
}
const hasText = (page: string) => (page.match(/\p{L}/gu)?.length ?? 0) >= 40;
/** One box for the sector, whatever the reasons. */
const merged = (ticks: Tick[]): Tick[] => {
  const sector = ticks.filter((t) => t.special);
  return sector.length < 2 ? ticks : [...ticks.filter((t) => !t.special), { ...sector[0], said: sector.map((t) => t.said).join(' ') }];
};

// --- a passage looked for ----------------------------------------------------------

export interface Passage { page: number; message: string }

/** Where pasted words stand in the official document: the page and its zone. Never what they say. */
export function findPassage(text: string, zone: string, words: string): Passage | string {
  const quote = tight(words);
  if (plain(words).split(' ').length < 4) return 'Collez une phrase, ou au moins quatre mots qui se suivent.';
  const doc = documentOf(text, zone);
  const found = doc.pages.flatMap((p, i) => { const at = locate(tight(p), quote); return at === null ? [] : [{ page: i + 1, at: doc.starts[i] + lineStart(p, at === 'cut' ? 0 : at) }]; });
  if (!found.length) return 'Ce passage n’est pas dans le règlement publié au Géoportail de l’urbanisme. Collez moins de mots, d’une seule page, sans les modifier.';
  const { own } = doc;
  const mine = found.filter((x) => own && x.at >= own.from && x.at < own.to);
  const [{ page, at }] = mine.length ? mine : found;
  // A zone is named only when its own chapter, found the same way as the parcel's, holds this place.
  const printed = /ZONE [^\n()]{3,60}\(([A-Z]{1,5})\)/.exec(doc.pages[page - 1].slice(0, 300))?.[1]; // Paris, at the head of each page
  const codes = [...new Set([...(printed ? [printed] : []), ...doc.headings.filter((h) => h.index <= at).map((h) => h.code).reverse()])].filter((c) => c !== zone).slice(0, 6);
  const other = mine.length ? null : codes.find((code) => {
    const c = findZoneChapter(text, code);
    const from = c.whole ? -1 : text.indexOf(c.text);
    return from >= 0 && at >= from && at < from + c.text.length;
  });
  const more = (mine.length ? mine : found).slice(1, 6).map((x) => x.page);
  return { page, message: `Page ${page} du PDF. ${mine.length ? `Ce passage est dans le chapitre de votre zone ${zone}.` : other ? `Ce passage est dans le chapitre d’une autre zone : ${other}. Il ne vaut pas pour votre zone ${zone}.` : `Ce passage n’est pas dans le chapitre de votre zone ${zone}.`}${more.length ? ` Il est aussi p. ${more.join(', ')}.` : ''}` };
}

export const NO_TEXT = 'Polis ne peut pas contrôler cette citation : récupérez d’abord le règlement (« Récupérer via le GPU »).';

type Place = Pick<ParcelDossier, 'parcel' | 'tierA'>;

/** Why no rule can be typed on this parcel, or null. */
export function cannotType(d: Place): string | null {
  if (isUnreadPsmv(d)) return 'Cette parcelle est dans un site patrimonial (PSMV) : Polis ne peut pas contrôler une citation de ce règlement.';
  if (d.tierA.isRnu || d.tierA.documentType === 'CC') return 'Il n’y a pas de règlement local écrit ici.';
  if (givesFigures(d)) return 'Dans cette ville, Polis lit le règlement : retenez la valeur dans l’extrait.';
  return d.tierA.gpuDocId && d.tierA.zoneCode ? null : 'Le Géoportail de l’urbanisme ne donne pas de document ou de zone pour cette parcelle.';
}

/** The typed rules of a parcel, checked again: against its town, its document and the words of the page. */
export function judgeTyped(d: Place & Pick<ParcelDossier, 'zones'>, entries: KeptRule[], text: string | undefined): TypedState[] {
  const closed = cannotType(d);
  return entries.map((entry): TypedState => {
    const unused = (why: string | undefined, more: Partial<TypedState> = {}): TypedState => ({ entry, why, notes: [], ticks: [], ...more });
    if (closed) return unused(closed);
    if (entry.documentId !== d.tierA.gpuDocId) return unused('Le règlement a changé depuis cette saisie. Relisez l’article dans le nouveau document.');
    if (entry.zoneCode !== d.tierA.zoneCode) return unused(`Cette règle a été saisie pour la zone ${entry.zoneCode}. La parcelle est maintenant en zone ${d.tierA.zoneCode}.`);
    if (!text) return unused(NO_TEXT);
    const { errors, value, scan, notes, ticks } = checkTyped(entry, text, d);
    const [error] = Object.values(errors);
    if (error || value === undefined) return unused(error);
    if (scan) return unused(SCANNED, { entry: { ...entry, confirmed: false }, scan });
    // Confirmed only with every box Polis asks for today.
    const confirmed = entry.confirmed && ticks.every((t) => entry.ticks?.includes(t.said));
    const spec = RULE_CATALOG.find((s) => s.key === entry.key)!;
    const rule = validateRule({
      key: entry.key, label: spec.label, unit: spec.unit, tier: 'B', value, provenance: 'confirmed', confirmed, atTable: entry.atTable,
      citation: { quote: entry.quote.trim(), article: entry.article.trim(), page: Number(entry.page), documentId: entry.documentId, documentTitle: d.tierA.partition, url: d.tierA.citation.url },
      note: [...ticks.map((t) => t.said), ...notes].join(' ') || undefined, special: ticks.some((t) => t.special) || undefined, typed: true,
    });
    return rule.value === null ? unused('La valeur n’est pas possible pour cette règle.') : { entry: { ...entry, confirmed }, notes, ticks, rule };
  });
}

/** The rules of the parcel as everyone must read them: those of Polis, and over them those a person typed and confirmed. */
export function rulesOf(d: Pick<ParcelDossier, 'rules' | 'typed'>): PluRule[] {
  return d.rules.map((r) => {
    const mine = d.typed?.find((t) => t.entry.key === r.key && t.entry.confirmed && t.rule)?.rule;
    return mine ? { ...mine, readings: r.readings } : r;
  });
}

/** Written wherever the value is. Empty for a rule Polis read. */
export const typedMark = (r: Pick<PluRule, 'typed'>): string => (r.typed ? TYPED : '');
export const typedLabel = (t: { key: string }): string => labelOf(t.key);

// --- keeping -------------------------------------------------------------------

/** From a file or the browser: only known fields, each of a known length. Throws when it is not a list of typed rules. */
export function readTyped(v: unknown): TypedRule[] {
  const bad = () => new Error('règles saisies');
  if (!Array.isArray(v) || v.length > KEYS.size) throw bad();
  const out = v.map((x: unknown): TypedRule => {
    if (typeof x !== 'object' || x === null) throw bad();
    const o = x as Record<string, unknown>;
    const s = (k: string, max: number): string => { const t = o[k]; if (typeof t !== 'string' || !t.trim() || t.length > max || /[\u0000-\u0008\u000e-\u001f]/.test(t)) throw bad(); return t; };
    const key = s('key', 40);
    if (!KEYS.has(key)) throw bad();
    return { key: key as RuleKey, value: s('value', MAX.value), unit: s('unit', MAX.unit), article: s('article', MAX.article), page: s('page', MAX.page), quote: s('quote', MAX.quote), documentId: s('documentId', 120), zoneCode: s('zoneCode', 40) };
  });
  if (new Set(out.map((x) => x.key)).size !== out.length) throw bad();
  return out;
}

/** For a file: who confirmed stays out of it. */
export const toFile = (rules: KeptRule[]): (TypedRule & { origin: string })[] =>
  rules.map(({ confirmed: _, atTable: __, ticks: ___, ...entry }) => ({ ...entry, origin: TYPED }));

const same = (a: TypedRule, b: TypedRule) => (['key', 'value', 'unit', 'article', 'page', 'quote', 'documentId', 'zoneCode'] as const).every((k) => a[k] === b[k]);
/** A file confirms nothing: its rules wait for a person, unless that very rule was already confirmed in this browser. */
export const fromFile = (list: TypedRule[], mine: KeptRule[]): KeptRule[] => list.map((x) => mine.find((m) => same(m, x)) ?? { ...x, confirmed: false });

/** By project: what a person confirmed in theirs is not confirmed in another one. */
const KEY = (parcelId: string, store: Storage) => `polis.saisie.${workKey(parcelId, store)}`;
export function loadTyped(parcelId: string, store: Storage = localStorage): KeptRule[] {
  try {
    const raw = JSON.parse(store.getItem(KEY(parcelId, store)) ?? '[]') as Partial<KeptRule>[];
    return readTyped(raw).map((r, i) => ({ ...r, confirmed: raw[i].confirmed === true, ...(raw[i].atTable === true ? { atTable: true as const } : {}),
      ...(Array.isArray(raw[i].ticks) ? { ticks: raw[i].ticks!.filter((t) => typeof t === 'string').slice(0, 12) } : {}) }));
  } catch {
    return [];
  }
}
/** False when the browser could not keep them. */
export function saveTyped(parcelId: string, list: KeptRule[], store: Storage = localStorage): boolean {
  if (list.length) return keep(KEY(parcelId, store), JSON.stringify(list), store);
  store.removeItem(KEY(parcelId, store));
  return true;
}

/** One page, without text: there is no page break to show that pages were counted. */
const ONE_PAGE = ' ';
// A scanned document has no text at all: only its number of pages is kept, so that a note can still be written, for the teacher to check.
const SCAN = (id: string) => `polis.scan.${id}`;
export const keepScan = (gpuDocId: string, pages: number): void => { if (pages > 0) keep(SCAN(gpuDocId), String(pages)); };
export function scanText(gpuDocId: string, store: Storage = localStorage): string | undefined {
  const n = Number(store.getItem(SCAN(gpuDocId)));
  return Number.isInteger(n) && n > 0 && n < 5000 ? (n === 1 ? ONE_PAGE : PAGE_BREAK.repeat(n - 1)) : undefined;
}
