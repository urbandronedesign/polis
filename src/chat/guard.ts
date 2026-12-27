/**
 * PLU trust rule applied to the model's words. The model is never a source, so each
 * sentence is checked against what the tools returned, and withheld when it
 *  - states a règlement rule whose figures or article are not in an extract that was read;
 *  - gives a figure that no tool returned and the user did not type;
 *  - gives a capacity or a GO / NO-GO verdict, which Polis does not compute;
 *  - says a rule is retained, confirmed or validated, when the person has not retained that rule;
 *  - quotes words that are in no text that was read;
 *  - forbids, allows or imposes something the extract does not speak of;
 *  - turns a maximum into a minimum, moves it from the eaves to the ridge, gives it to another sector, or
 *    says "partout" when the extract has an exception.
 * An exception the answer leaves out is written under it by Polis (`conditions`).
 *
 * A net, not a proof: it cannot tell whether an extract applies to the project. That is
 * why the extracts themselves are shown beside every answer. Pure, unit-tested.
 */

import type { ChatSource } from './tools';

export interface Evidence {
  question: string;
  /** Everything the user typed in the conversation. */
  userText: string[];
  /** Everything the tools returned in the conversation, as the model saw it. */
  toolText: string[];
  /** Extracts for the parcel now open. `turn` = read for this very question. */
  extracts: { source: ChatSource; turn: boolean }[];
}

export type Refusal = 'regle' | 'chiffre' | 'capacite' | 'statut' | 'citation';
export type Piece = { text: string; refused?: undefined } | { refused: Refusal; text?: undefined };
export interface Checked {
  lines: Piece[][];
  /** Extracts that back the figures or articles of the answer. */
  cited: ChatSource[];
  /** Exceptions and conditions of those extracts, word for word, that the answer does not repeat. */
  conditions: string[];
}

export const REFUSED: Record<Refusal, string> = {
  regle: 'une règle sans extrait qui la porte, donc non déterminée',
  chiffre: 'un chiffre qui ne vient d’aucune donnée de Polis',
  capacite: 'une capacité ou un verdict, que Polis ne calcule pas',
  statut: 'une règle dite retenue ou confirmée, alors que vous ne l’avez pas retenue',
  citation: 'une citation qui n’est pas dans les textes lus',
};

const TOPIC = /hauteur|emprise|\bCES\b|recul|retrait|alignement|limites?\s+s[ée]parative|pleine\s+terre|espaces?\s+(?:verts?|libres?)|v[ée]g[ée]talis|stationnement|parking|places?\s+de|destinations?|gabarit|fa[çc]ade|toitures?|cl[ôo]tures?|surface\s+de\s+plancher|densit[ée]|prospect|construct|b[âa]timents?|niveaux|[ée]tages?|logements?|commerces?|bureaux/i;
const NORM = /maxi|mini|\bmax\b|\bmin\b|limit|autoris|interdi|permi[st]|permet|admis|obligat|impos(?!sible)|exig|\bdoi(?:t|vent)\b|\bpeu(?:t|vent)\b|\bfaut\b|plafon|r[ée]glement|au\s+(?:moins|plus)|d[ée]pass|exc[ée]de|jusqu|\bpossible|applicable|s[’']appliqu|conforme|respect/i;
const LEGAL = /\bPLUi?\b|r[èe]glement|\barticle\b|\bart\.|\bzone\s+[0-9]?[AUN]/i;
const DISCLAIM = /non\s+(?:d[ée]termin|r[ée]cup[ée]r|disponible|confirm|retenu|lue?s?\b|affich)|\b(?:pas|aucune?|jamais|ni)\b[^.]*(?:d[ée]termin|r[ée]cup[ée]r|trouv|source|extrait|confirm|retenu|disponible|lue?s?\b|calcul|donn[ée]e|ouvert|avis)|\bne\s+(?:peux|sais|dispose|connais)|\bn[’']ai\s+pas|\bcalcule(?:nt)?\s+(?:pas|ni)|\bsi\s+vous\s+avez\s+(?:vu|lu)|\bd[ée]pend/i;
/** "Interdit, mais non confirmé" is still a claim. */
const CLAIM = /interdi|autoris|permis|obligat|impos(?!sible)|exig/i;
/** Said of anything at all: antennas, camping… */
const BANS = /interdi(?:t|s)|prohib|autoris(?:e|[ée]e?s?)(?![\wà-ÿ])/i;
/** What a rule can forbid or impose without naming one of the topics above. */
const WORKS = /servitude|prescription|sur[ée]l[ée]v|extension|d[ée]moli|piscine|arbres?|balcon|sous-sol|terrain|parcelle/i;
const DRAWING = /dessin|\batelier\b/i;
const CAPACITY = /\bNO[- ]?GO\b|(?:^|[\s:*«])GO(?=[\s.,!*»]|$)|(?:capacit[ée]|surface|potentiel|droits?)\s+(?:[àa]\s+)?(?:construct\w+|construire|b[âa]tir|r[ée]siduel\w*)|bilan\s+(?:promoteur|financier)|charge\s+fonci[èe]re|faisabilit[ée]|\b(?:in)?faisable/i;

// --- figures -----------------------------------------------------------------

const WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12,
  quinze: 15, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100,
};
const UNITS: [string, string][] = [
  ['m2', 'm²|m2|m[èe]tres?\\s+carr[ée]s?'], ['m/s', 'm/s'], ['km', 'km'], ['mm', 'mm'], ['m', 'm(?![\\wà-ÿ²/])|m[èe]tres?'], ['%', '%|pour\\s+cent'],
  ['niveaux', 'niveaux?|[ée]tages?'], ['places', 'places?'], ['logements', 'logements?'], ['°', '°'], ['h', 'h(?![\\wà-ÿ])|heures?'],
];
const UNIT = UNITS.map(([, re]) => re).join('|');
const FIGURE = new RegExp(
  `(?:(R\\+\\d+)|(?<![\\wà-ÿ.,])(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)(?:\\s*(${UNIT}))?|(?<![\\wà-ÿ])(${Object.keys(WORDS).join('|')})\\s+(${UNIT}))`, 'gi');

export interface Figure { value: number; unit: string | null; decimals: number }

export function figures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const m of text.matchAll(FIGURE)) {
    const unitText = m[3] ?? m[5];
    const unit = unitText ? UNITS.find(([, re]) => new RegExp(`^(?:${re})$`, 'i').test(unitText))?.[0] ?? null : null;
    if (m[1]) out.push({ value: Number(m[1].slice(2)), unit: 'R+', decimals: 0 });
    else if (m[4]) out.push({ value: WORDS[m[4].toLowerCase()], unit, decimals: 0 });
    else {
      const s = m[2].replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
      out.push({ value: Number(s), unit, decimals: s.split('.')[1]?.length ?? 0 });
    }
  }
  return out;
}

