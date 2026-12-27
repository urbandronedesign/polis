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
import { splitArticles } from './articles';
import { validateRules, type Citation, type PluRule, type RuleKey } from './rules';
import { ollamaGenerateJson, type OllamaOptions } from '../llm/ollama';
import { getSettings } from '../config';

/**
 * Chars of règlement text a window may hold for a given context size. Reserves
 * ~1200 tokens for the prompt + output; ~3.5 chars/token (French). So a big
 * GPU context (32768) yields ~110k-char windows — a whole zone chapter at once —
 * while the CPU-safe 4096 stays modest.
 */
export function windowCharsForCtx(numCtx: number): number {
  return Math.max(3000, Math.round((numCtx - 1200) * 3.5));
}

/** One rule as the model returns it (key is raw text, normalised on ingest). */
export interface ExtractedRule {
  key: string;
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

/**
 * Where the model's quote stands in the règlement. What is shown and cited is the règlement's own
 * text and the article it is in, never the model's copy nor its article or page number.
 */
export function locateQuote(quote: string, source: string): { quote: string; article?: string; page?: number } | null {
  const q = normalize(quote);
  if (q.length < 8) return null;
  let flat = '';
  const at: number[] = []; // flat[i] comes from source[at[i]]
  for (let i = 0; i < source.length; i++) {
    const c = /\s/.test(source[i]) ? (flat.endsWith(' ') || !flat ? '' : ' ') : normalize(source[i]);
    for (const x of c) {
      flat += x;
      at.push(i);
    }
  }
  const i = flat.indexOf(q);
  if (i < 0) return null;
  const start = at[i];
  const article = splitArticles(source).filter((a) => a.start <= start && start < a.end).pop();
  return { quote: source.slice(start, at[i + q.length - 1] + 1), article: article?.ref };
}

// JSON schema that constrains the model to the exact rule shape (Ollama
// structured output). Small models don't reliably follow a described schema;
// this forces {key, value, quote, article} instead of ad-hoc fields.
const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    rules: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          key: { type: 'string' },
          value: { type: ['string', 'number'] },
          quote: { type: 'string' },
          article: { type: 'string' },
        },
        required: ['key', 'value', 'quote'],
      },
    },
  },
  required: ['rules'],
};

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
// Tolerate the key variants a small model emits for the same rule.
const KEY_ALIASES: Record<string, RuleKey> = {
  hauteur: 'hauteur_max_m',
  hauteur_max: 'hauteur_max_m',
  hauteur_maximale: 'hauteur_max_m',
  hauteur_m: 'hauteur_max_m',
  niveaux: 'niveaux_max',
  niveaux_maximum: 'niveaux_max',
  recul: 'recul_voie_m',
  retrait: 'retrait_limites_m',
  pleine_terre: 'pleine_terre_pct',
  espaces_verts: 'pleine_terre_pct',
  stationnement: 'stationnement_per_logement',
  destinations: 'destinations_autorisees',
};

function normalizeKey(raw: string, known: Set<RuleKey>): RuleKey | null {
  const k = String(raw).trim();
  if (known.has(k as RuleKey)) return k as RuleKey;
  const low = k.toLowerCase().replace(/[\s-]+/g, '_');
  if (known.has(low as RuleKey)) return low as RuleKey;
  return KEY_ALIASES[low] ?? null;
}

const NUMERIC_KEYS = new Set<RuleKey>([
  'ces', 'emprise_max_m2', 'hauteur_max_m', 'niveaux_max', 'recul_voie_m',
  'retrait_limites_m', 'sdp_max_m2', 'pleine_terre_pct',
  'stationnement_per_logement', 'stationnement_per_100m2_sdp',
]);

/**
 * Coerce a model value to a number — only when it is unambiguously ONE number.
 * "25 mètres" → 25, "60 %" → 0.6, "R+3" → 4 levels; but "H/2, minimum 3 m" or
 * "1 place pour 60 m²" is not a single value → null (stays not determined).
 */
export function coerceValue(key: RuleKey, value: string | number | string[] | null): string | number | string[] | null {
  if (!NUMERIC_KEYS.has(key) || value == null) return value;
  const ratio = key === 'pleine_terre_pct' || key === 'ces';
  if (typeof value === 'number') return ratio && value > 1 && value <= 100 ? value / 100 : value;
  const s = String(value).trim();
  const levels = /^R\s*\+\s*(\d+)$/i.exec(s);
  if (levels) return key === 'niveaux_max' ? Number(levels[1]) + 1 : null;
  const m = /^(\d+(?:[.,]\d+)?)\s*(%|m|m[èe]tres?|m²|m2|niveaux?|places?(?:\s*(?:\/|par)\s*logement)?)?$/i.exec(s);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return ratio && (m[2] === '%' || n > 1) ? n / 100 : n;
}

