/**
 * Some documents print their name, date and chapter inside the text flow, glued to the sentence beside it
 * ("… 06 février 2026Secteur UMa"). They hide sector titles and end up in quotes. Here they become spaces:
 * same length, same line breaks, so every position and every quote stays an exact piece of the document.
 */

import { isPlum } from './nantes';

// Nantes Métropole's PLUm. The page number runs into what follows: "RÈGLEMENT721. LES ZONES URBAINES" is page 72.
const PLUM: RegExp[] = [
  /approuvé par modification simplifiée n°\d+ \| \d{2} \S+ \d{4}/g,
  /PLAN LOCAL D’URBANISME MÉTROPOLITAIN • RÈGLEMENT[ \n]?\d{0,4}(?:E PARTIE RÉGLEMENT DE ZONES|RÉGLEMENT DE ZONES|\. LES ZONES [A-ZÀ-Ý ,]+(?=\n|$))?/g,
  /(?:1ER|2E) PARTIE (?:RÉGLEMENT DE ZONES|DISPOSITIONS GÉNÉRALES)/g,
  /(?<=^|\n|\f)\d\. LES ZONES (?:URBAINES|À URBANISER|AGRICOLE, NATURELLE OU FORESTIÈRE)(?=\n|\f|$)/g,
  // Thumb index of the zones on the page's edge.
  /(?<=^|\n|\f)(?:UM|UE|US|AU|A|N)+(?=\n|\f|$)/g,
];

export function withoutRunningLines(text: string): string {
  return isPlum(text) ? PLUM.reduce((t, re) => t.replace(re, (m) => m.replace(/[^\n\f]/g, ' ')), text) : text;
}