const REF = /(?:\b(?:articles?|art\.?)\s*)((?:[0-9]?[A-Z]{1,4}[a-z0-9]{0,3}[ .-]?)?\d{1,2}(?:\.\d{1,2})*)|\b((?:(?:[0-9]?AU|U[A-Z]{1,3})[a-z]?[ .]|[NA]\.)\d{1,2}(?:\.\d{1,2})*)\b/g;
/** References, pages, dates and list numbers are not rule values. */
const LINK = /https?:\/\/[^\s)»"]+/g;
const withoutRefs = (s: string) => s
  .replace(LINK, ' ')
  .replace(REF, ' ')
  .replace(/\b(?:p\.|pages?)\s*\d+(?:\s*(?:[-–à]|et)\s*\d+)*/gi, ' ')
  .replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b\d{1,2}(?:er)?\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)(?:\s+\d{4})?/gi, ' ')
  .replace(/^\s*\d+[.)]\s/, ' ')
  .replace(/\b\d[°º]\s/g, ' ');

const refs = (s: string) => [...s.matchAll(REF)].map((m) => tight(m[1] ?? m[2]));
const tight = (s: string) => s.replace(/[\s.-]/g, '').toLowerCase();

/** "B.1.2.1 des dispositions communes…" is cited as B.1.2.1. */
const refOf = (s: ChatSource) => tight((s.article ?? '').split(/\s+des\s+/)[0]);

const sameFigure = (a: Figure, b: Figure) => a.value === b.value && (!a.unit || a.unit === b.unit);
const sourceText = (s: ChatSource) => withoutRefs(`${s.quote ?? ''} ${s.value ?? ''}`);

// --- exceptions and conditions -----------------------------------------------------

const CONDITION = /(?<![\wà-ÿ])(?:sauf|except[ée]e?s?|hormis|toutefois|[àa]\s+l[’']exception|sous\s+r[ée]serve|[àa]\s+condition|lorsqu(?:e(?![\wà-ÿ])|[’'])|(?:en|dans\s+les?)\s+(?:sous-)?secteurs?)(?![\wà-ÿ])/i;

/** What limits a rule, word for word: from "sauf", "toutefois", "lorsque"… to the end of its sentence. */
export function conditionsOf(text: string): string[] {
  return [...new Set(sentences(text.replace(/\s+/g, ' ').trim()).flatMap((s) => {
    const at = CONDITION.exec(s)?.index;
    const clause = at === undefined ? '' : s.slice(at).replace(/[\s.;:,]+$/, '');
    return clause ? [clause.length > 400 ? `${clause.slice(0, 400).replace(/\s+\S*$/, '')} […]` : clause] : [];
  }))];
}
/** `before` counts when it leads into the extract: "Toutefois, en secteur UBa :". */
const limitsOf = (s: ChatSource): string[] => (s.kind !== 'extrait' ? [] : s.conditions ?? conditionsOf([/:\s*$/.test(s.before ?? '') ? s.before : '', s.quote].filter(Boolean).join(' ')));

/** The answer says it too: in the same words, or with its figures, its sectors and most of its words. */
function repeats(answer: string, clause: string): boolean {
  const said = pad(answer);
  const parts = clause.replace(/\s*\[…\]$/, '');
  if (said.includes(` ${fold(parts)} `)) return true;
  const has = fold(parts).split(' ').filter((w) => w.length > 3 || /\d/.test(w));
  const known = figures(withoutRefs(answer));
  return CONDITION.test(answer) && figures(withoutRefs(parts)).every((f) => known.some((g) => sameFigure(f, g)))
    && sectorsIn(parts).every((c) => sectorsIn(answer).includes(c)) && has.filter((w) => said.includes(` ${stem(w)}`)).length >= 0.6 * has.length;
}

