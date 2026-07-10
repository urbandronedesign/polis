/**
 * Local Ollama client (single-user, on-device). Proxied through `/api/ollama`.
 * Default model: Gemma (configurable). JSON mode is used for structured extraction.
 */

import { getSettings } from '../config';

/** Kept for callers that reference it; the live default comes from settings. */
export const DEFAULT_MODEL = 'gemma3:4b';

export interface OllamaOptions {
  model?: string;
  temperature?: number;
  /** Context window (tokens). Bounded so each extraction window fits + stays fast. */
  num_ctx?: number;
  /**
   * JSON schema for structured output. Ollama constrains the model to emit
   * exactly this shape — far more reliable than "return JSON" for small models.
   */
  schema?: object;
  signal?: AbortSignal;
}

const model = (opts: OllamaOptions) => opts.model ?? getSettings().ollamaModel;
const base = () => getSettings().ollamaUrl;
const numCtx = (opts: OllamaOptions) => (opts.num_ctx ? { num_ctx: opts.num_ctx } : {});

interface GenerateResponse {
  response: string;
  done: boolean;
}

/** Raw completion. Grounded prompts + JSON parsing live in the callers. */
export async function ollamaGenerate(prompt: string, opts: OllamaOptions = {}): Promise<string> {
  const res = await fetch(`${base()}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: model(opts),
      prompt,
      stream: false,
      options: { temperature: opts.temperature ?? 0 },
    }),
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(`Ollama ${res.status} — is it running? (ollama serve)`);
  const json = (await res.json()) as GenerateResponse;
  return json.response;
}

/** Completion constrained to JSON, parsed. Throws on unparseable output. */
export async function ollamaGenerateJson<T>(prompt: string, opts: OllamaOptions = {}): Promise<T> {
  const res = await fetch(`${base()}/api/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: model(opts),
      prompt,
      stream: false,
      format: opts.schema ?? 'json',
      options: { temperature: opts.temperature ?? 0, ...numCtx(opts) },
    }),
    signal: opts.signal,
  });
  if (!res.ok) throw new Error(`Ollama ${res.status} — is it running? (ollama serve)`);
  const json = (await res.json()) as GenerateResponse;
  return JSON.parse(json.response) as T;
}

/** Is a local Ollama reachable? (used to gate the extraction UI). */
export async function ollamaAvailable(): Promise<boolean> {
  try {
    const res = await fetch(`${base()}/api/tags`);
    return res.ok;
  } catch {
    return false;
  }
}

/** Installed model tags (from `ollama list`), so the UI can offer a picker. */
export async function listModels(): Promise<string[]> {
  try {
    const res = await fetch(`${base()}/api/tags`);
    if (!res.ok) return [];
    const json = (await res.json()) as { models?: { name: string }[] };
    return (json.models ?? []).map((m) => m.name).sort();
  } catch {
    return [];
  }
}
