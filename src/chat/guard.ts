/**
 * PLU trust rule applied to the model's words. The model is never a source, so each
 * sentence is checked against what the tools returned, and withheld when it
 *  - states a règlement rule whose figures or article are not in an extract that was read;
 *  - gives a figure that no tool returned and the user did not type;
 *  - gives a capacity or a GO / NO-GO verdict, which Polis does not compute.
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

export type Refusal = 'regle' | 'chiffre' | 'capacite';
export type Piece = { text: string; refused?: undefined } | { refused: Refusal; text?: undefined };
export interface Checked {
  lines: Piece[][];
  /** Extracts that back the figures or articles of the answer. */
  cited: ChatSource[];
}

export const REFUSED: Record<Refusal, string> = {
  regle: 'une règle sans extrait qui la porte, donc non déterminée',
  chiffre: 'un chiffre qui ne vient d’aucune donnée de Polis',
  capacite: 'une capacité ou un verdict, que Polis ne calcule pas',
};

const TOPIC = /hauteur|emprise|\bCES\b|recul|retrait|alignement|limites?\s+s[ée]parative|pleine\s+terre|espaces?\s+(?:verts?|libres?)|v[ée]g[ée]talis|stationnement|parking|places?\s+de|destinations?|gabarit|fa[çc]ade|toitures?|cl[ôo]tures?|surface\s+de\s+plancher|densit[ée]|prospect|construct|b[âa]timents?|niveaux|[ée]tages?|logements?|commerces?|bureaux/i;
const NORM = /maxi|mini|\bmax\b|\bmin\b|limit|autoris|interdi|permi[st]|permet|admis|obligat|impos(?!sible)|exig|\bdoi(?:t|vent)\b|\bpeu(?:t|vent)\b|\bfaut\b|plafon|r[ée]glement|au\s+(?:moins|plus)|d[ée]pass|exc[ée]de|jusqu|\bpossible|applicable|s[’']appliqu|conforme|respect/i;
const LEGAL = /\bPLUi?\b|r[èe]glement|\barticle\b|\bart\.|\bzone\s+[0-9]?[AUN]/i;
const DISCLAIM = /non\s+(?:d[ée]termin|r[ée]cup[ée]r|disponible|confirm|retenu|lue?s?\b|affich)|\b(?:pas|aucune?|jamais|ni)\b[^.]*(?:d[ée]termin|r[ée]cup[ée]r|trouv|source|extrait|confirm|retenu|disponible|lue?s?\b|calcul|donn[ée]e|ouvert|avis)|\bne\s+(?:peux|sais|dispose|connais)|\bn[’']ai\s+pas|\bcalcule(?:nt)?\s+(?:pas|ni)|\bsi\s+vous\s+avez\s+(?:vu|lu)|\bd[ée]pend/i;
/** "Interdit, mais non confirmé" is still a claim. */
const CLAIM = /interdi|autoris|permis|obligat|impos(?!sible)|exig/i;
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
const withoutRefs = (s: string) => s
  .replace(REF, ' ')
  .replace(/\b(?:p\.|pages?)\s*\d+(?:\s*(?:[-–à]|et)\s*\d+)*/gi, ' ')
  .replace(/\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b\d{1,2}(?:er)?\s+(?:janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[ûu]t|septembre|octobre|novembre|d[ée]cembre)(?:\s+\d{4})?/gi, ' ')
  .replace(/^\s*\d+[.)]\s/, ' ')
  .replace(/\b\d[°º]\s/g, ' ');

const refs = (s: string) => [...s.matchAll(REF)].map((m) => tight(m[1] ?? m[2]));
const tight = (s: string) => s.replace(/[\s.-]/g, '').toLowerCase();

const sameFigure = (a: Figure, b: Figure) => a.value === b.value && (!a.unit || a.unit === b.unit);
const sourceText = (s: ChatSource) => withoutRefs(`${s.quote ?? ''} ${s.value ?? ''}`);

// --- sentences ---------------------------------------------------------------

/** Cuts after . ! ? followed by a capital, but not after "art." or "max.". */
export function sentences(line: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of line.matchAll(/[.!?…]+[*»")]*\s+(?=\S)/g)) {
    const before = line.slice(from, m.index);
    if (/(?:^|[\s(])(?:art|p|cf|ex|env|max|min|n°|\d{1,2})$/i.test(before) || /^[a-zà-ÿ\d]/.test(line.slice(m.index + m[0].length))) continue;
    out.push(line.slice(from, m.index + m[0].length));
    from = m.index + m[0].length;
  }
  if (from < line.length) out.push(line.slice(from));
  return out;
}

/** Not rules: overlap with the cadastral outline, the user's own click, what to do in the app. */
const OVERLAP = /d[ée]pass\w*\s+(?:de\s+)?(?:la\s+)?parcelle|\b(?:votre|avec|sans)\s+autorisation|vous\s+avez\s+autoris[ée]\w*|v[ée]rifi[ée]\w*\s+au\s+PLU|il\s+faut\s+(?:d[’']abord\s+)?(?:cliquer|afficher|ouvrir|consulter|regarder|v[ée]rifier|relire)/gi;
/** A bare answer to a question about a rule: "Oui.", "C’est exact." */
const BARE = /^\W*(?:oui|non|si|effectivement|exact\w*|absolument|tout\s+[àa]\s+fait|c[’']est\s+(?:exact|vrai|bien|le\s+cas|possible))(?![\wà-ÿ])/i;
export function isRule(sentence: string): boolean {
  const s = sentence.replace(OVERLAP, ' ');
  if (DRAWING.test(s) && !NORM.test(s)) return false;
  return (CLAIM.test(s) && WORKS.test(s)) || (NORM.test(s) && (TOPIC.test(s) || LEGAL.test(s)))
    || (LEGAL.test(s) && (TOPIC.test(s) || figures(withoutRefs(s)).some((f) => f.unit)));
}

function check(sentence: string, strict: boolean, ev: Evidence, cited: Set<ChatSource>): Refusal | null {
  const found = figures(withoutRefs(sentence));
  const measured = found.filter((f) => f.unit);
  if (CAPACITY.test(sentence) && !(DISCLAIM.test(sentence) && !measured.length)) return 'capacite';
  if (!measured.length && ((DISCLAIM.test(sentence) && !CLAIM.test(sentence)) || /\?\s*$/.test(sentence))) return null;

  if (strict) {
    // Words alone need règlement text: knowing the zone or a plan height does not back "interdit".
    const inTurn = ev.extracts.filter((x) => x.turn && x.source.kind === 'extrait');
    // The names of the GPU's prescriptions are data, as long as nothing is claimed about their content.
    const listed = /prescription|servitude/i.test(sentence) && !CLAIM.test(sentence) && ev.extracts.some((x) => x.turn && x.source.kind === 'zonage');
    if (listed && !measured.length) return null;
    const named = refs(sentence);
    const byRef = ev.extracts.filter((x) => x.source.article && named.some((r) => tight(x.source.article!).endsWith(r) || r.startsWith(tight(x.source.article!))));
    if (named.length && !byRef.length) return 'regle';
    const backing = new Set<ChatSource>();
    // "Je ne peux pas confirmer 15 m": the user's own figure, declined.
    const declined = DISCLAIM.test(sentence) && !CLAIM.test(sentence) ? figures(ev.question) : [];
    for (const f of found) {
      if (declined.some((g) => sameFigure(f, g))) continue;
      const hits = (byRef.length ? ev.extracts.filter((x) => byRef.includes(x) || x.source.kind === 'plan') : ev.extracts).filter((x) => figures(sourceText(x.source)).some((g) => sameFigure(f, g)));
      if (!hits.length) return 'regle';
      // Several extracts can hold the same figure: show those read for this question first.
      const now = hits.filter((x) => x.turn);
      for (const x of now.length ? now : hits) backing.add(x.source);
    }
    if (!found.length && !byRef.length && !inTurn.length) return 'regle';
    if (!found.length) for (const x of byRef) backing.add(x.source);
    for (const s of backing) cited.add(s);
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
  const lines = rows.map((row, i) => {
    const item = /^\s*(?:[-–—*•|]|\d+[.)])\s/.test(row);
    if (!item && row.trim()) heading = '';
    const parts = sentences(row);
    if (!final && i === rows.length - 1) parts.pop();
    const pieces: Piece[] = [];
    let previous = '';
    for (const s of parts) {
      const context = `${item ? heading : ''} ${s.trim().split(/\s+/).length < 5 ? previous : ''} ${s}`;
      const refused = s.trim() ? check(s, isRule(context) || (asked && !DRAWING.test(s) && (BARE.test(s) || figures(withoutRefs(s)).some((f) => f.unit))), ev, cited) : null;
      if (!refused) pieces.push({ text: s });
      else if (pieces.at(-1)?.refused !== refused) pieces.push({ refused });
      previous = s;
    }
    if (!item && /:\s*\**\s*$|^\s*#|^\s*\*\*[^*]+\*\*\s*$/.test(row)) heading = row;
    return pieces;
  });
  return { lines, cited: [...cited] };
}

/** What stays. Nothing marks the gaps: the model would copy the marks. */
export const plainText = (c: Checked): string => c.lines.map((l) => l.map((p) => p.text ?? '').join('')).filter((l, i) => l.trim() || !c.lines[i].length).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** Why sentences are missing, each reason once. */
export const refusals = (c: Checked): Refusal[] => [...new Set(c.lines.flat().flatMap((p) => p.refused ?? []))];