/** The stated number must be printed in the quote itself, not merely near it. */
export function valueInQuote(key: RuleKey, value: unknown, quote: string): boolean {
  if (typeof value !== 'number') return true;
  const nums = (quote.match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => parseFloat(x.replace(',', '.')));
  const near = (x: number) => nums.some((n) => Math.abs(n - x) < 1e-6);
  return near(value) || ((key === 'ces' || key === 'pleine_terre_pct') && near(value * 100)) ||
    (key === 'niveaux_max' && new RegExp(`R\\s*\\+\\s*${value - 1}\\b`, 'i').test(quote));
}

export function rulesFromExtraction(
  extracted: ExtractedRule[],
  reglementText: string,
  meta: ExtractionDocMeta = {},
): PluRule[] {
  const base = blankRuleSet();
  const byKey = new Map(base.map((r) => [r.key, r] as const));
  const known = new Set(base.map((r) => r.key));
  const determined = new Set<RuleKey>();

  for (const e of extracted) {
    const key = normalizeKey(e.key, known);
    if (!key) continue; // unknown key from the model — ignore
    if (determined.has(key)) continue; // first grounded value wins (across windows)
    const target = byKey.get(key)!;
    if (e.value === null || e.value === undefined) continue;
    if (!quoteIsGrounded(e.quote ?? '', reglementText)) continue; // ungrounded → skip
    const value = coerceValue(key, e.value);
    if (!valueInQuote(key, value, e.quote)) continue; // number not in its own quote
    if (value === null) continue; // placeholder / non-numeric for a numeric rule

    const found = locateQuote(e.quote, reglementText);
    if (!found) continue;
    // Text pasted without its title: the model's reference only counts if it is printed there.
    const named = e.article && normalize(reglementText).includes(normalize(e.article)) ? e.article : undefined;
    const citation: Citation = {
      quote: found.quote,
      article: found.article ?? named,
      documentTitle: meta.documentTitle,
      url: meta.url,
    };
    byKey.set(key, {
      ...target,
      value,
      provenance: 'confirmed', // validator re-checks below
      citation,
      confirmed: false, // user must still confirm each Tier-B rule
    });
    determined.add(key);
  }

  // The validator has the final say — unsourced/invalid → not determined.
  return validateRules(Array.from(byKey.values()));
}

// A window is worth extracting from only if it plausibly states a rule value.
const RULE_KEYWORDS =
  /hauteur|m[èe]tre|emprise|\bCES\b|coefficient|recul|retrait|prospect|stationnement|places?\b|pleine\s+terre|espaces?\s+verts|biotope|niveaux|[ée]tages?|\bR\s*\+/i;

/** Split text into overlapping windows small enough for a local model's context. */
export function extractionWindows(text: string, size = 5000, overlap = 400): string[] {
  if (text.length <= size) return [text];
  const step = size - overlap;
  const out: string[] = [];
  for (let i = 0; i < text.length; i += step) {
    out.push(text.slice(i, i + size));
    if (i + size >= text.length) break;
  }
  return out;
}

export interface ExtractOptions extends OllamaOptions {
  /** Progress callback: (windowIndex, windowCount). */
  onProgress?: (done: number, total: number) => void;
  /** Cap the number of windows (bounds time on CPU). Default 24. */
  maxWindows?: number;
}

/**
 * Full pipeline: window the text, prompt Gemma per window (bounded context),
 * merge + ground + validate. A whole zone chapter is far bigger than a 4B
 * model's context, so we extract window-by-window. Needs a running Ollama.
 */
export async function extractRules(
  reglementText: string,
  meta: ExtractionDocMeta = {},
  opts: ExtractOptions = {},
): Promise<PluRule[]> {
  const { onProgress, maxWindows = 16, ...ollama } = opts;
  // Window size scales with the context: small on CPU (4096), a whole chapter
  // on a GPU (32768). Reserve a little for output room in the model context.
  const numCtx = ollama.num_ctx ?? getSettings().ollamaNumCtx ?? 4096;
  const winChars = windowCharsForCtx(numCtx);
  const all = extractionWindows(reglementText, winChars, Math.min(500, Math.round(winChars * 0.08)));
  // Only extract from windows that actually carry a rule (a number + a rule
  // keyword) — skips prose that can't contain a value, cutting time sharply.
  const withRules = all.filter((w) => /\d/.test(w) && RULE_KEYWORDS.test(w));
  const windows = (withRules.length ? withRules : all).slice(0, maxWindows);
  const collected: ExtractedRule[] = [];

  for (let w = 0; w < windows.length; w++) {
    onProgress?.(w + 1, windows.length);
    try {
      const out = await ollamaGenerateJson<{ rules?: ExtractedRule[] }>(
        buildExtractionPrompt(windows[w]),
        { schema: EXTRACTION_SCHEMA, ...ollama, num_ctx: numCtx },
      );
      for (const r of out.rules ?? []) collected.push(r);
    } catch {
      /* skip a failed window and continue */
    }
  }
  // Ground every extracted quote against the FULL text (a quote from window w is
  // still present in the whole chapter), then validate.
  return rulesFromExtraction(collected, reglementText, meta);
}