const EVERYWHERE = /sans\s+(?:aucune\s+)?exception|(?<![\wà-ÿ])partout(?![\wà-ÿ])|(?:dans|pour|en)\s+tous\s+(?:les\s+)?(?:secteurs|cas)|dans\s+toute\s+la\s+zone|quels?\s+que\s+soi(?:t|ent)\s+les?\s+secteurs?/i;
/** Not "pas partout", nor "partout, sauf en secteur UBa". */
function saysEverywhere(sentence: string): boolean {
  const m = EVERYWHERE.exec(sentence);
  return !!m && !/(?<![\wà-ÿ])(?:pas|ni|non)\s+(?:\S+\s+){0,2}$/i.test(sentence.slice(0, m.index)) && !CONDITION.test(sentence.slice(m.index + m[0].length));
}

// --- maximum or minimum, eaves or ridge, which sector ---------------------------------

const MIN = /\bminim|\bau moins\b|\bmin\b|\b(?:pas|sans|ni|ne)\b.{0,40}\binferieur|\bsuperieure?s? ou egale?/;
const MAX = /\bmaxim|\bau plus\b|\bmax\b|\bexced|\bdepass|\b(?:pas|sans|ni|ne)\b.{0,40}\bsuperieur|\binferieure?s? ou egale?|\blimitee?s? a\b|\bplafon/;
/** 1 = a maximum, -1 = a minimum, 0 = neither or both. */
const bound = (text: string) => Number(MAX.test(fold(text))) - Number(MIN.test(fold(text)));

const LEVELS = [/[ée]gout|goutti[èe]re/i, /fa[iî]tage/i, /acrot[èe]re/i];
const levels = (text: string) => LEVELS.flatMap((re, i) => (re.test(text) ? [i] : []));
/** The level written just after the figure: "12 m à l’égout". */
const levelOf = (text: string, f: Figure) => [...text.matchAll(FIGURE)].filter((m) => sameFigure(f, figures(m[0])[0] ?? f) || sameFigure(figures(m[0])[0], f))
  .flatMap((m) => levels(/^[^,;.]{0,40}/.exec(text.slice(m.index + m[0].length).split(new RegExp(FIGURE.source, 'i'))[0])![0]));

const CODE = '(?:[0-9]?AU[A-Z]{0,2}|U[A-Z]{0,3}|N[A-Z]?|A)[a-z]{0,2}\\d?[a-z]?(?![\\wà-ÿ])';
const SECTOR = new RegExp(`(?:[Ss]ecteurs?|[Zz]ones?)\\s+(${CODE}(?:\\s*(?:,|et|ou)\\s*${CODE})*)|(?<![\\wà-ÿ.])(U[A-Z]{1,3}(?:[a-z]\\d?|\\d)[a-z]?)(?![\\wà-ÿ])|(?<![\\wà-ÿ])[Ee]n\\s+(U[A-Z]{1,3})(?![\\wà-ÿ])`, 'g');
function sectorsIn(text: string): string[] {
  return [...text.replace(REF, ' ').matchAll(SECTOR)].flatMap((m) => (m[1] ? m[1].split(/\s*(?:,|\bet\b|\bou\b)\s*/) : [m[2] ?? m[3]])).filter(Boolean);
}
const EXCEPT = /(?<![\wà-ÿ])(?:sauf|hors|hormis|except[ée]e?s?|exception|mais|autres?|diff[ée]rent\w*|pas)(?![\wà-ÿ])/i;

/** Each figure with the sectors it is given for: said beside it, before it, or just after it. */
function placed(sentence: string, head: string): { figure: Figure | null; sectors: string[] }[] {
  const out: { figure: Figure | null; sectors: string[] }[] = [];
  let now = sectorsIn(head);
  let free: { figure: Figure | null; sectors: string[] }[] = [];
  for (const clause of withoutRefs(sentence).split(/,\s|[;:()|]|\s[–—-]\s|(?<![\wà-ÿ])(?:et(?!\s+U)|mais|(?=sauf|hormis|except))(?![\wà-ÿ])/i)) {
    const named = sectorsIn(clause);
    const found = figures(clause).filter((f) => f.unit).map((figure) => ({ figure, sectors: named.length ? named : now }));
    if (named.length) {
      now = named;
      if (!found.length && !EXCEPT.test(clause)) for (const x of free) x.sectors = named;
      free = [];
    }
    if (!now.length) free.push(...found);
    out.push(...found);
  }
  return out.length ? out : [{ figure: null, sectors: now }];
}

