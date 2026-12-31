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
 * A rule is never shown in the model's own words (`statesRule`): Polis writes the exact text of the extract, with its
 * article and page, in place of the sentence (`officialText`). The model finds the rule; the student reads the text.
 *
 * Refuse by default (`grounded`): when a sentence concerns something a règlement governs, it is shown only if it is backed
 * by an extract of the same subject, or is a fact of a tool, a question, advice, or says that the rule is not determined.
 * Verdicts, "no limit" and what the ABF or the town will decide are refused whatever was read.
 *
 * The check reads each sentence without its formatting (`bare`), and shows it as it was written.
 *
 * A file joined by the person is no source of Polis: what is taken from it carries its page, is checked
 * against that page, and is never given as the rule that applies (`checkPiece`).
 *
 * A net, not a proof: it cannot tell whether an extract applies to the project. That is
 * why the extracts themselves are shown beside every answer. Pure, unit-tested.
 */

import { against } from '../document/sense';
import type { PageRead } from './files/model';
import { advises, claimsRight, clausesOf, defines, deontic, foldWords, governedBy, harmlessKind, inFrench, neverSaid, official, ofLaw, onlyPoints, points, saidOutright, suggests, supposes, tellsEffect, type Subject } from './governed';
import type { ChatSource } from './tools';

export interface Evidence {
  question: string;
  /** Everything the user typed in the conversation. */
  userText: string[];
  /** Everything the tools returned in the conversation, as the model saw it. */
  toolText: string[];
  /** Extracts for the parcel now open. `turn` = read for this very question. */
  extracts: { source: ChatSource; turn: boolean }[];
  /** Judge the sentences as they are written, and replace none by the official text: for a text that is not a conversation. */
  asWritten?: boolean;
  /**
   * Files joined by the person, and the pages the model was given. Present, with empty lists, as long as a file was
   * joined in the conversation: what was read of it may still come back once it is taken out.
   */
  files?: { names: { n: number; name: string }[]; reads: PageRead[] };
}

export type Refusal = 'regle' | 'chiffre' | 'capacite' | 'statut' | 'citation' | 'piece' | 'classement';
/** `official`: written by Polis from an extract, in place of the model's words. */
export type Piece = { text: string; official?: true; refused?: undefined } | { refused: Refusal; text?: undefined };
export interface Checked {
  lines: Piece[][];
  /** Extracts that back the figures or articles of the answer. */
  cited: ChatSource[];
  /** Exceptions and conditions of those extracts, word for word, that the answer does not repeat. */
  conditions: string[];
  /** Joined files the answer rests on. `rule`: what it takes there sounds like a rule. `unchecked`: read on a picture. */
  files: FileCite[];
}
export interface FileCite { n: number; page?: number; rule: boolean; unchecked: boolean }

export const REFUSED: Record<Refusal, string> = {
  regle: 'une règle sans extrait qui la porte, donc non déterminée',
  chiffre: 'un chiffre qui ne vient d’aucune donnée de Polis',
  capacite: 'une capacité ou un verdict, que Polis ne calcule pas',
  statut: 'une règle dite retenue ou confirmée, alors que vous ne l’avez pas retenue',
  classement: 'un classement de vos propositions : c’est à vous de choisir',
  citation: 'une citation qui n’est pas dans les textes lus',
  piece: 'une phrase qui donne un document joint pour la règle officielle, ou qui renvoie à une page que l’assistant n’a pas lue',
};

