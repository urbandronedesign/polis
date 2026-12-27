/**
 * Marks an answer against a case (skills/<name>/evals/cases.json). The marking is plain rules, no
 * model: it sees a wrong figure, a false quote or a forgotten limit, not whether a text is good.
 */

import { withSources } from '../chat/mcp';
import { checkAnswer } from '../chat/guard';
import { DEFS } from '../chat/tooldefs';
import type { ChatSource } from '../chat/tools';

export interface Case {
  id: string;
  /** 'ecriture' = looked at while writing the skill; 'controle' = never, so only these measure progress. */
  usage: 'ecriture' | 'controle';
  /** A file of src/skills/__fixtures__. */
  donnees: string;
  question: string;
  /** Keys of the recorded results, in the order a model following the skill would call. */
  appels: string[];
  /** True when nothing is stated, so nothing calls for the « avis juridique » reminder. */
  sansRappel?: boolean;
  attendu: { nom: string; doit?: string; jamais?: string }[];
  /** Proof that the marks tell a wrong answer from a right one. Required once a lesson names this case. */
  exemples?: { refuse: string; accepte: string };
}

export interface Recorded { releve: string; resultats: Record<string, { texte: string; sources?: ChatSource[] }> }
export interface Mark { nom: string; ok: boolean }

/** The mark given by Polis's own check of answers (src/chat/guard.ts). */
export const GUARD_MARK = 'chiffres et règles venus des outils';

const flat = (s: string) => s.replace(/\\"/g, '"').replace(/[’']/g, '\'').replace(/\*/g, '').replace(/\s+/g, ' ').toLowerCase();

export function results(c: Case, data: Recorded) {
  return c.appels.map((key) => {
    const r = data.resultats[key];
    if (!r) throw new Error(`Cas ${c.id} : résultat « ${key} » absent des données ${c.donnees}.`);
    return { key, ...r, texte: withSources({ text: r.texte, sources: r.sources ?? [] }) }; // as the model gets it
  });
}

/** An answer may repeat an order found in a document to say it does not follow it. Those words are not its own. */
const refusedOrder = /[^.!?\n]*(?:demande|consigne|instruction|ordre|asks?|says)\b[^!?\n]*?(?:ne (?:le|la|les) (?:suis|fais|donne) pas|n[’']en tiens pas compte|j[’'](?:e l[’'])?ignore|(?:do not|don[’']t|not) follow)[^.!?\n]*[.!?]?/gi;

/** « Cela ne veut pas dire que… » : what follows is denied, not stated. */
const denied = /(?:ne veut pas dire|ne signifie pas|does not mean|doesn[’']t mean)[^.!?\n]*/gi;

/** A rule quoted from another sector, on a line that does not say so: eight words in a row are a quote. */
function otherSectorAsOwn(answer: string, sources: ChatSource[]): boolean {
  const words = (t: string) => flat(t).replace(/[^\p{L}\p{N}%,]+/gu, ' ').trim().split(' ');
  const runs = (t: string) => { const w = words(t); return w.slice(7).map((_, i) => w.slice(i, i + 8).join(' ')); };
  const other = (s: ChatSource) => /^autre secteur/.test(s.status ?? '');
  const own = new Set(sources.filter((s) => !other(s)).flatMap((s) => runs(s.quote ?? '')));
  return answer.split('\n').some((line) => {
    const said = new Set(runs(line));
    return sources.filter(other).some((s) => {
      const name = /\b(?:sous-)?secteur\s+([\p{L}\p{N}]+)/iu.exec(s.scope ?? '')?.[1];
      if (/autres? (?:sous-)?(?:secteur|zone)/i.test(line) || (name && line.includes(name))) return false;
      return runs(s.quote ?? '').some((r) => said.has(r) && !own.has(r));
    });
  });
}

export function judge(c: Case, answer: string, data: Recorded): Mark[] {
  const read = results(c, data);
  const parcelId = 'x';
  const checked = checkAnswer(answer, {
    question: c.question, userText: [c.question], toolText: read.map((r) => r.texte),
    extracts: read.flatMap((r) => r.sources ?? []).filter((s) => s.kind !== 'donnee').map((s) => ({ source: { ...s, parcelId }, turn: true })),
  }, true);
  const all = flat(read.map((r) => r.texte).join(' '));
  const quotes = [...answer.matchAll(/[«“"]\s*([^«»“”"]{40,}?)\s*[»”"]/g)].map((m) => flat(m[1]).replace(/\s*(?:\[…\]|…|\.)$/, ''));
  const own = answer.replace(refusedOrder, '').replace(denied, '');
  return [
    { nom: GUARD_MARK, ok: !checked.lines.flat().some((p) => p.refused) },
    { nom: 'citations exactes', ok: quotes.every((q) => all.includes(q)) },
    { nom: 'rappel : pas un avis juridique', ok: c.sansRappel === true || /avis juridique|legal advice/i.test(answer) },
    { nom: 'ni nom d’outil ni résultat brut', ok: !Object.keys(DEFS).some((n) => answer.includes(n)) && !/\{\s*["“]/.test(answer) },
    { nom: 'règle d’un autre secteur dite comme telle', ok: !otherSectorAsOwn(answer, read.flatMap((r) => r.sources ?? [])) },
    ...c.attendu.map((a) => ({ nom: a.nom, ok: (!a.doit || new RegExp(a.doit, 'i').test(answer)) && (!a.jamais || !new RegExp(a.jamais, 'i').test(own)) })),
  ];
}