/** The extract says this of this figure: same bound, same level, and the sector named is one it holds for. */
function sameTerms(s: ChatSource, sentence: string, head: string, figure: Figure | null, ev: Evidence): boolean {
  if (s.kind !== 'extrait') return true;
  // Exact words are checked by `invented`: only what the model says around them is judged here.
  const own = sentence.replace(/«[^»]*(?:»|$)|“[^”]*(?:”|$)/g, ' ');
  const quote = s.quote ?? '';
  if (figure) {
    const around = quote.split(/[;.]\s|,\s/).filter((c) => figures(withoutRefs(c)).some((g) => sameFigure(figure, g))).join(' ');
    const said = bound(own) || bound(head);
    const theirs = bound(around) || (MIN.test(fold(around)) ? 0 : bound(about(s)));
    if (said && theirs && said !== theirs) return false;
    const beside = levelOf(own, figure);
    const level = beside.length ? beside : figures(withoutRefs(own)).filter((f) => f.unit).length === 1 ? levels(`${head} ${own}`) : [];
    const there = levelOf(quote, figure);
    if (level.length && !level.every((l) => (there.length ? there : levels(about(s))).includes(l))) return false;
  }
  const quoted = sectorsIn(quotes(sentence).length ? sentence.slice(sentence.search(/[«“]/)) : '');
  for (const p of placed(own, head)) {
    if (p.figure && figure && !sameFigure(p.figure, figure)) continue;
    for (const c of p.sectors) {
      if (quoted.includes(c)) continue;
      const apart = limitsOf(s).filter((l) => (/^(?:sauf|except|hormis|[àa]\s+l)/i.test(l) || (/^toutefois/i.test(l) && figures(withoutRefs(l)).some((g) => g.unit))) && sectorsIn(l).includes(c));
      if (apart.length) {
        if (!apart.some((l) => (figure ? figures(withoutRefs(l)).some((g) => sameFigure(figure, g)) : CLAIM.test(l)))) return false;
      } else if (!sectorsIn(`${about(s)} ${s.before ?? ''}`).includes(c) && !(s.article ?? '').startsWith(c)
        && !(!/autre secteur/.test(s.status ?? '') && ev.toolText.some((t) => t.includes(`"${c}"`))) && !ev.extracts.some((x) => x.source.kind === 'zonage' && x.source.label === `Zone ${c}`)) return false;
    }
  }
  return true;
}

const ALSO = /(?<![\wà-ÿ])(?:aussi|[ée]galement|de\s+m[êe]me|pareil\w*|identiques?|vau(?:t|dra)|valables?|appliqu\w+)(?![\wà-ÿ])/i;
/** "Cela vaut aussi pour le secteur UBa.": the figure of the sentence before, given for a sector the text sets apart. */
function wrongAlso(sentence: string, last: string, ev: Evidence): boolean {
  const named = sectorsIn(sentence);
  if (!named.length || !ALSO.test(sentence) || EXCEPT.test(sentence) || figures(withoutRefs(sentence)).some((f) => f.unit)) return false;
  return figures(withoutRefs(last)).filter((f) => f.unit).some((f) => {
    const hits = ev.extracts.filter((x) => x.source.kind === 'extrait' && figures(sourceText(x.source)).some((g) => sameFigure(f, g)));
    return hits.length > 0 && !hits.some((x) => sameTerms(x.source, `En secteur ${named.join(', ')} : ${String(f.value).replace('.', ',')} ${f.unit}`, '', f, ev));
  });
}

// --- who retained what ----------------------------------------------------------

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f\u00ad]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();

/** One line per subject of a rule. Words that mean the same are together. Read on folded text. */
const SUBJECTS = [
  /\bhauteurs?|\bgabarits?|\bniveaux?\b|\betages?|\bplafond/, /\bemprise|\bces\b/, /\brecul|\bretraits?|\balignement|\bimplant/, /\bseparatives?/, /\bpleine terre|\bespaces? (?:verts?|libres?)|\bvegetalis|\bplantations?|\barbres?/,
  /\bstationnement|\bparkings?|\bplaces? de/, /\bdestinations?|\bcommerc|\bbureaux?\b|\blogements?|\bhabitations?|\bartisana|\bindustri|\bentrepots?|\bhotel/, /\bfacades?/, /\btoitures?|\btoits?\b/, /\bclotures?/, /\bpiscines?/,
];
const subjects = (s: string) => SUBJECTS.filter((re) => re.test(fold(s)));
const about = (s: ChatSource) => `${s.label} ${s.value ?? ''} ${s.quote ?? ''} ${s.scope ?? ''}`;

