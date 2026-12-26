/**
 * Verbatim definitions from a règlement's general provisions. Recognises the
 * Paris layout: "Term (UG.3.1.2, UG.3.2…)" on its own line, then the text.
 */

import { PAGE_BREAK } from './pdfText';

export interface Definition {
  term: string;
  text: string;
  page: number;
}

const HEAD = /^([A-ZÉÈÀÎ][^\n(]{2,90}?) \((?:UG|UGSU|UV|N)\.\d[^)]*\)[ \t]*$/gm;
/** Page header lines the PDF repeats inside a definition. */
const RUNNING = /^(?:RÈGLEMENT TOME.*|PLU DE PARIS \d+ \/ \d+.*)\n?/gm;
/** Entries without article references: a short title line, then a line starting a sentence. */
const PLAIN_HEAD = /[.)]\n([A-ZÉÈÀ][^\n.:;]{2,48})\n(?=(?:Voir «|[A-ZÉ]))/;

export function readDefinitions(text: string): Definition[] {
  const breaks: number[] = [];
  for (let i = text.indexOf(PAGE_BREAK); i >= 0; i = text.indexOf(PAGE_BREAK, i + 1)) breaks.push(i);
  const heads = [...text.matchAll(HEAD)];
  return heads.map((m, i) => {
    const start = m.index! + m[0].length;
    const raw = text.slice(start, Math.min(heads[i + 1]?.index ?? text.length, start + 6000));
    let body = raw.split(PAGE_BREAK).join('\n').replace(RUNNING, '').replace(/\n{2,}/g, '\n').trim();
    const next = PLAIN_HEAD.exec(body);
    if (next) body = body.slice(0, next.index + 1);
    return { term: m[1].trim(), text: body, page: breaks.filter((b) => b < m.index!).length + 1 };
  }).filter((d) => d.text.length > 20);
}

/** The definitions that change how height, setback and footprint rules are measured. */
const KEY_TERMS = /^(Prospect|Nivellement|Bande de constructibilité|Emprise géométrique|Emprise au sol|Espaces libres|Façade|Limite séparative|Gabarit)/;
export const keyDefinitions = (text: string) => readDefinitions(text).filter((d) => KEY_TERMS.test(d.term));