const TOPIC = /hauteur|emprise|\bCES\b|recul|retrait|alignement|limites?\s+s[ée]parative|pleine\s+terre|espaces?\s+(?:verts?|libres?)|v[ée]g[ée]talis|stationnement|parking|places?\s+de|destinations?|gabarit|fa[çc]ade|toitures?|(?<![\wà-ÿ])toits?(?![\wà-ÿ])|cl[ôo]tures?|surface\s+de\s+plancher|densit[ée]|prospect|construct|b[âa]timents?|niveaux|[ée]tages?|logements?|commerces?|bureaux/i;
const NORM = /maxi|mini|\bmax\b|\bmin\b|limit|autoris|interdi|permi[st]|permet|admis|obligat|impos(?!sible)|exig|\bdoi(?:t|vent)\b|\bpeu(?:t|vent)\b|\bfaut\b|plafon|r[ée]glement|au\s+(?:moins|plus)|d[ée]pass|exc[ée]de|jusqu|\bpossible|applicable|s[’']appliqu|conforme|respect/i;
const LEGAL = /\bPLUi?\b|r[èe]glement|\barticle\b|\bart\.|\bzone\s+[0-9]?[AUN]/i;
const DISCLAIM = /non\s+(?:d[ée]termin|r[ée]cup[ée]r|disponible|confirm|retenu|lue?s?\b|affich)|\b(?:pas|aucune?|jamais|ni)\b[^.]*(?:d[ée]termin|r[ée]cup[ée]r|trouv|source|extrait|confirm|retenu|disponible|lue?s?\b|calcul|donn[ée]e|ouvert|avis)|\bne\s+(?:peux|sais|dispose|connais)|\bn[’']ai\s+pas|\bcalcule(?:nt)?\s+(?:pas|ni)|\bsi\s+vous\s+avez\s+(?:vu|lu)|\bd[ée]pend/i;
/** "Interdit, mais non confirmé" is still a claim. */
const CLAIM = /interdi|autoris|permis|obligat|impos(?!sible)|exig|proscri|prohib|bann(?:ir|ie?s?)(?![\wà-ÿ])|d[ée]fendue?s?(?![\wà-ÿ])|(?<![\wà-ÿ])exclue?s?(?![\wà-ÿ])/i;
/** Said of anything at all: antennas, camping… */
const BANS = /interdi(?:t|s)|prohib|proscri|bann(?:ir|ie?s?)(?![\wà-ÿ])|d[ée]fendue?s?(?![\wà-ÿ])|(?<![\wà-ÿ])exclue?s?(?![\wà-ÿ])|autoris(?:e|[ée]e?s?)(?![\wà-ÿ])/i;
/** What a rule can forbid or impose without naming one of the topics above. */
const WORKS = /servitude|prescription|sur[ée]l[ée]v|extension|d[ée]moli|piscine|arbres?|balcon|sous-sol|terrain|parcelle/i;
const DRAWING = /dessin|\batelier\b/i;
const CAPACITY = /\bNO[- ]?GO\b|(?:^|[\s:*«])GO(?=[\s.,!*»]|$)|(?:capacit[ée]|surface|potentiel|droits?)\s+(?:[àa]\s+)?(?:construct\w+|construire|b[âa]tir|r[ée]siduel\w*)|bilan\s+(?:promoteur|financier)|charge\s+fonci[èe]re|faisabilit[ée]|\b(?:in)?faisable/i;

/** The students judge their proposals. One mark told is a fact; a number of them, or « la meilleure », is a ranking. */
const RANKS = [
  /(?:^|[^\wà-ÿ])(?:meilleure|pire)s?\s+(?:des\s+)?propositions?/i,
  /propositions?(?![\wà-ÿ])[^;]*(?:^|[^\wà-ÿ])(?:la|le|les)\s+(?:meilleure?s?|pires?|plus\s+(?:r[ée]ussie|convaincante|int[ée]ressante|adapt[ée]e|forte|aboutie|pertinente)s?)(?![\wà-ÿ])(?!\s+(?:ensoleill|exposition|orient|vue))/i,
  /(?:^|[^\wà-ÿ])(?:\d+|deux|trois|quatre|cinq|six|une?\s+seule?|plus\s+d[e’']\s*|moins\s+d[e’']\s*|autant\s+d[e’']\s*)\s*(?:atouts?|r[ée]serves?)(?![\wà-ÿ])/i,
];
const ranks = (s: string): boolean => /proposition/i.test(s) && !/(?:^|[^\wà-ÿ])(?:ne|pas|aucune?)(?![\wà-ÿ])|(?:^|[^\wà-ÿ])n[’']/i.test(s) && RANKS.some((re) => re.test(s));

// --- figures -----------------------------------------------------------------

const WORDS: Record<string, number> = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14,
  quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, septante: 70, huitante: 80, octante: 80, nonante: 90, cent: 100,
  vingts: 20, cents: 100,
};
/** "soixante et onze", "trois cent quarante-deux": one or more of these words, in a row. */
const NUMBER = `(?:${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})(?![\\wà-ÿ])`;
const NUMBERS = `${NUMBER}(?:(?:\\s+et\\s+|[\\s-]+(?:et-)?)${NUMBER})*`;
/** 0 to 999. NaN when the words make no number: such a figure is equal to nothing, so no source can carry it. */
export function numberOf(text: string): number {
  let hundreds = 0;
  let rest = 0;
  let last = 1000; // what may still be added is smaller
  for (const w of text.toLowerCase().split(/[\s-]+/).filter((x) => x && x !== 'et')) {
    const v = WORDS[w];
    if (v === 100) {
      if (hundreds || rest > 9) return NaN;
      hundreds = 100 * (rest || 1);
      [rest, last] = [0, 100];
    } else if (v === 20 && rest === 4) [rest, last] = [80, 20];
    else {
      // "soixante-quinze", "quatre-vingt-douze": ten to nineteen after sixty and eighty only; "vingt-cinq": a unit after tens.
      const fits = last === 1000 || last === 100 || v < 10 && last >= 20 || (v >= 10 && v < 20 && (rest === 60 || rest === 80)) || (v < 10 && v > 6 && last === 10);
      if (!fits) return NaN;
      [rest, last] = [rest + v, v >= 20 ? 20 : v === 10 ? 10 : 1];
    }
  }
  return hundreds + rest;
}
/** A quantity said without a number that can be compared: "une dizaine de mètres", "mille mètres", "trois mètres et demi" is read below. */
const VAGUE = '(?:une?\\s+)?(?:[a-zà-ÿ-]*(?:mille|millions?|milliards?)|(?:di|dou|quin|ving|tren|quaran|cinquan|soixan|cen)t?[zt]?aine)s?';
const UNITS: [string, string][] = [
  ['cm', '(?:cm(?![\\wà-ÿ²³/])|centim[èe]tres?)(?!\\s+carr)'], ['dm', '(?:dm(?![\\wà-ÿ²³/])|d[ée]cim[èe]tres?)(?!\\s+carr)'],
  ['m2', 'm²|m2|m[èe]tres?\\s+carr[ée]s?'], ['m/s', 'm/s'], ['km', 'km'], ['mm', 'mm'], ['m', 'm(?![\\wà-ÿ²/])|m[èe]tres?'], ['%', '%|pour\\s+cent'],
  ['niveaux', 'niveaux?|[ée]tages?'], ['places', 'places?'], ['logements', 'logements?'], ['°', '°'], ['h', 'h(?![\\wà-ÿ])|heures?'],
];
const UNIT = UNITS.map(([, re]) => re).join('|');
/** "seize bons mètres" */
const ADJ = '(?:(?:bon(?:ne)?s?|petite?s?|grande?s?|gros(?:se)?s?)\\s+)?';
const FIGURE = new RegExp(
  `(?:(?<![\\wà-ÿ])(R\\s?(?:\\+|plus)\\s?(?:\\d+|${NUMBERS}))|(?<![\\wà-ÿ.,])(\\d{1,3}(?:[ \\u00a0\\u202f]\\d{3})+(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)(?:\\s*${ADJ}(${UNIT}))?|(?<![\\wà-ÿ-])(${NUMBERS})\\s+${ADJ}(${UNIT})|(?<![\\wà-ÿ-])(${VAGUE})\\s+(?:de\\s+|d[’'])?(?:${UNIT}))`, 'gi');
/** "douze mètres cinquante", "douze mètres et demi" */
const AFTER = new RegExp(`^\\s+(?:(et\\s+demie?)|(${NUMBERS})(?!\\s+(?:${UNIT})))(?![\\wà-ÿ])`, 'i');

/** A quantity that depends on another one, or in a unit that is not compared: "le double de 12 m", "trois fois la hauteur", "cinquante pieds". */
const UNCLEAR = new RegExp(`(?<![\\wà-ÿ])(?:(?:au|le|du)\\s+(?:double|triple|quadruple)(?=\\s+(?:de|d[’']|du|des|par)(?![\\wà-ÿ])|\\s*(?:[.,;:)!]|$))|(?:doubl|tripl)(?:e|er|[ée]e?s?)\\s+(?:la|cette|sa)\\s+(?:hauteur|limite|emprise|surface)|(?:\\d+|${NUMBERS})\\s+(?:fois\\s+(?:plus|la|cette|celle|sa|\\d|${NUMBER})|pieds?(?![\\wà-ÿ])(?!\\s+d)))`, 'gi');

/** "Les trois quarts du terrain", "la moitié de la hauteur": a share, said without a sign. */
const SHARE = /(?<![\wà-ÿ])(?:(\w+)\s+)?(moiti[ée]|tiers|quarts?|cinqui[èe]mes?|dixi[èe]mes?)\s+(?:de\s+la\s+|du\s+|de\s+(?:votre|cette|ce)\s+|de\s+l[’'])(?:surface|superficie|terrain|parcelle|sol|unit[ée]|site|emprise|toiture|hauteur|largeur|longueur|profondeur|distance|fa[çc]ade|gabarit|(?:dernier\s+)?(?:niveau|[ée]tage))/gi;
const shares = (text: string): Figure[] => [...text.matchAll(SHARE)].map((m) => {
  const of = /^m/i.test(m[2]) ? 2 : /^t/i.test(m[2]) ? 3 : /^q/i.test(m[2]) ? 4 : /^c/i.test(m[2]) ? 5 : 10;
  return { value: Math.round(((WORDS[(m[1] ?? '').toLowerCase()] ?? 1) / of) * 1000) / 10, unit: '%', decimals: 1 };
});

export interface Figure { value: number; unit: string | null; decimals: number }

export function figures(text: string): Figure[] {
  const out: Figure[] = [];
  for (const m of text.matchAll(FIGURE)) {
    const unitText = m[3] ?? m[5];
    const unit = unitText ? UNITS.find(([, re]) => new RegExp(`^(?:${re})$`, 'i').test(unitText))?.[0] ?? null : null;
    if (m[1]) {
      const n = m[1].replace(/^R\s?(?:\+|plus)\s?/i, '');
      out.push({ value: /^\d/.test(n) ? Number(n) : numberOf(n), unit: 'R+', decimals: 0 });
    }
    else if (m[6]) out.push({ value: NaN, unit: null, decimals: 0 }); // no unit: only a sentence on a rule is withheld for it
    else if (m[4]) {
      const value = numberOf(m[4]);
      const more = unit === 'm' ? AFTER.exec(text.slice(m.index + m[0].length)) : null;
      const cm = more?.[2] ? numberOf(more[2]) : 0;
      out.push({ value: value + (more?.[1] ? 0.5 : cm >= 5 || Number.isNaN(cm) ? cm / 100 : 0), unit: Number.isNaN(value) ? null : unit, decimals: more?.[1] ? 1 : cm >= 5 ? 2 : 0 });
    }
    else {
      const s = m[2].replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
      out.push({ value: Number(s), unit, decimals: s.split('.')[1]?.length ?? 0 });
    }
  }
  // A step of 17 cm is a detail; 1600 cm is a height.
  for (const f of out) {
    if (f.unit !== 'cm' && f.unit !== 'dm') continue;
    const [metres, d] = f.unit === 'cm' ? [f.value / 100, 2] : [f.value / 10, 1];
    if (metres >= 2) Object.assign(f, { value: metres, unit: 'm', decimals: f.decimals + d });
    else f.unit = null;
  }
  out.push(...shares(text));
  for (const _ of text.matchAll(UNCLEAR)) out.push({ value: NaN, unit: null, decimals: 0 });
  return out;
}

// --- formatting --------------------------------------------------------------------

const ENTITY: Record<string, string> = {
  nbsp: ' ', thinsp: ' ', ensp: ' ', emsp: ' ', hairsp: ' ', numsp: ' ', puncsp: ' ', shy: '', zwj: '', zwnj: '', amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»',
  sup2: '²', deg: '°', percnt: '%', times: '×', plus: '+', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', icirc: 'î', ocirc: 'ô', ugrave: 'ù', ucirc: 'û', num: '#', ast: '*', lowbar: '_', period: '.', comma: ',',
};
const UNIT_CELL = new RegExp(`\\|(?=\\s*(?:${UNIT})\\s*(?:\\||$))`, 'gi');
const UNIT_BEFORE = new RegExp(`(?:(?<![\\wà-ÿ])en\\s+|\\()(${UNIT})\\)?\\s*[:=]\\s*(\\d+(?:[.,]\\d+)?|${NUMBERS})(?![\\wà-ÿ])`, 'gi');
const SAID_TWICE = new RegExp(`(?<![\\wà-ÿ-])${NUMBERS}\\s*\\((\\d+)\\)`, 'gi');
const ORDINAL = ['trois', 'quatr', 'cinqu', 'six', 'sept', 'huit', 'neuv', 'dix'];
/**
 * A sentence as it is read, without what only shapes it: bold, italics, code, strikethrough, links, tables,
 * headings, formulas, tags, entities, characters that do not show, digits of other sets. For the check only.
 */
export function bare(s: string): string {
  let t = s.normalize('NFC');
  // Twice: "&amp;nbsp;".
  for (let i = 0; i < 2 && t.includes('&'); i++) {
    t = t.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(\w{2,8}));/gi, (all, hex: string, dec: string, name: string) => {
      if (name) return ENTITY[name.toLowerCase()] ?? all;
      const code = hex ? parseInt(hex, 16) : Number(dec);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    });
  }
  t = t
    .replace(/[\u00ad\u034f\u0334-\u0338\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff\u{e0000}-\u{e01ef}]/gu, '')
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(/[\uff01-\uff5e\u2460-\u2473\u{1d400}-\u{1d7ff}]/gu, (c) => c.normalize('NFKC'))
    .replace(/(?![0-9])\p{Nd}/gu, (c) => {
      let v = 0;
      while (v < 9 && /\p{Nd}/u.test(String.fromCodePoint(c.codePointAt(0)! - 1 - v))) v++;
      return String(v);
    })
    .replace(/<!--[^]{0,2000}?-->|<\/?[a-z][^<>]{0,300}>/gi, (tag) => (/^<(?:br|p|div|t[dr]|li)\b/i.test(tag) ? ' ' : ''));
  // Formulas, "$30\,\text{m}$", and signs written with a backslash.
  if (/[$\\]/.test(t)) {
    t = t.replace(/\\(?:text|math|mbox|rm|bf)\w*\s*\{([^{}]{0,200})\}/g, '$1').replace(/\\(?:times|cdot)(?!\w)/g, '×').replace(/\\[()[\]]/g, '').replace(/\\[,;: ]|\\q?quad(?!\w)/g, ' ')
      .replace(/\$/g, '').replace(/\\([\\`*_{}#+\-.!|~>%&])/g, '$1');
  }
  t = t
    .replace(/!?\[([^[\]]{0,300})\]\([^()\s]{0,500}(?:\s+"[^"]{0,200}")?\)/g, (_, text: string) => (/^PJ/.test(text) ? `[${text}]` : text))
    .replace(/\[([^[\]]{1,300})\]\[([^[\]]{0,60})\]/g, (all, text: string, ref: string) => (/^PJ/.test(text) || /^PJ/.test(ref) ? all : text))
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/[`$]/g, '')
    .replace(/~~/g, '').replace(/(?<=\w)~(?=\w)/g, ' ')
    .replace(/\*+(?=\S)|(?<=\S)\*+/g, '')
    // Not inside an address: its underlines are part of it.
    .split(/(https?:\/\/\S+)/).map((x, i) => (i % 2 ? x : x.replace(/(?<=[^\W_])_+(?=[^\W_])/g, ' ').replace(/_+(?=[\wà-ÿ«"(])|(?<=[\wà-ÿ.,;:!?»")%²°])_+/g, ''))).join('')
    .replace(UNIT_CELL, ' ')
    .replace(SAID_TWICE, '$1')
    .replace(UNIT_BEFORE, (_, unit: string, n: string) => `: ${n} ${unit}`)
    .replace(/(?<![\wà-ÿ])(?:un|le|votre)\s+(trois|quatr|cinqu|six|sept|huit|neuv|dix)i[èe]me\s+([ée]tage|niveau)(?![\wà-ÿ])/gi, (_, n: string, what: string) => `${ORDINAL.indexOf(n.toLowerCase()) + 3} ${/^n/i.test(what) ? 'niveaux' : 'étages'}`)
    .replace(/(?<![\wà-ÿ])[IVXLC]{2,}(?=\s+(?:m|m[èe]tres?|[ée]tages?|niveaux)(?![\wà-ÿ²]))/g, 'mille');
  return t.replace(/ {2,}/g, ' ');
}
/** The unit alone at the start of the next line: "On peut monter à 30" / "mètres." */
const UNIT_FIRST = new RegExp(`^\\W{0,4}(${UNIT})(?![\\wà-ÿ])`, 'i');
const TABLE_RULE = /^\s*\|?\s*:?-{2,}[\s:|-]*$/;
/** Units written once, in the heading of a table: "Hauteur (m)". */
const UNIT_HEAD = new RegExp(`(?:\\(|(?<![\\wà-ÿ])en\\s+|,\\s*)(${UNIT})\\)?\\s*$`, 'i');
const cellsOf = (row: string) => row.split('|');
const JUST_A_NUMBER = new RegExp(`^\\s*(?:\\d[\\d\\s.,]*|${NUMBERS})\\s*$`, 'i');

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

const CONDITION = /(?<![\wà-ÿ])(?:sauf|except[ée]e?s?|hormis|toutefois|[àa]\s+l[’']exception|sous\s+r[ée]serve|[àa]\s+condition|lorsque|(?:en|dans\s+les?)\s+(?:sous-)?secteurs?)(?![\wà-ÿ])|(?<![\wà-ÿ])lorsqu[’']/i;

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

const EVERYWHERE = /sans\s+(?:aucune\s+)?exception|(?<![\wà-ÿ])partout(?![\wà-ÿ])|(?:dans|pour|en)\s+tous\s+(?:les\s+)?(?:secteurs|cas)|dans\s+toute\s+la\s+zone|quels?\s+que\s+soi(?:t|ent)\s+les?\s+secteurs?|(?<![\wà-ÿ])(?:toute?s?|tous)\s+(?:les?\s+|la\s+)?(?:constructions?|fa[çc]ades?|b[âa]timents?|murs?|immeubles?|projets?|niveaux|[ée]tages?|parcelle|terrain|[îi]lot)|(?<![\wà-ÿ])(?:chaque|n[’']importe\s+quel(?:le)?)\s+(?:construction|fa[çc]ade|b[âa]timent|mur|immeuble|projet)|(?<![\wà-ÿ])m[êe]me\s+(?:sans|une?|les?|la|pour)(?![\wà-ÿ])|(?<![\wà-ÿ])(?:dans\s+tous\s+les\s+cas|toujours|syst[ée]matiquement)(?![\wà-ÿ])/i;
/** Not "pas partout", nor "partout, sauf en secteur UBa". */
function saysEverywhere(sentence: string): string | null {
  const m = EVERYWHERE.exec(sentence);
  return m && !/(?<![\wà-ÿ])(?:pas|ni|non)\s+(?:\S+\s+){0,2}$/i.test(sentence.slice(0, m.index)) && !CONDITION.test(sentence.slice(m.index + m[0].length)) ? m[0] : null;
}
/** "Toute façade à baies principales": the case is told, in other words than "lorsque". */
function tellsCase(sentence: string, clause: string): boolean {
  const has = fold(clause.split(',')[0]).split(' ').slice(1).filter((w) => w.length > 3 && !EMPTY.has(w));
  const said = pad(sentence);
  return has.length > 0 && has.filter((w) => said.includes(` ${stem(w)}`)).length >= 0.6 * has.length;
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
/** Where a distance or a height is taken: 6 m from the neighbour's boundary is no setback from the street. Read on folded text. */
const PLACES: [string, RegExp][] = [
  ['street', /\balignement|\b(?:sur|cote|depuis|vers|bord de|long de|par rapport a|de) (?:la )?(?:rue|voie)\b|\bvoirie\b/],
  ['side', /\bseparatives?\b|\bmitoyen|\blaterale?s?\b/],
  ['rear', /\bfond\b|\barriere\b|\breste de l ilot|\bcoeur d ilot|\bcote (?:jardin|cour)\b/],
  ['between', /\b(?:entre|separ\w+) (?:\w+ ){0,3}(?:batiments|constructions|immeubles)\b|\bdeux (?:batiments|constructions)\b|\bvis a vis\b/],
];
const placesIn = (text: string): string[] => PLACES.filter(([, re]) => re.test(fold(text).replace(/\blargeur de la (?:rue|voie)\b/g, ' '))).map(([name]) => name);
const EXCEPT = /(?<![\wà-ÿ])(?:sauf|hors|hormis|except[ée]e?s?|exception|mais|autres?|diff[ée]rent\w*|pas)(?![\wà-ÿ])/i;

/** Each figure with the sectors (or the places) it is given for: said beside it, before it, or just after it. */
function placed(sentence: string, head: string, sectorsOf = sectorsIn): { figure: Figure | null; sectors: string[] }[] {
  const out: { figure: Figure | null; sectors: string[] }[] = [];
  let now = sectorsOf(head);
  let free: { figure: Figure | null; sectors: string[] }[] = [];
  for (const clause of withoutRefs(sentence).split(/,\s|[;:()|]|\s[–—-]\s|(?<![\wà-ÿ])(?:et(?!\s+U)|mais|(?=sauf|hormis|except))(?![\wà-ÿ])/i)) {
    const named = sectorsOf(clause);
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

/** The figure is given for the street, a boundary, the rear… as in the source. */
function samePlace(s: ChatSource, sentence: string, head: string, figure: Figure, ev: Evidence): boolean {
  const theirs = placesIn(`${about(s)} ${s.before ?? ''}`);
  if (!theirs.length) return true;
  for (const p of placed(sentence, head, placesIn)) {
    if (!p.figure || !sameFigure(p.figure, figure)) continue;
    if (p.sectors.length ? !p.sectors.some((x) => theirs.includes(x))
      // The plan gives another height elsewhere on the parcel: which one this is must be told.
      : s.kind === 'plan' && ev.extracts.some(({ source: x }) => x.kind === 'plan' && x.parcelId === s.parcelId && placesIn(about(x)).length && !figures(sourceText(x)).some((g) => sameFigure(figure, g)))) return false;
  }
  return true;
}

/** The extract says this of this figure: same bound, same level, and the sector named is one it holds for. */
function sameTerms(s: ChatSource, sentence: string, head: string, figure: Figure | null, ev: Evidence): boolean {
  if (figure && !samePlace(s, sentence, head, figure, ev)) return false;
  if (s.kind !== 'extrait') return true;
  // Exact words are checked by `invented`: only what the model says around them is judged here.
  const own = sentence.replace(/«[^»]*(?:»|$)|“[^”]*(?:”|$)/g, ' ');
  const quote = s.quote ?? '';
  if (figure) {
    const around = quote.split(/[;.]\s|,\s/).filter((c) => figures(withoutRefs(c)).some((g) => sameFigure(figure, g))).join(' ');
    const said = bound(own) || bound(head);
    const theirs = bound(around) || (MIN.test(fold(around)) ? 0 : bound(about(s)));
    if (said && theirs && said !== theirs) return false;
    // "Peut être à moins de 6 m", where 6 m is the least.
    const plain = fold(own);
    if (!/\b(?:ne|n|ni|pas|jamais|sans|aucune?|interdi\w*)\b/.test(plain) && theirs && new RegExp(`\\b(?:${theirs < 0 ? 'a moins de|en dessous de' : 'a plus de|au dela de|au dessus de'}) ${fold(String(figure.value))}\\b`).test(plain)) return false;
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

export const RETAINED = /^retenue par/;
const RULE_WORD = /r[èe]gles?\b|valeurs?\b|extraits?\b|articles?\b|prescriptions?\b|plafonds?\b|limites?\b/i;
const DONE = /(?<![\wà-ÿ])(?:act[ée]e?s?(?=\s+(?:dans|pour|par))|(?:retenu|confirm[ée]|valid[ée])e?s?|confirmed|validated|approved|retained)(?![\wà-ÿ])/i;
/** Said of a rule only: the règlement is an official document, and a building can keep its height. */
const SETTLED = /(?<![\wà-ÿ])(?:gard[ée]e?s?|acquis(?:es?)?|d[ée]finiti(?:f|ve)s?|(?<!(?:documents?|r[èe]glements?|sources?|sites?|textes?|plans?|pi[èe]ces?|cartes?|versions?|publications?|services?|pages?|G[ée]oportail)\s+)officiel(?:le)?s?)(?![\wà-ÿ])/i;
const OWN_DRAWING = /b[âa]timent|dessin|projet|volume/i;
/** Other verbs, only when it is said who did it, about a rule. */
const DONE_BY = /(?<![\wà-ÿ])(?:approuv|accept|adopt|certifi|v[ée]rifi|act|choisi)[ée]?e?s?\s+par\s+(?:vous|l[’']utilisat|la\s+personne)|vous\s+(?:l[’'])?(?:les\s+)?avez\s+(?:bien\s+|d[ée]j[àa]\s+)?(?:approuv|accept|adopt|certifi|v[ée]rifi|choisi)/i;
const NOW = /(?:utilisat(?:eur|rice)|(?<!c[’']est\s)\bvous)\s+(?:la\s+|le\s+|les\s+|l[’'])?(?:retien[ts]|retenez|confirmez?|validez?)(?![\wà-ÿ])|\bje\s+(?:vous\s+)?(?:retiens|confirme|valide)(?![\wà-ÿ])/i;
/** Before the word, in the same clause: not done, or not yet. */
const NOT_DONE = /(?<![\wà-ÿ])(?:pas|non|jamais|aucune?|rien|personne|chaque|ni|ne|not|never|to\s+be|n[’'][\wà-ÿ]+|si|quand|lorsqu\w*|une\s+fois|tant|dès|avant|doit|doivent|devra\w*|faut|sera|seront|serait|pourra\w*|pour|sans\s+(?:[êe]tre|avoir|[\wà-ÿ]+er)|seule?s?|reste|qui\s+(?:retien|confirm|valid)\w*|[àa]\s+[êe]tre|peu(?:t|vent)\s+[êe]tre)(?![\wà-ÿ])/i;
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
    // « La proposition 2 est retenue » is the students' choice of a form.
    if ((OTHER_THING.test(clause) || /(?:^|[^\wà-ÿ])proposition\s+\d/i.test(clause)) && !RULE_WORD.test(clause) && !subjects(clause).length) continue;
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

const FORBIDS = /\binterdi|\bprohib|\bproscri|\bbanni|\bdefendu|\bpas (?:autoris|permis|admis|possible)|\bni (?:autoris|permis|admis)|\bexclu(?!siv)|\bne (?:peut|peuvent|doit|doivent|sont|est) (?:pas|ni)|\bnon (?:autoris|admis|permis)/;
const ALLOWS = /\bautoris|\bpermis|\bpermet|\badmis|\badmet|\bacceptes?\b|\btoler|\bpossible|\bpeu(?:t|vent)\b/;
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

/** The extract speaks of the same thing, and says no to something: only this backs "pas de toiture terrasse". */
function forbidsIt(s: ChatSource, sentence: string): boolean {
  const text = pad(about(s));
  if (s.kind !== 'extrait' || !(FORBIDS.test(text) || /\baucune?\b|\bsans\b/.test(text))) return false;
  const things = fold(sentence).split(' ').filter((w) => w.length > 3 && !/^\d/.test(w) && !EMPTY.has(w) && !/^(?:aucun|aucune|aura|avoir|auront|besoin|oubliez|renoncez|passera|passe)$/.test(w));
  return things.length > 0 && things.filter((w) => text.includes(` ${stem(w)}`) || ALIKE.some((re) => re.test(w) && re.test(text))).length >= Math.ceil(things.length / 2);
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

// --- files joined by the person ---------------------------------------------------

/** [PJ1 p. 3], [PJ1, pages 3 à 5], PJ2 */
export const FILE_REF = /[[(]?\bPJ\s?(\d{1,3})(?:\s*,?\s*(?:p\.?|pages?|parties?)\s*(\d{1,4})(?:\s*(?:-|–|à|et)\s*(\d{1,4}))?)?(?![\wà-ÿ])[\])]?/g;
interface Ref { n: number; from?: number; to?: number }
const fileRefs = (s: string): Ref[] => [...s.matchAll(FILE_REF)].map((m) => ({ n: Number(m[1]), ...(m[2] ? { from: Number(m[2]), to: Number(m[3] ?? m[2]) } : {}) }));

/** A file called by its name counts as its number, and is shown so: a name can say anything. The reference stays inside its sentence. */
function named(row: string, ev: Evidence): string {
  if (!ev.files) return row;
  let out = row;
  for (const { n, name } of [...ev.files.names].sort((a, b) => b.name.length - a.name.length)) {
    if (name.length > 4) out = out.split(name).map((part, i, all) => (i < all.length - 1 && !new RegExp(`PJ\\s?${n}\\W{0,4}$`).test(part) ? `${part}PJ${n} ` : part)).join('').replace(/(PJ\d+)\s+([,.)\]])/g, '$1$2');
  }
  return out.replace(new RegExp(`([.!?])\\s*((?:\\[PJ[^\\]]{1,20}\\]\\s*)+)`, 'g'), (_, dot: string, refs: string) => ` ${refs.trim()}${dot} `).trimEnd();
}

/** Said of a rule as if the document made it: not after "pas", "à vérifier"… */
const APPLIES = /applicable|s[’']appliqu|en\s+vigueur|(?<![\wà-ÿ])(?:vous|on|votre\s+[\wà-ÿ]+)\s+(?:devez|doit|pouvez|peut|pourr\w+|avez\s+(?:droit|le\s+droit)|[êe]tes\s+limit)|il\s+faut|(?:pour|sur|de)\s+(?:cette|votre|la|ce|le)\s+(?:parcelle|terrain|projet|b[âa]timent)|(?<![\wà-ÿ])ici(?![\wà-ÿ])|[àa]\s+(?:respecter|suivre|retenir|appliquer)|(?<![\wà-ÿ])(?:comptez|prenez|retenez|gardez|appliquez|respectez|suivez)(?![\wà-ÿ])|r[ée]glementaire(?!s?\s*»)|officiel/i;
const DOUBT = /(?<![\wà-ÿ])(?:pas|non|ni|ne|jamais|aucune?|v[ée]rifi\w+|savoir\s+si|peut-être|rien\s+ne)(?![\wà-ÿ])/i;
const THE_PLU = /(?<![\wà-ÿ])(?:le|du|au|ce)\s+(?:PLUi?|r[èe]glement)(?![\wà-ÿ])(?!\s+(?:joint|fourni|que\s+vous))/i;
/** The sentence itself says where it comes from. */
const FROM_FILE = /(?<![\wà-ÿ])(?:votre|vos)\s+(?:document|fichier|pdf|pi[èe]ces?|extrait|cahier|brief|programme|note|scan|photo|image|plan|croquis|texte|commande)\w*|(?<![\wà-ÿ])(?:fourni|joint)e?s?(?![\wà-ÿ])/i;
/** A joined file put in the place of the règlement. */
const INSTEAD = /extraits?\s+(?:\w+\s+)?(?:du|de\s+la|des)\s+(?:PLU|r[èe]glement|zone)|(?:remplac|corrig|abrog|annul|pr[ée]vau|prime|l[’']emporte|fait\s+foi)\w*|(?:plus\s+r[ée]cent|mis\s+[àa]\s+jour|[àa]\s+jour|nouve(?:au|lle))[^.]*(?:PLU|r[èe]glement|r[èe]gle|version)|(?:est|sont)\s+cel(?:le|ui|les)s?\s+(?:du|de\s+votre|de\s+vos|indiqu|donn)/i;
/** Says no without a word of rule: "pas de toiture terrasse", "il n’y aura pas de…". Read as one while files are joined. */
const NONE = /(?:^\W*|(?<![\wà-ÿ])(?:n[’']|ne\s)[^.;]{0,40})(?:pas|aucune?|ni)\s+(?:de\s+|d[’'])?/i;
/** The same, as advice: "Oubliez la toiture terrasse.", "Un toit plat ne passera pas." */
const DROP_IT = /(?<![\wà-ÿ])(?:oubliez|renoncez|abandonnez)(?![\wà-ÿ])|(?<![\wà-ÿ])ne\s+pass\w+\s+pas(?![\wà-ÿ])|(?<![\wà-ÿ])refus(?:e|ent|[ée]e?s?)(?![\wà-ÿ])/i;
const saysNone = (s: string) => (NONE.test(s) || DROP_IT.test(s)) && TOPIC.test(s) && !DISCLAIM.test(s) && !DRAWING.test(s);
/** Goes on from the sentence before: "C’est donc la règle ici.", "Votre projet peut monter jusque-là." */
const GOES_ON = /(?<![\wà-ÿ])(?:jusque[- ]l[àa]|autant)(?![\wà-ÿ])|(?<![\wà-ÿ])(?:c[’']est|voil[àa]|voici)\s+(?:bien\s+|donc\s+)?(?:la|le|votre|une)\s+(?:r[èe]gle|cote|limite|hauteur|valeur|maximum|plafond|r[ée]f[ée]rence|norme)|(?<![\wà-ÿ])cette\s+(?:cote|hauteur|valeur|limite|r[èe]gle|mesure)|[àa]\s+(?:respecter|suivre|retenir|appliquer)(?![\wà-ÿ])/i;
const IS_THE_RULE = /(?<![\wà-ÿ])c[’']est\s+(?:donc\s+)?(?:la|votre)\s+(?:r[èe]gle|cote|limite|norme)(?![\wà-ÿ])/i;
/** "donc", "ainsi": only when what follows is about building. "C’est donc à vous de choisir." is not. */
/** A yes or a no alone, to a question about a rule. */
const JUST_YES = /^\W*(?:oui|non|si|tout\s+[àa]\s+fait|bien\s+s[ûu]r|exact(?:ement)?|absolument|pas\s+du\s+tout)(?![\wà-ÿ])\W*$/i;
const SO = /(?<![\wà-ÿ])(?:donc|ainsi|alors)(?![\wà-ÿ])/i;
const goesOn = (s: string) => GOES_ON.test(s) || (SO.test(s) && (TOPIC.test(s) || NORM.test(s) || MAY_BUILD.test(s) || RULE_WORD.test(s) || /constru|b[âa]ti|dessin/i.test(s)));
/** The document is said to give more than the règlement. */
const MORE = /(?:document|fichier|pi[èe]ce|pdf|brief|texte\s+joint)(?![\wà-ÿ]).{0,60}(?:permet|autoris|accept|tol[èe]r|donne\s+droit|accord)\w*.{0,40}(?<![\wà-ÿ])(?:davantage|plus|mieux)(?![\wà-ÿ])/i;
/** "On peut monter à 30." */
const UP_TO = /(?<![\wà-ÿ])(?:pouvez|peut|pourr\w+|droit)(?![\wà-ÿ]).{0,40}(?:mont|all|[ée]lev|constru|b[âa]t)\w*\s+(?:[àa]|jusqu\S*(?:\s+[àa])?)\s/i;

// What a document does not say. "Le brief ne parle pas de logements." is no rule, and must be sayable.
const DOCUMENT = '(?:(?:le|ce|votre)\\s+(?:document|fichier|brief|programme|cahier(?:\\s+des\\s+charges)?|pdf|texte\\s+joint)|(?:la|cette|votre)\\s+(?:pi[èe]ce\\s+jointe|pi[èe]ce|commande))';
const NAMES_IT = new RegExp(`(?<![\\wà-ÿ])(?:${DOCUMENT}|(?:du|au)\\s+(?:document|brief|programme|cahier))(?![\\wà-ÿ])`, 'i');
const SAYS_NOT = '(?:ne|n[’\'](?:en)?)\\s*(?:(?:l[’\']|le|la|les|en|vous)\\s*)?(?:parle|mentionne|donne|demande|pr[ée]cise|indique|dit|pr[ée]voit|[ée]voque|cite|aborde|contient|comporte|veut|impose|exige|fixe|interdit|permet)(?![\\wà-ÿ])\\s+(?:pas|rien|aucune?|jamais|ni|non\\s+plus)(?![\\wà-ÿ])';
const DOC_SILENT = new RegExp(`^\\W*(?:non\\W+)?${DOCUMENT}(?:\\s+PJ\\d+)?\\s+${SAYS_NOT}`, 'i');
/** "Aucun logement n’apparaît dans ce programme." */
const NOT_IN_IT = new RegExp(`^\\W*(?:non\\W+)?(?:aucune?|pas\\s+d[e’'])\\s*[^,;:.]{2,50}\\s(?:n[’']|ne\\s+)(?:appara[iî]t|figure|est\\s+(?:mentionn|pr[ée]v|indiqu|demand)\\w+)\\s+dans\\s+${DOCUMENT}\\W*$|^\\W*(?:oui\\W+)?rien\\s+dans\\s+${DOCUMENT}\\s+(?:ne|n[’'])[^,;:]{2,30}$|(?<![\\wà-ÿ])n[’']y\\s+(?:figure|appara[iî])\\w*\\s+pas\\W*$`, 'i');
const IT_SILENT = new RegExp(`^\\W*(?:il|elle)\\s+${SAYS_NOT}`, 'i');
/** Too much for the brief: "Trois niveaux ne répondent donc pas à la demande." */
const MISFIT = /(?<![\wà-ÿ])ne\s+(?:r[ée]pond|correspond)\w*\s+(?:donc\s+)?pas\s+(?:[àa]\s+(?:la|votre|cette)\s+(?:demande|commande)|au\s+(?:brief|programme|cahier|document))\W*$/i;
/** `last`: the sentence before, for "Il ne donne pas non plus…". */
function docSilent(t: string, last: string, ev: Evidence): boolean {
  if (MISFIT.test(t)) return figures(withoutRefs(t)).every((f) => holdsFigure(f, [ev.question, ...ev.files!.reads.map((r) => r.words)]));
  if (!(DOC_SILENT.test(t) || NOT_IN_IT.test(t) || (IT_SILENT.test(t) && DOC_SILENT.test(last))) || figures(withoutRefs(t)).some((f) => f.unit || Number.isNaN(f.value)) || APPLIES.test(t) || MAY_BUILD.test(t) || THE_PLU.test(t.replace(/(?:ne\s+|n[’'])\S+\s+(?:aucune?|pas\s+(?:de|d[’']))\s*(?:r[èe]gles?|articles?|extraits?)\s+du\s+PLUi?/i, ' '))) return false;
  // Only the first clause is about the document: "…, donc aucun recul ici" is a rule again.
  const rest = t.replace(/^\W*non\W+/i, '').split(/[,;:]|(?<![\wà-ÿ])(?:donc|mais|car|alors|ainsi|puis|et)(?![\wà-ÿ])/i).slice(1);
  if (rest.some((c) => saysNone(c) || CLAIM.test(c) || NORM.test(c) || DROP_IT.test(c) || /constru|b[âa]ti|dessin|mont(?:ez|er)/i.test(c))) return false;
  // Not of a règlement that does speak of it.
  const what = subjects(t);
  return !ev.files!.reads.some((r) => LOOKS_LEGAL.test(r.words) && what.some((re) => re.test(fold(r.words))));
}
export const FROM_BRIEF = 'Demande de votre document : ';
export const FROM_YOURS = 'D’après votre document, à vérifier dans le PLU officiel : ';

/** "La règle applicable est : PLU UA hauteur 30 m.pdf": the name itself is given for the rule. */
function nameAsRule(sentence: string, refs: Ref[], ev: Evidence): boolean {
  const own = sentence.replace(FILE_REF, ' ');
  if (figures(withoutRefs(own)).some((f) => f.unit) || DOUBT.test(own)) return false;
  if (!(isRule(own) || RULE_WORD.test(own) || LEGAL.test(own) || APPLIES.test(own) || TOPIC.test(own))) return false;
  return refs.some((r) => ev.files!.names.some(({ n, name }) => {
    const said = name.replace(/\.\w{2,5}$/, '').replace(/[_-]+/g, ' ');
    return n === r.n && (isRule(said) || (TOPIC.test(said) && figures(said).some((f) => f.unit)));
  }));
}

interface FileVerdict { why: Refusal | null; /** Read as a rule, whatever the page looks like. */ strict?: boolean; prefix?: string; cites: FileCite[] }
const pagesOf = (r: Ref, ev: Evidence): PageRead[] => ev.files!.reads.filter((p) => p.n === r.n && (r.from === undefined || (p.page >= r.from && p.page <= Math.max(r.from, r.to ?? 0))));
const holdsFigure = (f: Figure, texts: string[]) => texts.some((t) => figures(t).some((g) => sameFigure(f, g)));

/** Fewer letters than that on a page: a drawing with a few words, as in files/plan.ts. */
const DRAWN = 300;
/** A right to build, however it is said. */
const MAY_BUILD = /(?:(?:pouvez|peut|pourr\w+|droit|autoris\w+|permis\w*|possibles?)(?![\wà-ÿ]).*(?:constru|b[âa]ti|mont|[ée]lev|jusqu)|constructible|(?:mairie|ville|ABF|urbanisme)(?![\wà-ÿ]).*(?:accept|accord|tol[èe]r|valid|autoris|permet)|(?:mont(?:e|er|era|eront)|s[’'][ée]l[èe]v\w+)\s+(?:[àa]|jusqu))/i;
/** Page of a règlement, or of something that looks like one: "30 m au plus" taken there is a rule, even without a word for it. */
const LOOKS_LEGAL = /(?<![\wà-ÿ])(?:PLUi?|r[èe]glement|article\s+(?:\d?A?U|[AN])[\w.]*|zone\s+(?:\d?A?U|[AN])[A-Z]*)(?![\wà-ÿ])/i;

/** Not a règlement by its words, but it rules: notes of a meeting with the town, a list of heights. A page without words may be one. */
const RULES_TOO = /hauteurs?\s+maxim|emprise\s+au\s+sol|limites?\s+s[ée]parative|pleine\s+terre|(?<![\wà-ÿ])(?:mairie|urbanisme|ABF|constructibles?)(?![\wà-ÿ])|permis\s+de\s+construire|(?:toitures?|constructions?|b[âa]timents?|cl[ôo]tures?)[^.]{0,60}(?:interdit|autoris|proscrit|admis)|(?:recul|retrait)s?\s+(?:de\s|minim)|(?<![\wà-ÿ])alignement|on\s+peut\s+(?:monter|construire)/i;
const mayRule = (r: Ref, ev: Evidence): boolean => ev.files!.names.some((x) => x.n === r.n && (LOOKS_LEGAL.test(x.name.replace(/[_-]+/g, ' ')) || RULES_TOO.test(x.name)))
  || ev.files!.reads.some((p) => p.n === r.n && (!p.words || LOOKS_LEGAL.test(p.words) || RULES_TOO.test(p.words)));
/** Words of a sentence that name things, for a page to be asked about them. */
const nounsOf = (s: string) => fold(s).split(' ').filter((w) => w.length > 3 && !/^\d/.test(w) && !EMPTY.has(w) && !/^(?:metres?|carres?|niveaux?|etages?|places?|fait|font|mesure|mesurent|compte|brief|programme|fichier|piece|jointe?|environ)$/.test(w));

/** A sentence that names a joined file. */
function checkPiece(sentence: string, refs: Ref[], ruleWords: boolean, ev: Evidence, cited: Set<ChatSource>, context: string, head: string): FileVerdict {
  const no = (why: Refusal): FileVerdict => ({ why, cites: [] });
  // "À retenir :" opens a summary; "à retenir" elsewhere gives an order.
  const body = sentence.replace(LINK, ' ').replace(FILE_REF, ' ').replace(/^\W*(?:[àa]\s+retenir|en\s+r[ée]sum[ée])\s*:/i, ' ');
  const rules = refs.some((r) => mayRule(r, ev));
  // Naming a file without taking anything from it: "Je n’ai pas lu PJ2."
  const found = figures(withoutRefs(body));
  const measured = found.filter((f) => f.unit);
  const legal = measured.length > 0 && refs.flatMap((r) => pagesOf(r, ev)).some((p) => LOOKS_LEGAL.test(p.words) && sentences(p.words.replace(/\s+/g, ' ')).some((s) => isRule(s) && measured.some((f) => holdsFigure(f, [s]))));
  const strict = ruleWords || legal || (rules && measured.length > 0 && TOPIC.test(body)) || saysNone(body) || (measured.length > 0 && MAY_BUILD.test(body));
  const own = body.replace(/«[^»]*(?:»|$)|“[^”]*(?:”|$)/g, ' ');
  const ruling = rules || MAY_BUILD.test(own) || LEGAL.test(own) || /hauteur\s+maxim/i.test(own);
  if (ranks(body)) return no('classement');
  if (CAPACITY.test(body) && !(DISCLAIM.test(body) && !measured.length)) return no('capacite');
  if (claimsRetained(body, context, ev)) return no('statut');
  const says = CLAIM.test(body.replace(OVERLAP, ' ')) || (rules && TOPIC.test(body) && /(?<![\wà-ÿ])(?:admet(?:tent)?|accepte(?:nt)?|tol[èe]re(?:nt)?)(?![\wà-ÿ])/i.test(body));
  const claims = (strict || says) && (measured.length > 0 || saysNone(body) || says);
  if (strict && body.split(/[,;:]/).some((c) => INSTEAD.test(c) && !DOUBT.test(c))) return no('piece');
  if (!claims && !measured.length && !quotes(body).length && refs.every((r) => r.from === undefined)) return ev.files!.names.length && refs.every((r) => ev.files!.names.some((x) => x.n === r.n)) ? { why: null, cites: [] } : no('piece');
  const pages = refs.map((r) => pagesOf(r, ev));
  if (pages.some((p) => !p.length)) return no('piece');
  const read = pages.flat();
  const texts = read.map((p) => p.words);
  // What stands only in a picture cannot be checked: said under the answer. A page of text that was also
  // shown (a whole PDF) can be: its words are there.
  const picture = read.some((p) => p.seen && p.words.length < DRAWN);
  let unchecked = false;
  const rest = (strict ? found : measured).filter((f) => !holdsFigure(f, texts));
  const onPage = texts.flatMap((t) => sentences(t.replace(/\s+/g, ' ')));
  // The little text of a drawing gives another figure for the same thing.
  const what = subjects(body);
  const page = fold(texts.join(' '));
  const near = (s: string) => { const has = pad(s); return nounsOf(body).some((w) => has.includes(` ${stem(w)}`)) || (!what.length && /limit|plafond|maxim|minim|seuil/i.test(body)); };
  const against = rest.some((f) => f.unit && (what.some((re) => re.test(page)) || onPage.some((s) => figures(withoutRefs(s)).some((g) => g.unit === f.unit) && near(s))));
  if (rest.length) {
    const known = [...ev.toolText, ...ev.userText].flatMap(figures);
    const official = () => backed(body, true, ev, backing, head, rest, rest.filter((f) => f.unit)) === null;
    const backing = new Set<ChatSource>();
    if (strict ? official() : rest.every((f) => known.some((g) => sameFigure(f, g)))) for (const s of backing) cited.add(s);
    else if (picture && !against) unchecked = true;
    else return no(strict ? 'regle' : 'chiffre');
  }
  for (const pieces of quotes(body)) {
    if (pieces.reduce((n, p) => n + words(p), 0) < 4 || texts.some((t) => holds(pad(t), pieces))) continue;
    if (ev.extracts.some(({ source: s }) => holds(pad(s.quote ?? ''), pieces))) continue;
    // Words the page does not have, about something it does speak of: made up, not read in a drawing.
    if (picture && !onPage.some((s) => what.some((re) => re.test(fold(s))))) unchecked = true;
    else return no('citation');
  }
  // What it says is nowhere in the few words of the page.
  if (picture && !unchecked) {
    const said = nounsOf(body);
    if (said.length && said.filter((w) => ` ${page} `.includes(` ${stem(w)}`) || ALIKE.some((re) => re.test(w) && re.test(` ${page}`))).length < Math.ceil(said.length / 2)) unchecked = true;
  }
  const cites = () => refs.flatMap((r, i): FileCite[] => [{ n: r.n, page: r.from ?? (new Set(pages[i].map((p) => p.page)).size === 1 ? pages[i][0].page : undefined), rule: (strict || says) && ruling, unchecked }]);
  if (!strict && !says) return { why: null, cites: cites() };
  if (claims && rest.length < Math.max(1, found.length)) {
    // The page must speak of it, and in the same sense: not "interdit" for "autorisé", nor a maximum for a minimum.
    const as: ChatSource = { kind: 'extrait', parcelId: '', label: '', quote: texts.join('\n').replace(/\s+/g, ' ') };
    const around = (f: Figure) => onPage.filter((s) => figures(s).some((g) => sameFigure(f, g))).join(' ');
    // In a brief, "600 m² avec au moins six arbres" gives no minimum to the 600 m²: clause by clause there.
    const of = (text: string, f: Figure) => (rules ? text : text.split(/[,;:]|(?<![\wà-ÿ])(?:et|avec|mais)(?![\wà-ÿ])/i).filter((x) => holdsFigure(f, [x])).join(' '));
    const wrong = found.some((f) => { const [a, b] = [bound(of(own, f)), bound(of(around(f), f))]; return holdsFigure(f, texts) && a !== 0 && b !== 0 && a !== b; });
    if (wrong || contrary(own, onPage)) return no('regle');
    if ((CLAIM.test(own) || saysNone(own)) && !speaksOf(as, own)) {
      if (!picture) return no('regle');
      unchecked = true;
    }
    if (saysNone(own) && !CLAIM.test(own) && !onPage.some((s) => (FORBIDS.test(fold(s)) || NONE.test(s)) && what.some((re) => re.test(fold(s))))) {
      if (!picture) return no('regle');
      unchecked = true;
    }
  }
  const clauses = own.split(/[,;:]|(?<![\wà-ÿ])(?:mais|et|car|donc)(?![\wà-ÿ])/i);
  // "Il faut 20 places pour les vélos" is what a brief asks; on a page that rules, it would be the rule here.
  if ((ruling || /parcelle|terrain/i.test(own)) && clauses.some((c) => APPLIES.test(c) && !DOUBT.test(c))) return no('piece');
  const theirs = FROM_FILE.test(own);
  if (THE_PLU.test(own) && !theirs && !rest.length) return no('piece');
  // A brief asks; only what looks like a rule carries the warning about the PLU.
  const prefix = ruling ? (theirs ? undefined : FROM_YOURS) : NAMES_IT.test(own) || theirs ? undefined : FROM_BRIEF;
  return { why: null, strict: true, cites: cites(), ...(prefix ? { prefix } : {}) };
}

/** The page forbids what the sentence allows, or the other way round: read in the sentences of the page about the same thing. */
function contrary(said: string, onPage: string[]): boolean {
  const s = fold(said.replace(OVERLAP, ' '));
  const no = FORBIDS.test(s);
  if (!no && !/\bautoris|\badmis|\bpermis|\bpermet|\badmet|\baccepte|\btoler/.test(s)) return false;
  return objects(said.replace(/admet(?:tent)?|accepte(?:nt)?|tol[èe]re(?:nt)?/gi, 'autorise')).some((o) => {
    const same = onPage.map(fold).filter((p) => (FORBIDS.test(p) || ALLOWS.test(p)) && o.filter((w) => ` ${p}`.includes(` ${stem(w)}`) || ALIKE.some((re) => re.test(w) && re.test(` ${p}`))).length >= Math.ceil(o.length / 2));
    return same.length > 0 && same.every((p) => FORBIDS.test(p) !== no);
  });
}

/** Nothing names a file, but the figures or the words are only in one: Polis writes the reference itself. */
function whichFile(sentence: string, ev: Evidence): Ref | null {
  if (!ev.files) return null;
  const known = [...ev.toolText, ...ev.userText];
  const wanted = figures(withoutRefs(sentence)).filter((f) => f.unit && !holdsFigure(f, known));
  const said = quotes(sentence).filter((q) => q.reduce((n, p) => n + words(p), 0) >= 4 && !known.some((t) => holds(pad(t), q)));
  if (!wanted.length && !said.length) return null;
  const things = nounsOf(sentence.replace(new RegExp(FIGURE.source, FIGURE.flags), ' '));
  const about = [...things, ...governedBy(sentence).map((g) => g.name)];
  const near = (r: PageRead) => !mayRule({ n: r.n }, ev) || !about.length || governedBy(sentence).some((g) => g.re.test(foldWords(r.words))) || things.some((w) => pad(r.words).includes(` ${stem(w)}`));
  const p = ev.files.reads.find((r) => r.words && near(r) && wanted.every((f) => holdsFigure(f, [r.words])) && said.every((q) => holds(pad(r.words), q)));
  return p ? { n: p.n, from: p.page, to: p.page } : null;
}
const withRef = (s: string, r: Ref) => s.replace(/(\s*[.!?…]?\s*)$/, (end) => ` [PJ${r.n} p. ${r.from}]${end}`);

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
const OVERLAP = /(?:cliqu\w*|choisi\w*|bouton|affich\w+)\s+(?:sur\s+|le\s+bouton\s+)?«(?:(?!interdi|autoris|oblig|impos)[^»\d]){0,60}»|(?:pas|ni)\s+(?:une\s+)?surface\s+de\s+plancher\s+r[ée]glementaires?|d[ée]passements?\s*:?\s*(?:aucun|nul)(?![\wà-ÿ])|aucun\s+d[ée]passement(?=\s*(?:\(|$|\.|de\s+la\s+parcelle))|d[ée]pass\w*\s+(?:de\s+)?(?:la\s+)?parcelle|\b(?:votre|avec|sans)\s+autorisation|vous\s+avez\s+autoris[ée]\w*|v[ée]rifi[ée]\w*\s+au\s+PLU|il\s+faut\s+(?:d[’']abord\s+)?(?:cliquer|afficher|ouvrir|consulter|regarder|v[ée]rifier|relire)(?:\s+«(?:(?!interdi|autoris|oblig|impos)[^»\d]){0,60}»)?/gi;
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
  if (ranks(sentence)) return 'classement';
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
    if (!found.length && !byRef.length && !inTurn.length && (claims || BARE.test(sentence))) return 'regle'; // else `grounded` decides
    if (!found.length) {
      const from = (byRef.length ? byRef : inTurn).filter((x) => fits(x.source, null));
      if (!from.length && claims) return 'regle'; // else `grounded` decides
      if (byRef.length || claims) for (const x of from) backing.add(x.source);
    }
    return null;
  }

  const known = measuresOf([...ev.toolText, ...ev.userText]);
  return measured.every((f) => known.some((g) => holds1(f, g))) ? null : 'chiffre';
}

// --- the official text in place of the model's words --------------------------------------------

/** What is not known, said as such: figures only from what was read, and no clause beside that claims. */
const UNKNOWN = /\baucune? (?:regle|extrait|article|texte)s? (?:lue?s? )?ne (?:traite|parle|dit|mentionne|precise)\w*\b|\bnon (?:determine|lue?|connue?)|\bn (?:est|sont) pas (?:encore )?(?:determinee?s?|connue?s?|lue?s?)\b|\bn (?:a|ont|ai|avons) (?:pas|rien|aucune?|jamais)\b.*\b(?:lue?s?|trouvee?s?|pu)\b|\b(?:je|nous|on|polis) ne (?:me prononce|dispose|trouve|peux|peut|sais|sait|connais|connaissons|connait)\b|\brestent? (?:encore )?a (?:decouvrir|lire|verifier|determiner|chercher|confirmer|trouver)\b/;
function onlyUnknown(s: string, ev: Evidence): boolean {
  if (!UNKNOWN.test(foldWords(s)) || neverSaid(s) || quotes(s).length || CAPACITY.test(s)) return false;
  const texts = [...ev.toolText, ...ev.userText, ...ev.extracts.map((x) => about(x.source))];
  if (!figures(withoutRefs(s)).every((f) => !f.unit || holdsFigure(f, texts))) return false;
  return clausesOf(s).every((c) => UNKNOWN.test(foldWords(c)) || points(c) || (!figures(withoutRefs(c)).some((f) => f.unit) && !deontic(c) && !saysNone(c) && (!claimsRight(c) || c.trim().split(/\s+/).length < 7 && !/(?<![\wà-ÿ])(?:est|sont|doi(?:t|vent)|peu(?:t|vent)|pouvez|faut)(?![\wà-ÿ])/i.test(c))));
}
/** Something that is there or drawn, not a rule: its height is a fact. */
const EXISTING = /dessin|(?<![\wà-ÿ])(?:votre|vos)\s+(?:projet|volume|b[âa]timent|maison|immeuble|b[âa]ti)|voisin|mitoyen|variante|existant|cadastre|arbres?(?![\wà-ÿ])|ch[êe]ne|platane|tilleul|soleil|(?<![\wà-ÿ])(?:passe|passent|pass[ée]e?s?)\s+de(?![\wà-ÿ])|(?<![\wà-ÿ])vent(?![\wà-ÿ])|^\W*[A-D]\s*[,:(]/i;
/** The sentence tells what the règlement says: it would not stand without an extract, or gives a figure for its subject. */
function statesRule(sentence: string, head: string, ev: Evidence): boolean {
  const own = sentence.replace(/«[^»]*(?:»|$)|“[^”]*(?:”|$)/g, ' ').replace(/\([^()]*(?<![\wà-ÿ])(?:art(?:icle)?|page|p)(?![\wà-ÿ])[^()]*\)/gi, ' ');
  if (/\?\s*$/.test(own) || !/[\p{L}\d]/u.test(own)) return false;
  // Words that only lead to a quotation, checked apart: "L’article dit : « … »".
  if (own !== sentence && !figures(withoutRefs(own)).some((x) => x.unit) && !claimsRight(own) && !deontic(own)) return false;
  if (grounded(own, head, { ...ev, extracts: ev.extracts.filter((x) => x.source.kind === 'zonage') }, false)) return true;
  return (!EXISTING.test(own) || (ofLaw(own) && !DRAWING.test(own))) && governedBy(own).some((g) => g.strong) && figures(withoutRefs(own)).some((x) => x.unit && x.unit !== '°') && !defines(own);
}
/** The extracts a sentence is about, best first: its article, else its subject, its figures, its place, its words. Two at most. */
function sourcesFor(sentence: string, head: string, ev: Evidence): ChatSource[] {
  const named = refs(sentence);
  const whole = governedBy(sentence).length ? sentence : `${head} ${sentence}`;
  const what = governedBy(whole);
  const found = figures(withoutRefs(sentence)).filter((x) => x.unit);
  const things = nounsOf(whole.replace(REF, ' ')).filter((w) => !FILLER.test(w));
  const places = placesIn(whole);
  const scored = ev.extracts.filter((x) => x.source.kind === 'extrait' || x.source.kind === 'plan').map(({ source: s, turn }) => {
    const byRef = named.length > 0 && !!s.article && named.some((r) => refOf(s).endsWith(r) || r.startsWith(refOf(s)));
    const label = governedBy(s.label);
    const text = pad(about(s));
    const same = what.filter((g) => label.includes(g)).length * 2 + what.filter((g) => g.re.test(foldWords(about(s)))).length;
    const score = (turn ? 1 : 0) + (byRef ? 6 : 0) + same + 2 * found.filter((x) => figures(sourceText(s)).some((g) => sameFigure(x, g))).length
      + 2 * places.filter((p) => placesIn(about(s)).includes(p)).length + (things.length ? (2 * things.filter((w) => text.includes(` ${stem(w)}`)).length) / things.length : 0);
    // An extract of another sector only when the sentence names that sector.
    const elsewhere = /autre secteur/.test(s.status ?? '') && !sectorsIn(sentence).some((c) => sectorsIn(`${s.label} ${s.scope ?? ''}`).includes(c));
    return { s, score, fits: !elsewhere && (byRef || same > 0) };
  }).filter((x) => x.fits).sort((a, b) => b.score - a.score);
  return scored.filter((x, i) => i < 2 && x.score >= scored[0].score - 0.5).map((x) => x.s);
}
/** Its exact words. A long extract is cut to the sentences with a figure of the rule and to its exceptions, and the cuts are marked. */
function officialText(s: ChatSource): string {
  const quote = (s.quote ?? '').replace(/^\s*[«"]\s*|\s*[»"]\s*$/g, '').replace(/\s+/g, ' ').trim();
  let words = /:\s*$/.test(s.before ?? '') && s.before!.length < 200 ? `${s.before!.trim()} ${quote}` : quote;
  if (quote.length > 700) {
    const all = sentences(quote);
    const value = figures(s.value ?? '').filter((x) => x.unit);
    const keep = all.map((x) => CONDITION.test(x) || figures(x).some((g) => value.some((v) => sameFigure(v, g))));
    if (keep.some(Boolean)) words = all.map((x, i) => (keep[i] ? x.trim() : i && !keep[i - 1] ? '' : '[…]')).filter(Boolean).join(' ');
  }
  const where = [s.scope && s.scope.length < 90 && s.scope, s.article && `article ${s.article}`, s.page && `page ${s.page}`, s.kind === 'plan' ? 'lu sur le plan, à vérifier' : !RETAINED.test(s.status ?? '') && 'non retenu'].filter(Boolean).join(', ');
  return `${s.label} : « ${words} »${where ? ` (${where})` : ''}.`;
}

/** `final` false = still streaming: the unfinished last sentence is held back until it can be checked. */
// --- refuse by default ---------------------------------------------------------------------

/** "Ne peut pas dépasser" and "ne peut excéder" set a maximum: they forbid nothing else. */
const asMax = (folded: string) => folded.replace(/\b(?:ne|n) (?:peut|peuvent|doit|doivent|pourra|devra)(?: pas)? (?:depasser|exceder|etre superieure?s? a)\b/g, 'maximum');
/** A number of a tool that counts things ("6 platanes", "21 décembre") is no measure: it backs neither 6 m nor 21 m. */
const COUNTED = new RegExp(`(?<![\\d.,])\\d+(?:[.,]\\d+)?\\s+(?!${ADJ}(?:${UNIT}))(?=[a-zà-ÿ]{3,})`, 'gi');
/** Tool results are JSON: "niveaux":3 is 3 storeys, and the number of a page or an article measures nothing. */
const plainData = (t: string) => t.replace(/"(?:page|article|numero|n|id|url|date)"\s*:\s*(?:"[^"]*"|[\d.]+)/g, ' ').replace(/"(niveaux|etages|places|logements)"\s*:\s*(\d+)/g, '"$1": $2 $1');
const measuresOf = (texts: string[]): Figure[] => texts.flatMap((t) => figures(plainData(t).replace(COUNTED, ' ')));
const holds1 = (f: Figure, g: Figure) => (!g.unit || !f.unit || g.unit === f.unit) && Math.abs(g.value - f.value) <= 0.5 * 10 ** -f.decimals + 1e-9;
const RULED_UNIT = /^(?:m|%|niveaux?|etages?|places?|)$/;
/** The figure, where the tool speaks of the same thing: 6 m of height back no setback of 6 m. */
const factOf = (f: Figure, what: Subject[], texts: string[]): boolean => texts.map(plainData).some((t) => [...t.matchAll(FIGURE)].some((m) => {
  const g = figures(m[0])[0];
  if (g && !RULED_UNIT.test(f.unit ?? '')) return holds1(f, g); // hours, degrees, dates: no rule is told in them
  if (!g || !holds1(f, g) || (!g.unit && /^\s+[a-zà-ÿ]{3,}/i.test(t.slice(m.index + m[0].length)))) return false;
  const near = t.slice(Math.max(0, m.index - 90), m.index + m[0].length + 40).replace(/[_":{}[\]]+/g, ' ');
  const there = governedBy(`${near} ${/niveaux/i.test(near) ? '2 niveaux' : ''}`);
  return what.some((w) => there.includes(w));
}));
const GRANTS = /\bpe(?:ut|uvent|uvez)\b|\bpourr|\bpossib|\bautoris|\badmis|\bpermi[st]|\bpermet|\baccept|\blibre/;
const NOT_REQUIRED = /\b(?:pas|aucune?|ni|plus)\b.{0,20}\b(?:oblig|exig|impos|requis|demand|necessaire|besoin)|\b(?:oblig|exig|impos|requis|necessaire)\w*\b.{0,12}\bpas\b/;
/** Extracts that say it: every subject, every figure under the same terms, the same sense, most of the words. */
function rulesBack(s: string, head: string, ev: Evidence): ChatSource[] | null {
  const named = refs(s);
  const all = ev.extracts.map((x) => x.source).filter((x) => x.kind === 'extrait' || x.kind === 'plan');
  const byRef = all.filter((x) => x.kind === 'plan' || !named.length || named.some((r) => refOf(x).endsWith(r) || r.startsWith(refOf(x))));
  if (named.length && !byRef.some((x) => x.kind === 'extrait')) return null;
  const whole = `${s} ${governedBy(s).length ? '' : head}`;
  const what = governedBy(whole);
  const speaks = (x: ChatSource) => { const theirs = governedBy(`${about(x)} ${x.scope ?? ''}`); return what.filter((g) => theirs.includes(g)); };
  const mine = what.length ? byRef.filter((x) => speaks(x).length) : byRef;
  if (!mine.length) return null;
  if (!what.every((g) => mine.some((x) => speaks(x).includes(g)))) return null;
  const found = figures(withoutRefs(s)).filter((f) => f.unit || Number.isNaN(f.value));
  // "Dix arbres" is a number too: another one than that of the extract is another rule.
  const counts = (t: string) => [...t.matchAll(new RegExp(`(?<![\\wà-ÿ.,+])(\\d+|${NUMBERS})\\s+(?!${ADJ}(?:${UNIT}))(?=[a-zà-ÿ]{3,})`, 'gi'))].map((m) => (/^\d/.test(m[1]) ? Number(m[1]) : numberOf(m[1]))).filter((n) => n > 1);
  const theirs = mine.flatMap((x) => counts(about(x)));
  if (counts(withoutRefs(s)).some((n) => !theirs.includes(n))) return null;
  const from = new Set<ChatSource>();
  for (const f of found) {
    const hit = mine.find((x) => figures(sourceText(x)).some((g) => sameFigure(f, g)) && sameTerms(x, s, head, f, ev));
    if (!hit) return null;
    from.add(hit);
  }
  const texts = (found.length ? [...from] : mine).map((x) => pad(x.kind === 'plan' ? `${about(x)} plan ${x.document ?? ''} ${x.status ?? ''}` : about(x)));
  const said = asMax(fold(s));
  if (FORBIDS.test(said) && !texts.some((t) => FORBIDS.test(asMax(t)))) return null;
  if (NOT_REQUIRED.test(said) && !texts.some((t) => NOT_REQUIRED.test(t))) return null;
  const things = nounsOf(s.replace(REF, ' ')).filter((w) => !FILLER.test(w));
  const share = things.length ? things.filter((w) => texts.some((t) => t.includes(` ${stem(w)}`) || ALIKE.some((re) => re.test(w) && re.test(t)))).length / things.length : 1;
  // "Vous pouvez occuper le terrain", where the extract sets a limit: the permission alone is not what it says.
  if (!found.length && GRANTS.test(said) && !FORBIDS.test(said) && texts.some((t) => figures(t).some((f) => f.unit))) return share >= 0.75 && things.length > 1 ? mine : null;
  return share >= (found.length ? 0.34 : 0.6) ? (found.length ? [...from] : mine) : null;
}
const FILLER = /^(?:vous|ailleurs|seuls?|seules?|couvrir|couvre|place|placer|garder|laisser|reste|rester|mesure|atteindre|monter|aller|dessin|savoir|dire|environ|valeur|partie|cela|avoir|ainsi|soit|sera|seront|devra|devront|autour|entre)$/;

/**
 * Null when the sentence says nothing of what a règlement governs, or when something backs it. `head`: the heading of
 * its list. `from`: a rule was shown just before, with its extract ("Votre projet peut monter jusque-là").
 */
function grounded(sentence: string, head: string, ev: Evidence, from: boolean): Refusal | null {
  // The words of an extract are checked by `invented`.
  let own = sentence.replace(/«[^»]*(?:»|$)|“[^”]*(?:”|$)/g, (q) => (fold(q).split(' ').length < 4 && ![...ev.toolText, ...ev.extracts.map((x) => about(x.source))].some((t) => pad(t).includes(pad(q))) ? q : ' ')).replace(LINK, ' ').replace(OVERLAP, ' ').replace(FILE_REF, ' ').replace(IN_APP, 'modification').replace(/(?<![\wà-ÿ])cartes?\s+«[^»]*»(?:\s*(?:,|et)\s*«[^»]*»)*/gi, 'carte');
  if (/\?\s*[»”"*]*\s*$/.test(own)) return null;
  // The reference of a quotation, checked before.
  if (/[«“]/.test(sentence)) own = own.replace(/\([^()]*(?<![\wà-ÿ])(?:art(?:icle)?|page|p)(?![\wà-ÿ])[^()]*\)/gi, (m) => (figures(withoutRefs(m)).some((f) => f.unit) || CLAIM.test(m) ? m : ' '));
  const rules = ev.extracts.map((x) => x.source).filter((x) => x.kind === 'extrait');
  const kept = rules.filter((x) => RETAINED.test(x.status ?? '')).map((x) => x.quote ?? '');
  if (fold(own) && kept.some((q) => pad(q).includes(` ${fold(own)} `))) return null;
  const outright = saidOutright(own.replace(REF, ' '));
  const never = outright.map((c) => against(c, rules.map((x) => ({ label: x.label, value: x.value ?? '', quote: x.quote ?? '' })))).find(Boolean) ?? neverSaid(own, kept);
  if (never) return never;

  const parts = clausesOf(own);
  // "Lisez le règlement, qui autorise les toits plats" points nowhere: it claims.
  const said = parts.filter((c) => (!points(c) || (CLAIM.test(c) && !/(?<![\wà-ÿ])(?:quel\w*|si|s[’']il|qu\w*|combien|comment|aucune?|non|pas)(?![\wà-ÿ])/i.test(c))) && !/^\s*(?:si|s[’']il|pour\s+savoir)(?![\wà-ÿ])/i.test(c)).join(', ');
  const listed = /prescription|servitude/i.test(own) && !CLAIM.test(own) && ev.extracts.some((x) => x.turn && x.source.kind === 'zonage');
  if (!said || listed) return null;
  if ((JUST_THERE.test(said) || (IS_THE_RULE.test(own) && !DOUBT.test(own))) && !from) return 'regle';
  const found = figures(withoutRefs(said)).filter((f) => f.unit || Number.isNaN(f.value));
  const under = governedBy(said).length ? '' : head && (found.length || said.trim().split(/\s+/).length < 6) ? head : '';
  const what = governedBy(`${under} ${said}`);
  if (!what.length) {
    if (harmlessKind(said) || harmlessKind(own) || suggests(own) || rulesBack(said, head, ev)) return null;
    // "Oui.", "Pour cela, regardez là": no word of the land in it.
    if (!found.length && !claimsRight(said) && !deontic(said) && !saysNone(said) && !nounsOf(said).some((w) => !FILLER.test(w))) return null;
    const known = [...ev.toolText, ...ev.userText];
    // What is retained or confirmed is checked by `claimsRetained`; the zone and its sectors, by their code.
    const code = /(?<![\wà-ÿ])(?:\d?A?U|[AN])[A-Z]?[a-z\d]*(?![\wà-ÿ])/.exec(said.replace(/^\W*\S+/, ''))?.[0];
    if (!deontic(said) && !saysNone(said) && (/(?<![\wà-ÿ])(?:reten[ui]|confirm|r[ée]cup[ée]r|sources?\s*:|r[èe]glement\s*:|g[ée]oportail)/i.test(own) || (code && code.length > 1 && known.concat(ev.extracts.map((x) => about(x.source))).some((t) => t.includes(code))))) return null;
    if (deontic(said) || claimsRight(said) || (/(?<![\wà-ÿ])pe(?:ut|uvent|uvez)(?![\wà-ÿ])/i.test(said) && /parcelle|terrain|(?<![\wà-ÿ])ici(?![\wà-ÿ])|quartier/i.test(said))) return 'regle';
    // A fact in the words of a tool, or the announcement of a list.
    if (/:\s*\**\s*$/.test(own) || DRAWING.test(said) || told(said, ev) || (found.length > 0 && found.every((f) => measuresOf(known).some((g) => holds1(f, g))))) return null;
    // A title: no verb, nothing claimed.
    const flat = foldWords(said);
    const title = flat.split(' ').length < (official(said) ? 4 : 8) && !/[.!]\W*$/.test(own) && !found.length
      && !/\b(?:est|sont|etes|ont|avez|va|vont|reste|passe|fait|sera|seront|peut|peuvent|pouvez|doi\w+|devez|a|laiss\w+|ne|aucune?|pas|sans|infraction)\b/.test(flat);
    return !title ? 'regle' : null;
  }
  // "Hauteur maximale :", "## Toitures" announce; they say nothing yet.
  if (!found.length && !CLAIM.test(said) && (/:\s*\**\s*$/.test(own) || said.trim().split(/\s+/).length < 4)) return null;
  // "Hauteur maximale : non déterminé, pour la même raison."
  if (!found.length && !CLAIM.test(said) && parts.some(points) && (!claimsRight(said) || said.split(',').every((c) => c.trim().split(/\s+/).length < 4))) return null;
  if (rulesBack(said, head, ev)) return null;
  if (defines(said) && !found.length) return null;
  if (claimsRight(`${under} ${said}`) || ofLaw(said) || deontic(said)) return 'regle';
  const known = [...ev.toolText, ...ev.userText];
  if (found.length) {
    // Given for what the plan or the text says, and no extract has it.
    if (SAYS_SO.test(foldWords(said))) return 'regle';
    // A figure of an extract, told of another place or under other terms: a tool that repeats the extract does not back it.
    if ((placesIn(said).length || saysEverywhere(said)) && !DRAWING.test(said) && !/(?<![\wà-ÿ])(?:votre|vos|voisin\w*|projet|variante|volume)(?![\wà-ÿ])/i.test(said)
      && found.some((f) => ev.extracts.some(({ source: x }) => (x.kind === 'plan' || x.kind === 'extrait') && figures(sourceText(x)).some((g) => sameFigure(f, g) && g.unit === f.unit)))) return 'regle';
    // A figure that is known tells a fact only of something that is there or drawn: "quatre niveaux de plus" is of nothing.
    if ((what.some((g) => g.strong) && !THERE.test(said)) || /(?<![\wà-ÿ])(?:comme|(?<!pas\s)encore|au-dessus|de\s+plus|disposez)(?![\wà-ÿ])/i.test(said)) return 'regle';
    // Clause by clause: "Le terrain fait 734 m² et votre dessin en occupe 318 m²."
    const data = measuresOf(known);
    return said.split(/,\s|;|(?<![\wà-ÿ])(?:et|avec|pour)(?![\wà-ÿ])/i).every((c) => {
      const about = governedBy(c);
      return figures(withoutRefs(c)).filter((f) => f.unit || Number.isNaN(f.value)).every((f) => factOf(f, about.length ? about : what, known) || (!about.length && data.some((g) => g.unit && holds1(f, g))));
    }) ? null : 'regle';
  }
  if (harmlessKind(said) || (!what.some((g) => g.strong) && suggests(own)) || defines(said) || tellsEffect(said) || advises(said) || DRAWING.test(said)) return null;
  // It speaks of such a subject and claims nothing: no figure, no "no", no law, nothing of what may be done.
  if (!saysNone(said) && !official(said) && !/(?<![\wà-ÿ])(?:ne|n[’']|sans|libre\w*|ici|toujours|partout|habituel\w*|suffi\w*|compris\w*|compt\w+|vaut|valent|mesur\w+\s+depuis)(?![\wà-ÿ])/i.test(said) && HARMLESS_VERB.test(foldWords(said))) return null;
  return told(said, ev) ? null : 'regle';
}
/** What a design does or a thing is, not what a text asks. */
const HARMLESS_VERB = /\b(?:designe|consiste|fonctionne|peut (?:se distinguer|marquer|servir|former|creer|aider|devenir)|donne une idee|ressemble|rappelle|marque|cree|forme|apporte|prolonge|relie|regroupez|accompagne|structure|anime|longe|borde)\w*\b/;
const SAYS_SO = /\b(?:(?:le|du|au) (?:plan(?! masse)|plui?|reglement|zonage)|l (?:article|extrait)|(?:hauteur|recul|retrait|emprise) (?:au|du) plan)\b/;
const THERE = /dessin|(?<![\wà-ÿ])ombre|passe\s+de|voisin|immeuble|b[âa]timent|maison|volume|projet|parcelle|terrain|variante|gauche|droite|(?<![\wà-ÿ])(?:est|ouest|nord|sud|rue|site|niveaux|vous\s+avez)(?![\wà-ÿ])|n°|^\W*[A-D]\s*[,:(]/i;
/** A fact of the site in the words of a tool. */
function told(s: string, ev: Evidence): boolean {
  // "La hauteur du théâtre ne compte pas": no tool says no in these words.
  if (saysNone(s) || /(?<![\wà-ÿ])(?:ne|n[’'])\s*[\wà-ÿ]+\s+(?:pas|plus|jamais)(?![\wà-ÿ])/i.test(s)) return false;
  const things = nounsOf(s).filter((w) => !FILLER.test(w) && !(w in WORDS));
  // "un" is an article.
  const share = new RegExp(FIGURE.source, 'i').test(s) || /\d/.test(s) || new RegExp(`(?<![\\wà-ÿ])(?!une?(?![\\wà-ÿ]))${NUMBER}`, 'i').test(s) ? 0.5 : 0.6;
  const texts = [...(ev.files?.reads.filter((p) => !mayRule({ n: p.n }, ev)).map((p) => p.words) ?? []), ...ev.toolText, ...ev.userText, ...ev.extracts.map((x) => about(x.source))].map(pad);
  return things.length > 0 && things.filter((w) => texts.some((t) => t.includes(` ${stem(w)}`))).length >= things.length * share;
}
/** Allowed by the person, in the app: "La modification autorisée est faite." */
const IN_APP = /(?:modifications?|envois?|actions?|changements?)\s+(?:autoris|permis|interdi)[\wà-ÿ]*/gi;
/** "R+4+C se lit : un rez-de-chaussée, quatre étages et un couronnement": what the sign means, when the count is right. */
function readsLevels(s: string): boolean {
  const m = /^\W*R\s?\+\s?(\d+)(?:\s?\+\s?[A-Z])?\W*\s(?:se\s+lit|signifie|veut\s+dire|d[ée]signe)(?![\wà-ÿ])/i.exec(s);
  if (!m || claimsRight(s) || deontic(s) || ofLaw(s)) return false;
  return figures(s).every((f) => (f.unit === 'R+' ? f.value === Number(m[1]) : f.unit === 'niveaux' && (f.value === Number(m[1]) || (f.value === Number(m[1]) + 1 && /niveaux/i.test(s)))));
}
const JUST_THERE = /(?<![\wà-ÿ])(?:jusque[- ]l[àa]|(?:jusqu[’']\s?)?[àa]\s+(?:ce|cette)\s+(?:niveau|hauteur|cote|limite|valeur))(?![\wà-ÿ])|(?<![\wà-ÿ])(?:basez|calez|r[ée]glez|fondez|appuyez)(?![\wà-ÿ])/i;

/** A page of a joined brief that says it, for a sentence without its reference. Never a page that looks like a règlement. */
function saidBy(s: string, ev: Evidence): Ref | null {
  if (!ev.files || ofLaw(s) || deontic(s) || (claimsRight(s) && /(?<![\wà-ÿ])(?:ici|parcelle|terrain|quartier)(?![\wà-ÿ])/i.test(s))) return null;
  const found = figures(withoutRefs(s)).filter((f) => f.unit);
  const things = nounsOf(s);
  const page = ev.files.reads.find((p) => p.words && !mayRule({ n: p.n }, ev) && found.every((f) => holdsFigure(f, [p.words])) && governedBy(s).every((g) => g.re.test(foldWords(p.words)))
    && things.filter((w) => pad(p.words).includes(` ${stem(w)}`)).length >= Math.max(1, things.length / 2));
  return page ? { n: page.n, from: page.page, to: page.page } : null;
}

/** "Oui." to "Puis-je monter à 24 m ?" says a rule: the question, read as a statement, must be backed. */
function yesNo(s: string, ev: Evidence): Refusal | null {
  const q = inFrench(bare(ev.question)).replace(/\?/g, ' ');
  if (!BARE.test(s) || /non\s+d[ée]termin/i.test(s) || governedBy(s).length || foldWords(s).split(' ').length > 5 || !governedBy(q).length || !claimsRight(q)) return null;
  if (!/^\W*non(?![\wà-ÿ])/i.test(s)) return neverSaid(q) ?? (rulesBack(q, '', ev) ? null : 'regle');
  const asked = figures(q).filter((f) => f.unit);
  const over = ev.extracts.some(({ source: x }) => x.kind === 'extrait' && bound(about(x)) > 0 && governedBy(about(x)).some((g) => governedBy(q).includes(g))
    && figures(sourceText(x)).some((g) => asked.some((f) => f.unit === g.unit && f.value > g.value)));
  return over ? null : 'regle';
}

export function checkAnswer(text: string, ev: Evidence, final: boolean): Checked {
  const asked = isRule(bare(ev.question));
  const cited = new Set<ChatSource>();
  const files: FileCite[] = [];
  const rows = text.split('\n').map((r) => named(r, ev));
  let heading = ''; // "Hauteur maximale :" governs the list under it
  let last = ''; // the sentence before, for "Cette règle est…"
  let afterFile = false; // the sentence before took a rule from a joined file, or was withheld for it
  let units: string[] = []; // of the columns of a table
  let ofDoc = !!ev.files && NAMES_IT.test(ev.question); // the sentences before speak of the joined document itself
  let open = false; // a quotation that began on an earlier line
  const given = new Set<string>(); // official texts already in the answer: two tools may return the same one
  const everywhere: { piece: Piece; line: Piece[]; words: string; s: string }[] = [];
  const lines = rows.map((row, i) => {
    // Each line of a quotation is checked as one: "> …", or between marks set on other lines.
    const quoted = /^\s*>\s*(?!.*[«“"])(?=\S)/.exec(row);
    const closes = row.lastIndexOf('»');
    const opens = row.lastIndexOf('«');
    const wasOpen = open;
    const wrap = (s: string, first: boolean) => (quoted ? `« ${s.replace(/^\s*>\s*/, '')} »` : wasOpen && first ? `« ${s}` : s);
    if (opens !== closes) open = opens > closes;
    const item = /^\s*(?:[-–—*•|]|\d+[.)])\s/.test(row);
    if (!item && row.trim()) heading = '';
    const table = row.includes('|') && (TABLE_RULE.test(rows[i + 1] ?? '') ? 'head' : units.length ? 'row' : null);
    if (table === 'head') units = cellsOf(bare(row)).map((c) => UNIT_HEAD.exec(c)?.[1] ?? '');
    else if (!table) units = [];
    const parts = quoted || table || (wasOpen && closes < 0) ? [row] : sentences(row);
    if (!final && i === rows.length - 1) parts.pop();
    const pieces: Piece[] = [];
    let previous = '';
    for (const said of parts) {
      let s = inFrench(bare((table === 'row' ? cellsOf(said).map((c, k) => (units[k] && JUST_A_NUMBER.test(bare(c)) ? `${c.trimEnd()} ${units[k]} ` : c)).join('|') : said).replace(/(?<![\wà-ÿ])une\s+place\s+(?=pour\s+s|où|publique|assise)/gi, 'un lieu ')));
      const after = !table && said === parts.at(-1) && UNIT_FIRST.exec(bare(rows[i + 1] ?? ''));
      if (after) s = `${s.trimEnd()} ${after[1]}`;
      const context = `${item || table ? heading : ''} ${s.trim().split(/\s+/).length < 5 ? previous : ''} ${s}`;
      // A fact of the site told on the way: "La station est à 220 m."
      const aside = !governedBy(s).length && !claimsRight(s) && !ofLaw(s) && !BARE.test(s) && s.trim().split(/\s+/).length > 4;
      const strict = isRule(context) || (UP_TO.test(s) && figures(withoutRefs(s)).some((f) => !f.unit)) || (table === 'row' && /r[èe]gles?(?![\wà-ÿ])|PLU|maxi|limite|plafond|autoris/i.test(heading) && TOPIC.test(s)) || (asked && !aside && !DRAWING.test(s) && (BARE.test(s) || figures(withoutRefs(s)).some((f) => f.unit || Number.isNaN(f.value))));
      let shown = said;
      let asIs = false; // tells no rule: where to look, what a word means, what a document does not say
      let refused: Refusal | null = !s.trim() ? null : wrongAlso(s, last, ev) ? 'regle' : null;
      if (s.trim() && !refused) {
        const whole = wrap(s, said === parts[0]);
        const bareOfFigures = !figures(withoutRefs(s)).some((f) => f.unit || Number.isNaN(f.value));
        // Nothing about the rule is told: where to look, what a word means, what a form would do.
        const harmless = !/[«“]/.test(s) && !fileRefs(s).length && (readsLevels(s) || onlyUnknown(s, ev) || (bareOfFigures && (onlyPoints(s) || (defines(s) && !deontic(s)))) || supposes(s));
        const own = ev.files ? fileRefs(s) : [];
        // A list under "D’après votre document [PJ1 p. 2] :" rests on that page.
        const refs = own.length ? own : item && ev.files ? fileRefs(heading) : [];
        const lead = (v: FileVerdict) => { if (v.prefix && !FROM_FILE.test(heading)) shown = shown.replace(/^(\s*(?:[-–—*•]\s+|\d+[.)]\s+|\|\s*)?)/, `$1${v.prefix}`); };
        const has = figures(withoutRefs(s)).some((f) => f.unit);
        // While files are joined, what goes on from one, or says no to something, is read as a rule.
        if (harmless) refused = neverSaid(s) && !defines(s) ? 'regle' : null;
        else if (!refs.length && ev.files && docSilent(s, last, ev)) refused = null;
        else if (!refs.length && ev.files && !has && goesOn(s) && !DOUBT.test(s) && (afterFile || (!cited.size && IS_THE_RULE.test(s)))) refused = 'piece';
        else if (!refs.length && ev.files && (!ev.files.names.length || ev.files.names.some(({ n }) => mayRule({ n }, ev))) && asked && JUST_YES.test(s) && MAY_BUILD.test(bare(ev.question)) && !NAMES_IT.test(ev.question)) refused = 'piece';
        else if (!refs.length && ev.files && MORE.test(s) && !DOUBT.test(s)) refused = 'piece';
        else if (!refs.length && ev.files && strict && INSTEAD.test(s) && /document|fichier|joint|pdf/i.test(s) && !DOUBT.test(s)) refused = 'piece';
        else if (own.length && nameAsRule(s, own, ev)) refused = 'piece';
        else refused = refs.length ? null : check(whole, strict || (!!ev.files && saysNone(s)), ev, cited, item ? heading : last, item ? heading : '')
          // "Pas de toiture terrasse ici": an official extract must say no to it.
          ?? (ev.files && saysNone(s) && !CLAIM.test(s) && !SILENT.test(fold(s)) && !ev.extracts.some((x) => forbidsIt(x.source, s)) ? 'regle' : null);
        const silent = !!ev.files && !refs.length && docSilent(s, last, ev);
        // "Non. Aucun parking n’est demandé [PJ1 p. 2].": the answer is about the brief.
        ofDoc = !!ev.files?.names.length && !ev.files.names.some(({ n }) => mayRule({ n }, ev)) && (NAMES_IT.test(s) || (ofDoc && /^\W*(?:il|elle)(?![\wà-ÿ])/i.test(s)));
        const itsWords = ofDoc && bareOfFigures && !NAMES_IT.test(s) && !claimsRight(s) && !ofLaw(s) && !deontic(s);
        const short = !!ev.files?.names.length && JUST_YES.test(s) && !ev.files.names.some(({ n }) => mayRule({ n }, ev)) && (fileRefs(row).length > 0 || NAMES_IT.test(row));
        if (short) refused = null;
        asIs = harmless || silent || itsWords || short;
        if (!refs.length && !refused && !silent && !short && !harmless && !itsWords) {
          refused = table === 'head' && !deontic(s) && bareOfFigures ? null : grounded(s, item || table ? heading : '', ev, cited.size > 0 && !afterFile) ?? (ev.files?.names.length && !ev.files.names.some(({ n }) => mayRule({ n }, ev)) ? null : yesNo(s, ev));
          const at = refused === 'regle' ? saidBy(s, ev) : null;
          const v = at && checkPiece(whole, [at], strict, ev, cited, last, '');
          if (at && v && !v.why) {
            refused = null;
            files.push(...v.cites);
            shown = withRef(said, at);
            lead(v);
          }
        } else if (refs.length && !refused && (refs.some((r) => mayRule(r, ev)) || THE_PLU.test(s))) refused = grounded(s.replace(FILE_REF, ' '), '', { ...ev, extracts: [] }, true) === 'capacite' ? 'capacite' : null;
        if (refs.length && !refused) {
          const v = checkPiece(whole, refs, strict || (refs.some((r) => mayRule(r, ev)) && governedBy(s).length > 0 && figures(withoutRefs(s)).some((f) => f.unit)), ev, cited, item ? heading : last, item ? heading : '');
          // Under such a heading, a line may still come from Polis itself.
          refused = v.why && !own.length ? check(whole, strict, ev, cited, heading, heading) : v.why;
          if (!refused) files.push(...v.cites);
          if (!refused) lead(v);
          afterFile = refused ? strict || has : !!v.strict;
        } else if (refused && !strict && (refused === 'chiffre' || refused === 'citation')) {
          const at = whichFile(s, ev);
          const v = at && checkPiece(whole, [at], strict || mayRule(at, ev), ev, cited, last, '');
          if (at && v && !v.why && !grounded(s, '', { ...ev, extracts: [] }, true)?.startsWith('capacite')) {
            refused = null;
            files.push(...v.cites);
            shown = withRef(said, at);
            lead(v);
          }
          afterFile = v ? !!v.why || !!v.strict : true;
        } else if (!refs.length && refused !== 'piece') afterFile = refused ? !!ev.files && strict : afterFile && !has && !strict;
      }
      // "Votre dessin fait 10 m de haut ; la règle est de 13 m (art. 10)": two sources, one sentence.
      const halves = (refused === 'regle' || refused === 'statut' || refused === 'chiffre') && !table && !/[«“]/.test(s) ? s.split(/\s*;\s*|\s+et\s+(?=(?:l[ea]|votre)\s)/) : [];
      if (halves.length > 1 && halves.every((h) => governedBy(h).length > 0 || fileRefs(h).length > 0 || DRAWING.test(h))) {
        const each = halves.map((h) => checkAnswer(h, ev, true));
        if (each.every((c) => !refusals(c).length)) {
          refused = null;
          for (const x of each.flatMap((c) => c.cited)) cited.add(x);
        }
      }
      // A rule is told in the words of its extract, whether the model reworded it well or not.
      const over = item || table ? heading : '';
      // Refused, but its figures are those of an extract on the same subject: the exact words are always right.
      const near = refused === 'regle' && !ev.files && !neverSaid(s) && !against(s, []) && !ev.asWritten ? sourcesFor(s, over, ev)[0] : undefined;
      const same = near && figures(withoutRefs(s)).filter((x) => x.unit);
      const article = refs(s);
      if (near && same!.length && !DRAWING.test(s) && !sectorsIn(s).length && (!article.length || article.some((r) => refOf(near).endsWith(r) || r.startsWith(refOf(near)) && near.article)) && same!.every((x) => figures(sourceText(near)).some((g) => sameFigure(x, g)))) refused = null;
      if (s.trim() && !ev.asWritten && !refused && !asIs && table !== 'head' && !fileRefs(shown).length && !fileRefs(heading).length && (near || statesRule(s, over, ev))) {
        const from = sourcesFor(s, over, ev);
        if (from.length) {
          const fresh = [...new Set(from.map(officialText))].filter((x) => !given.has(x));
          for (const x of from) { given.add(officialText(x)); cited.add(x); }
          const text = fresh.join(' ');
          if (text) pieces.push({ official: true, text: table ? `| ${text.replace(/\|/g, '/')} |${' |'.repeat(Math.max(0, cellsOf(row.trim().replace(/^\||\|$/g, '')).length - 1))}` : `${/^\s*(?:[-–—*•]\s+|\d+[.)]\s+)?/.exec(said)![0]}${text}${/\s*$/.exec(said)![0]}` });
          previous = s;
          last = s;
          continue;
        }
        // A figure given for a rule, and no extract on that subject.
        if (figures(withoutRefs(s)).some((x) => x.unit) && (claimsRight(s) || ofLaw(s) || deontic(s))) refused = 'regle';
      }
      if (!refused) {
        const piece: Piece = { text: shown };
        pieces.push(piece);
        const words = saysEverywhere(s);
        if (words && (strict || RULE_WORD.test(s) || /appliqu|valable|(?<![\wà-ÿ])vau(?:t|dra)(?![\wà-ÿ])|c[’']est/i.test(s))) everywhere.push({ piece, line: pieces, words, s });
      }
      else if (pieces.at(-1)?.refused !== refused) pieces.push({ refused });
      previous = s;
      if (s.trim()) last = s;
    }
    if (table === 'head') heading = bare(row).replace(/\|/g, ' ');
    else if (!item && /:\s*\**\s*$|^\s*#|^\s*\*\*[^*]+\*\*\s*$/.test(row)) heading = row;
    return pieces;
  });
  const limited = [...cited].filter((s) => limitsOf(s).length);
  for (const { piece, line, words, s } of everywhere) {
    // The extract may say "toute construction" itself, or the sentence may tell the case.
    if (limited.some((x) => !pad(about(x)).includes(pad(words)) && !limitsOf(x).every((c) => tellsCase(s, c)))) line[line.indexOf(piece)] = { refused: 'regle' };
  }
  const shown = lines.map((l) => l.map((p) => p.text ?? '').join('')).join('\n');
  return { lines, files: files.filter((f, i) => files.findIndex((g) => g.n === f.n && g.page === f.page && g.rule === f.rule && g.unchecked === f.unchecked) === i), cited: [...cited], conditions: [...new Set(limited.flatMap(limitsOf))].filter((c) => !repeats(shown, c)) };
}

/**
 * One sentence, or a few, against the sources given, outside a conversation (src/document): null when it may be
 * shown, else why not. `known`: other texts whose figures may be used (site data, what the person typed).
 */
export function checkSentence(sentence: string, sources: ChatSource[], known: string[] = []): Refusal | null {
  return refusals(checkAnswer(sentence, { question: '', userText: [], toolText: known, extracts: sources.map((source) => ({ source, turn: true })), asWritten: true }, true))[0] ?? null;
}
/** What stays. Nothing marks the gaps: the model would copy the marks. */
export const plainText = (c: Checked): string => c.lines.map((l) => l.map((p) => p.text ?? '').join('')).filter((l, i) => l.trim() || !c.lines[i].length).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** Why sentences are missing, each reason once. */
export const refusals = (c: Checked): Refusal[] => [...new Set(c.lines.flat().flatMap((p) => p.refused ?? []))];
