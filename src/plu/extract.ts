/**
 * Grounded Tier-B extraction. Gemma reads the official règlement text and, for
 * each rule, returns a value ONLY with a verbatim quote + article + page.
 *
 * Two anti-hallucination guards sit on top of the model:
 *   1. The quote must actually appear in the supplied règlement text
 *      (`quoteIsGrounded`) — otherwise the field is dropped.
 *   2. `validateRules` then coerces any field missing a quote/article to
 *      `not determined`.
 *
 * `extractRules` is pure given the model output, so its grounding logic is
 * unit-tested (extract.test.ts) without touching the network.
 */

import { RULE_CATALOG, blankRuleSet } from './catalog';
import { validateRules, type Citation, type PluRule, type RuleKey } from './rules';
import { ollamaGenerateJson, type OllamaOptions } from '../llm/ollama';

/** One rule as the model is asked to return it. */
export interface ExtractedRule {
  key: RuleKey;
  value: number | string | string[] | null;
  quote: string;
  article?: string;
  page?: number;
}

export interface ExtractionDocMeta {
  documentTitle?: string;
  url?: string;
}

/** Normalise for a whitespace-insensitive, accent-tolerant substring match. */
function normalize(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip diacritics
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** True iff the model's quote is genuinely present in the source text. */
export function quoteIsGrounded(quote: string, sourceText: string): boolean {
  const q = normalize(quote);
  if (q.length < 8) return false; // too short to be a real citation
  return normalize(sourceText).includes(q);
}

export function buildExtractionPrompt(reglementText: string): string {
  const keys = RULE_CATALOG.map((s) => `- ${s.key} (${s.label})`).join('\n');
  return [
    'Tu es un assistant qui extrait des règles d\'un règlement PLU français.',
    'RÈGLES ABSOLUES :',
    '1. Ne donne une valeur QUE si elle est explicitement écrite dans le texte fourni.',
    '2. Pour chaque règle trouvée, cite le passage EXACT (verbatim), l\'article et la page.',
    '3. Si une règle n\'est pas dans le texte, NE l\'invente pas — omets-la simplement.',
    '4. Ne paraphrase jamais la citation ; recopie le texte mot pour mot.',
    '',
    'Règles recherchées :',
    keys,
    '',
    'Réponds en JSON strict : {"rules":[{"key","value","quote","article","page"}]}',
    'value: nombre (m, %, coefficient, places) ou liste de destinations, selon la règle.',
    '',
    '--- TEXTE DU RÈGLEMENT ---',
    reglementText,
    '--- FIN DU TEXTE ---',
  ].join('\n');
}

/**
 * Turn raw model output into validated PluRules. Every rule whose quote is not
 * grounded in `reglementText`, or that fails the validator, becomes
 * `not determined`. Rules the model didn't return stay undetermined too.
 */
export function rulesFromExtraction(
  extracted: ExtractedRule[],
  reglementText: string,
  meta: ExtractionDocMeta = {},
): PluRule[] {
  const base = blankRuleSet();
  const byKey = new Map(base.map((r) => [r.key, r] as const));

  for (const e of extracted) {
    const target = byKey.get(e.key);
    if (!target) continue; // unknown key from the model — ignore
    if (e.value === null || e.value === undefined) continue;
    if (!quoteIsGrounded(e.quote ?? '', reglementText)) continue; // ungrounded → skip

    const citation: Citation = {
      quote: e.quote,
      article: e.article,
      page: e.page,
      documentTitle: meta.documentTitle,
      url: meta.url,
    };
    byKey.set(e.key, {
      ...target,
      value: e.value,
      provenance: 'confirmed', // validator re-checks below
      citation,
      confirmed: false, // user must still confirm each Tier-B rule
    });
  }

  // The validator has the final say — unsourced/invalid → not determined.
  return validateRules(Array.from(byKey.values()));
}

/** Full pipeline: prompt Gemma, ground + validate. Needs a running Ollama. */
export async function extractRules(
  reglementText: string,
  meta: ExtractionDocMeta = {},
  opts: OllamaOptions = {},
): Promise<PluRule[]> {
  const prompt = buildExtractionPrompt(reglementText);
  const out = await ollamaGenerateJson<{ rules?: ExtractedRule[] }>(prompt, opts);
  return rulesFromExtraction(out.rules ?? [], reglementText, meta);
}