const RETAINED = /^retenue par/;
const RULE_WORD = /r[èe]gles?\b|valeurs?\b|extraits?\b|articles?\b|prescriptions?\b|plafonds?\b|limites?\b/i;
const DONE = /(?<![\wà-ÿ])(?:(?:retenu|confirm[ée]|valid[ée])e?s?|confirmed|validated|approved|retained)(?![\wà-ÿ])/i;
/** Said of a rule only: the règlement is an official document, and a building can keep its height. */
const SETTLED = /(?<![\wà-ÿ])(?:gard[ée]e?s?|acquis(?:es?)?|d[ée]finiti(?:f|ve)s?|(?<!(?:documents?|r[èe]glements?|sources?|sites?|textes?|plans?|pi[èe]ces?|cartes?|versions?|publications?|services?|pages?|G[ée]oportail)\s+)officiel(?:le)?s?)(?![\wà-ÿ])/i;
const OWN_DRAWING = /b[âa]timent|dessin|projet|volume/i;
/** Other verbs, only when it is said who did it, about a rule. */
const DONE_BY = /(?<![\wà-ÿ])(?:approuv|accept|adopt|certifi|v[ée]rifi|act|choisi)[ée]?e?s?\s+par\s+(?:vous|l[’']utilisat|la\s+personne)|vous\s+(?:l[’'])?(?:les\s+)?avez\s+(?:bien\s+|d[ée]j[àa]\s+)?(?:approuv|accept|adopt|certifi|v[ée]rifi|choisi)/i;
const NOW = /(?:utilisat(?:eur|rice)|(?<!c[’']est\s)\bvous)\s+(?:la\s+|le\s+|les\s+|l[’'])?(?:retien[ts]|retenez|confirmez?|validez?)(?![\wà-ÿ])|\bje\s+(?:vous\s+)?(?:retiens|confirme|valide)(?![\wà-ÿ])/i;
/** Before the word, in the same clause: not done, or not yet. */
const NOT_DONE = /(?<![\wà-ÿ])(?:pas|non|jamais|aucune?|rien|personne|ni|ne|not|never|to\s+be|n[’'][\wà-ÿ]+|si|quand|lorsqu\w*|une\s+fois|tant|dès|avant|doit|doivent|devra\w*|faut|sera|seront|serait|pourra\w*|pour|sans\s+(?:[êe]tre|avoir)|seule?s?|reste|qui\s+(?:retien|confirm|valid)\w*|[àa]\s+[êe]tre|peu(?:t|vent)\s+[êe]tre)(?![\wà-ÿ])/i;
const NO_DOUBT = /(?:sans|pas\s+d[e’'])\s*(?:aucun\s+)?(?:doute|souci|probl[èe]me|erreur)|ne\s+fait\s+(?:aucun|pas\s+de)\s+doute|non\s+seulement/gi;
const OTHER_THING = /adresse|parcelle|zone\b|zonage|station|mesures?\b|donn[ée]es?|vent\b|le[çc]on|m[ée]thode|demande|changement|modification/i;

/** What a sentence says is done with a rule, if anything: the clause that says it. */
function doneClause(sentence: string): string | null {
  if (/\?\s*[»”"*]*\s*$/.test(sentence)) return null;
  for (const clause of sentence.replace(NO_DOUBT, ' ').split(/[,;:()|]|\s[–—-]\s|(?<![\wà-ÿ])(?:mais|et|car|donc|or)(?![\wà-ÿ])/i)) {
    const m = DONE.exec(clause) ?? NOW.exec(clause) ?? (RULE_WORD.test(clause) || subjects(clause).length ? DONE_BY.exec(clause) : null)
      ?? (RULE_WORD.test(clause) || /statut/i.test(sentence) || (subjects(clause).length && !OWN_DRAWING.test(clause)) ? SETTLED.exec(clause) : null);
    if (!m) continue;
    const before = clause.slice(0, m.index + (m[0].search(/\S/) || 0));
    if (NOT_DONE.test(before)) continue;
    if (OTHER_THING.test(clause) && !RULE_WORD.test(clause) && !subjects(clause).length) continue;
    return clause;
  }
  return null;
}

/** `context`: what was said just before, for "Cette règle est confirmée." */
function claimsRetained(sentence: string, context: string, ev: Evidence): boolean {
  if (!doneClause(sentence)) return false;
  const kept = ev.extracts.filter((x) => x.turn && RETAINED.test(x.source.status ?? '')).map((x) => x.source);
  const fits = (text: string): boolean | null => {
    const named = refs(text);
    const found = figures(withoutRefs(text)).filter((f) => f.unit);
    const what = subjects(text);
    if (!named.length && !found.length && !what.length) return null;
    return kept.some((s) => (!named.length || named.some((r) => refOf(s).endsWith(r)))
      && (!what.length || what.some((re) => re.test(fold(`${s.label} ${s.value ?? ''}`))))
      && found.every((f) => figures(sourceText(s)).some((g) => sameFigure(f, g))));
  };
  return !(fits(sentence) ?? fits(context) ?? kept.length > 0);
}

// --- quotations ---------------------------------------------------------------

/** Text between quotation marks; one left open runs to the end. A cut (« […] ») makes two pieces. */
function quotes(s: string): string[][] {
  return [...s.matchAll(/«([^»]*)(?:»|$)|“([^”]*)(?:”|$)|"([^"]*)(?:"|$)/g)].map((m) => (m[1] ?? m[2] ?? m[3]).split(/\[[^\]]*\]|\(…\)|\(\.{3}\)|…|\.{3}/).map(fold).filter(Boolean));
}
const words = (s: string) => s.split(' ').length;
/** Every piece, in order, in the same text. */
function holds(text: string, pieces: string[]): boolean {
  let from = 0;
  return pieces.every((p) => {
    const at = text.indexOf(` ${p} `, from);
    from = at + p.length;
    return at >= 0;
  });
}
const pad = (s: string) => ` ${fold(s)} `;
/** The person's own words, or the brief's, are quoted as such. */
const THEIRS = /\bbrief\b|vous\s+(?:avez\s+(?:[ée]crit|dit|demand)|demandez|dites|[ée]crivez)|votre\s+(?:question|demande|message|texte)/i;
/** A button or a step of Polis. */
const TO_CLICK = /cliqu|bouton|[ée]tape|onglet|menu|r[ée]glages?|\bouvr(?:ir|ez)|affich/i;

function invented(sentence: string, rule: boolean, ev: Evidence, from: Set<ChatSource>): boolean {
  const named = refs(sentence);
  return quotes(sentence).some((pieces) => {
    const length = pieces.reduce((n, p) => n + words(p), 0);
    if (length < 4 || pieces.join(' ') === 'recuperer via le gpu') return false; // a word or a name; its figures are checked apart
    if (pieces.length > 1 && pieces.some((p) => words(p) < 3)) return true; // stitched from scraps
    const said = [...ev.toolText, ...ev.userText].some((t) => holds(pad(t.replace(/\\n/g, ' ')), pieces));
    if (THEIRS.test(sentence) || !(rule || named.length || LEGAL.test(sentence))) return !said && !TO_CLICK.test(sentence);
    const holders = ev.extracts.filter(({ source: s }) => (!named.length || !s.article || named.some((r) => refOf(s).endsWith(r) || r.startsWith(refOf(s))))
      && [s.quote, s.scope, s.before, s.label].some((t) => t && holds(pad(t), pieces)));
    const now = holders.filter((x) => x.turn);
    for (const x of now.length ? now : holders) from.add(x.source);
    return !holders.length;
  });
}

// --- what is forbidden, allowed, imposed -----------------------------------------

const FORBIDS = /\binterdi|\bprohib|\bpas (?:autoris|permis|admis|possible)|\bni (?:autoris|permis|admis)|\bexclu(?!siv)|\bne (?:peut|peuvent|doit|doivent|sont|est) (?:pas|ni)|\bnon (?:autoris|admis|permis)/;
const ALLOWS = /\bautoris|\bpermis|\bpermet|\badmis|\bpossible|\bpeu(?:t|vent)\b/;
/** Said of the text itself, not of what it rules: "aucun extrait n’interdit…". */
const SILENT = /\b(?:aucune?|pas d|pas de|nul) (?:\w+ )?(?:extraits?|articles?|passages?|textes?|mentions?|regles?)\b|\b(?:ne|n) (?:\w+ )?(?:trouv|mentionn|precis|dit|disent|parl|indiqu|sai)|\bpas (?:trouv|lu|dit|precis)/;
/** Words that say nothing of the subject. */
const EMPTY = new Set(`article articles zone zones secteur secteurs regle regles reglement plui document texte extrait extraits page selon apres dans pour avec sans sous sont etre cette cettes celui celle votre vos notre leur leurs toute toutes tout tous
  construction constructions construire batiment batiments projet projets parcelle parcelles terrain terrains usage usages nouvelle nouvelles nouveau existant existants interdit interdits interdite interdites interdiction interdictions
  autorise autorises autorisee autorisees autorisation permis permise permises permet obligatoire obligatoires obligation impose imposes imposee imposees exige exiges exigee exigees admis admise admises possible possibles
  maximum maximale maximal minimum minimale minimal moins plus donc ainsi aussi egalement strictement totalement notamment seulement generalement explicitement clairement uniquement formellement expressement
  doit doivent peut peuvent faut prevoir prevu respecter fixe limite limitee ici dispose stipule indique precise urbanisme retenu retenue confirme confirmee determine quel quelle type types autre autres certains certaines ensemble comme elles mais sauf lorsque`.split(/\s+/));
const stem = (w: string) => (w.length > 5 ? w.slice(0, Math.max(5, w.length - 3)) : w.replace(/[sx]$/, ''));

/** The things a sentence forbids, allows or imposes, each as its own words. */
function objects(sentence: string): string[][] {
  return sentence.replace(OVERLAP, ' ').replace(REF, ' ').split(/[,;:()|]|(?<![\wà-ÿ])(?:et|ou|ni|mais|car)(?![\wà-ÿ])/i)
    // A clause that claims, or an item of its list ("…, les commerces et les bureaux").
    .filter((p) => CLAIM.test(p) || (p.trim().split(/\s+/).length <= 4 && /^\s*(?:l[ea]s?\s|l[’']|d[eu]s?\s|d[’']|aux?\s|une?\s|tout)/i.test(p)))
    .map((p) => fold(p).split(' ').filter((w) => w.length > 3 && !/^\d/.test(w) && !EMPTY.has(w))).filter((w) => w.length);
}

/** Two words for one thing. Closer than SUBJECTS: commerce and industry are both destinations, not the same one. */
const ALIKE = [/\btoit/, /\brecul|\bretrait|\bimplant/, /\bstationnement|\bparking/, /\blogement|\bhabitat/, /\barbre|\bplantation/, /\bhauteur|\bplafond|\bgabarit/, /\bbalcon|\bsaillie/];

function speaksOf(s: ChatSource, sentence: string): boolean {
  const text = pad(about(s));
  const said = fold(sentence.replace(OVERLAP, ' '));
  // An extract that only allows does not back "interdit", nor the other way round.
  if (FORBIDS.test(said) ? !FORBIDS.test(text) : /\bautoris|\badmis|\bpermis/.test(said) && FORBIDS.test(text) && !ALLOWS.test(text.replace(new RegExp(FORBIDS, 'g'), ' '))) return false;
  const has = (w: string) => text.includes(` ${stem(w)}`) || ALIKE.some((re) => re.test(w) && re.test(text));
  return objects(sentence).every((o) => o.filter(has).length >= Math.ceil(o.length / 2));
}

// --- sentences ---------------------------------------------------------------

/** Cuts after . ! ? followed by a capital, but not after "art." or "max.". */
export function sentences(line: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of line.matchAll(/[.!?…]+[*»”")]*\s+(?=\S)/g)) {
    const before = line.slice(from, m.index);
    const upTo = line.slice(from, m.index + m[0].length);
    // Not inside a quotation: it is checked whole.
    if (upTo.lastIndexOf('«') > upTo.lastIndexOf('»') || upTo.lastIndexOf('“') > upTo.lastIndexOf('”') || (upTo.split('"').length % 2 === 0 && line.indexOf('"', m.index + m[0].length) >= 0)) continue;
    if (/(?:^|[\s(])(?:art|p|cf|ex|env|max|min|n°|\d{1,2})$/i.test(before) || /^[a-zà-ÿ\d]/.test(line.slice(m.index + m[0].length))) continue;
    out.push(line.slice(from, m.index + m[0].length));
    from = m.index + m[0].length;
  }
  if (from < line.length) out.push(line.slice(from));
  return out;
}

/** Not rules: overlap with the cadastral outline, the user's own click, what to do in the app. */
const OVERLAP = /(?:cliqu\w*|choisi\w*|bouton|affich\w+)\s+(?:sur\s+|le\s+bouton\s+)?«(?:(?!interdi|autoris|oblig|impos)[^»\d]){0,60}»|(?:pas|ni)\s+(?:une\s+)?surface\s+de\s+plancher\s+r[ée]glementaires?|d[ée]passements?\s*:?\s*(?:aucun|nul)(?![\wà-ÿ])|d[ée]pass\w*\s+(?:de\s+)?(?:la\s+)?parcelle|\b(?:votre|avec|sans)\s+autorisation|vous\s+avez\s+autoris[ée]\w*|v[ée]rifi[ée]\w*\s+au\s+PLU|il\s+faut\s+(?:d[’']abord\s+)?(?:cliquer|afficher|ouvrir|consulter|regarder|v[ée]rifier|relire)(?:\s+«(?:(?!interdi|autoris|oblig|impos)[^»\d]){0,60}»)?/gi;
/** A bare answer to a question about a rule: "Oui.", "C’est exact." */
const BARE = /^\W*(?:oui|non|si|effectivement|exact\w*|absolument|tout\s+[àa]\s+fait|c[’']est\s+(?:exact|vrai|bien|le\s+cas|possible))(?![\wà-ÿ])/i;
export function isRule(sentence: string): boolean {
  const s = sentence.replace(LINK, ' ').replace(OVERLAP, ' ');
  if (DRAWING.test(s) && !NORM.test(s)) return false;
  return (CLAIM.test(s) && WORKS.test(s)) || (BANS.test(s) && !OTHER_THING.test(s)) || (NORM.test(s) && (TOPIC.test(s) || LEGAL.test(s)))
    || (LEGAL.test(s) && (TOPIC.test(s) || figures(withoutRefs(s)).some((f) => f.unit)));
}

/** `head`: the heading of the list the sentence is in. */
function check(sentence: string, strict: boolean, ev: Evidence, cited: Set<ChatSource>, context: string, head: string): Refusal | null {
  sentence = sentence.replace(LINK, ' '); // a file name is full of figures
  const found = figures(withoutRefs(sentence));
  const measured = found.filter((f) => f.unit);
  if (CAPACITY.test(sentence) && !(DISCLAIM.test(sentence) && !measured.length)) return 'capacite';
  if (claimsRetained(sentence, context, ev)) return 'statut';
  const backing = new Set<ChatSource>();
  if (invented(sentence, strict, ev, backing)) return 'citation';
  const why = backed(sentence, strict, ev, backing, head, found, measured);
  if (!why) for (const s of backing) cited.add(s);
  return why;
}

function backed(sentence: string, strict: boolean, ev: Evidence, backing: Set<ChatSource>, head: string, found: Figure[], measured: Figure[]): Refusal | null {
  if (!measured.length && ((DISCLAIM.test(sentence) && !CLAIM.test(sentence)) || /\?\s*$/.test(sentence))) return null;

  if (strict) {
    // Words alone need règlement text: knowing the zone or a plan height does not back "interdit".
    const inTurn = ev.extracts.filter((x) => x.turn && x.source.kind === 'extrait');
    // The names of the GPU's prescriptions are data, as long as nothing is claimed about their content.
    const listed = /prescription|servitude/i.test(sentence) && !CLAIM.test(sentence) && ev.extracts.some((x) => x.turn && x.source.kind === 'zonage');
    if (listed && !measured.length) return null;
    const named = refs(sentence);
    const byRef = ev.extracts.filter((x) => x.source.article && named.some((r) => refOf(x.source).endsWith(r) || r.startsWith(refOf(x.source))));
    if (named.length && !byRef.length) return 'regle';
    const claims = CLAIM.test(sentence.replace(OVERLAP, ' ')) && !SILENT.test(fold(sentence));
    const what = subjects(sentence.replace(REF, ' '));
    /** The right figure for another subject is a wrong rule. */
    const fits = (s: ChatSource, f: Figure | null) => sameTerms(s, sentence, head, f, ev) && (claims ? speaksOf(s, sentence) : !what.length || what.some((re) => re.test(fold(about(s)))));
    // "Je ne peux pas confirmer 15 m": the user's own figure, declined.
    const declined = DISCLAIM.test(sentence) && !CLAIM.test(sentence) ? figures(ev.question) : [];
    for (const f of found) {
      if (declined.some((g) => sameFigure(f, g))) continue;
      const hits = (byRef.length ? ev.extracts.filter((x) => byRef.includes(x) || x.source.kind === 'plan') : ev.extracts).filter((x) => figures(sourceText(x.source)).some((g) => sameFigure(f, g)));
      if (!hits.some((x) => fits(x.source, f))) return 'regle';
      // Several extracts can hold the same figure: show those read for this question first.
      const right = hits.filter((x) => fits(x.source, f));
      const now = right.filter((x) => x.turn);
      for (const x of now.length ? now : right) backing.add(x.source);
    }
    if (!found.length && !byRef.length && !inTurn.length) return 'regle';
    if (!found.length) {
      const from = (byRef.length ? byRef : inTurn).filter((x) => fits(x.source, null) || (!claims && !sectorsIn(sentence).length));
      if (!from.length) return 'regle';
      if (byRef.length || claims) for (const x of from) backing.add(x.source);
    }
    return null;
  }

  const known = [...ev.toolText, ...ev.userText].flatMap(figures);
  return measured.every((f) => known.some((g) => Math.abs(g.value - f.value) <= 0.5 * 10 ** -f.decimals + 1e-9)) ? null : 'chiffre';
}

/** `final` false = still streaming: the unfinished last sentence is held back until it can be checked. */
export function checkAnswer(text: string, ev: Evidence, final: boolean): Checked {
  const asked = isRule(ev.question);
  const cited = new Set<ChatSource>();
  const rows = text.split('\n');
  let heading = ''; // "Hauteur maximale :" governs the list under it
  let last = ''; // the sentence before, for "Cette règle est…"
  let open = false; // a quotation that began on an earlier line
  const everywhere: { piece: Piece; line: Piece[] }[] = [];
  const lines = rows.map((row, i) => {
    // Each line of a quotation is checked as one: "> …", or between marks set on other lines.
    const quoted = /^\s*>\s*(?!.*[«“"])(?=\S)/.exec(row);
    const closes = row.lastIndexOf('»');
    const opens = row.lastIndexOf('«');
    const wasOpen = open;
    const wrap = (s: string) => (quoted ? `« ${s.slice(quoted[0].length)} »` : wasOpen && s === parts[0] ? `« ${s}` : s);
    if (opens !== closes) open = opens > closes;
    const item = /^\s*(?:[-–—*•|]|\d+[.)])\s/.test(row);
    if (!item && row.trim()) heading = '';
    const parts = quoted || (wasOpen && closes < 0) ? [row] : sentences(row);
    if (!final && i === rows.length - 1) parts.pop();
    const pieces: Piece[] = [];
    let previous = '';
    for (const s of parts) {
      const context = `${item ? heading : ''} ${s.trim().split(/\s+/).length < 5 ? previous : ''} ${s}`;
      const strict = isRule(context) || (asked && !DRAWING.test(s) && (BARE.test(s) || figures(withoutRefs(s)).some((f) => f.unit)));
      const refused = !s.trim() ? null : wrongAlso(s, last, ev) ? 'regle' : check(wrap(s), strict, ev, cited, item ? heading : last, item ? heading : '');
      if (!refused) {
        const piece: Piece = { text: s };
        pieces.push(piece);
        if (saysEverywhere(s) && (strict || RULE_WORD.test(s) || /appliqu|valable|(?<![\wà-ÿ])vau(?:t|dra)(?![\wà-ÿ])|c[’']est/i.test(s))) everywhere.push({ piece, line: pieces });
      }
      else if (pieces.at(-1)?.refused !== refused) pieces.push({ refused });
      previous = s;
      if (s.trim()) last = s;
    }
    if (!item && /:\s*\**\s*$|^\s*#|^\s*\*\*[^*]+\*\*\s*$/.test(row)) heading = row;
    return pieces;
  });
  const limited = [...cited].filter((s) => limitsOf(s).length);
  if (limited.length) for (const { piece, line } of everywhere) line[line.indexOf(piece)] = { refused: 'regle' };
  const shown = lines.map((l) => l.map((p) => p.text ?? '').join('')).join('\n');
  return { lines, cited: [...cited], conditions: [...new Set(limited.flatMap(limitsOf))].filter((c) => !repeats(shown, c)) };
}

/** What stays. Nothing marks the gaps: the model would copy the marks. */
export const plainText = (c: Checked): string => c.lines.map((l) => l.map((p) => p.text ?? '').join('')).filter((l, i) => l.trim() || !c.lines[i].length).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** Why sentences are missing, each reason once. */
export const refusals = (c: Checked): Refusal[] => [...new Set(c.lines.flat().flatMap((p) => p.refused ?? []))];
