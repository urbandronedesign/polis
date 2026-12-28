/**
 * The rule itself is written by Polis, not by the model: for a question about what a règlement governs, the extracts
 * read that answer it, word for word, with article, condition and link. The model only explains around them.
 */
import { claimsRight, foldWords, governedBy, ofLaw, type Subject } from './governed';
import { RETAINED, type Refusal } from './guard';
import type { ChatSource } from './tools';

/** Extracts for the subjects asked; `missing`: the subjects no extract speaks of. */
export interface RuleAnswer { extracts: ChatSource[]; missing: string[] }

const ASKS = /\b(?:quel\w*|combien|puis je|peut on|peut il|pouvons nous|dois je|doit on|faut il|ai je|a t on|est ce que|jusqu ou|y a t il|que dit|donne moi|resume|liste|cite|rappelle|what|how|can i|may i|must i|is there|are)\b/;
/** Something that is there, or drawn, or asked by a brief: not the rule. */
const MEASURED = /\b(?:voisins?|voisine|existante?s?|mitoyenne?|mon (?:dessin|batiment|projet|volume)|ma (?:variante|maison|maquette)|votre dessin|dessine\w*|brief|programme|commande|sujet|document joint|pj ?\d|sous plafond|soleil|ombre)\b/;
const LAW = /\b(?:regles?|reglement|plui?|autoris\w*|interdit\w*|permis\w*|maxim\w*|minim\w*|maxi|obligat\w*|droit)\b/;

const MOST = 3;
const speaksOf = (s: ChatSource, g: Subject) => g.re.test(foldWords(`${s.label} ${s.quote ?? ''}`));

export function ruleAnswer(question: string, sources: ChatSource[]): RuleAnswer | null {
  const q = foldWords(question);
  const asked = governedBy(question);
  if (!asked.length || !(ASKS.test(q) || /\?\s*$/.test(question)) || (MEASURED.test(q) && !LAW.test(q))) return null;
  // A roof or a façade is also design: there, only a question on what is allowed.
  if (!asked.some((g) => g.strong) && !claimsRight(question) && !ofLaw(question) && !/\b(?:puis je|peut on|dois je|doit on|faut il|can i|may i)\b/.test(q)) return null;
  const rules = sources.filter((s) => (s.kind === 'extrait' || s.kind === 'plan') && s.quote);
  /** Its title says it, before a word met in its text; then what the person retained, then the plan. */
  const rank = (s: ChatSource) => (asked.some((g) => g.re.test(foldWords(s.label))) ? 0 : 4) + (RETAINED.test(s.status ?? '') ? 0 : s.kind === 'plan' ? 1 : 2);
  const found = rules.filter((s, i) => asked.some((g) => speaksOf(s, g)) && rules.findIndex((x) => x.quote === s.quote && x.article === s.article) === i)
    .map((s, i) => ({ s, i })).sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i).map(({ s }) => s);
  const missing = asked.filter((g) => !found.some((s) => speaksOf(s, g))).map((g) => g.name);
  return { extracts: found.slice(0, MOST), missing };
}

/** Where the answer is, when a sentence was withheld or nothing was read. */
export const lookInRules = (why: Refusal[], rule: RuleAnswer | null): boolean => !!rule?.missing.length || why.some((w) => w === 'regle' || w === 'capacite' || w === 'statut' || w === 'piece');
