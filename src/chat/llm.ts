/**
 * Client for an OpenAI-compatible server (`/v1/chat/completions`, streaming, tools):
 * vLLM, SGLang, llama.cpp, LM Studio, Ollama… The page calls the configured address
 * directly, so the server must allow web pages (CORS); see design/mcp-chat.md.
 */

import { getChatKey, getSettings } from '../config';

export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type Message =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };
export interface LlmTool { type: 'function'; function: { name: string; description: string; parameters: unknown } }

export type LlmErrorKind = 'config' | 'unreachable' | 'auth' | 'model' | 'no-tools' | 'context' | 'server' | 'stream';
export class LlmError extends Error {
  constructor(readonly kind: LlmErrorKind, message: string) { super(message); }
}

export interface Answer { content: string; toolCalls: ToolCall[]; finish: string | null }
export interface Progress { content: string; thinking: boolean }

/** "http://pc:8000", ".../v1" or ".../v1/chat/completions" → the base ending in the version. Null when unusable. */
export function baseUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const text = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  if (!URL.canParse(text)) return null;
  const u = new URL(text);
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password || u.search || u.hash) return null;
  const path = u.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|models)$/, '');
  return u.origin + (/\/v\d+$/.test(path) ? path : `${path}/v1`);
}

/** This PC or a private network. Anything else receives the parcel and the questions over the internet. */
export function isPrivateAddress(base: string): boolean {
  const h = new URL(base).hostname;
  return /^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[(?:::1|f[cd]|fe80))/i.test(h) || /\.(?:local|lan|home|internal)$/i.test(h) || !/[.:]/.test(h);
}

// --- reading the stream ------------------------------------------------------

/** Server-sent events: feed it raw text in any slices, it returns the complete `data:` payloads. */
export function sseReader(): (chunk: string) => string[] {
  let rest = '';
  let data: string[] = [];
  return (chunk) => {
    const out: string[] = [];
    rest += chunk;
    // A final "\r" may be half of a "\r\n": wait for the next chunk.
    const lines = rest.split(/\r\n|\n|\r(?!$)/);
    rest = lines.pop()!;
    for (const line of lines) {
      if (line === '') {
        if (data.length) out.push(data.join('\n'));
        data = [];
      } else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    return out;
  };
}

/**
 * Qwen-style thinking left inside the content. Handles `<think>…</think>`, a lone `</think>`
 * (the opening tag sits in the prompt template) and a tag cut in two by the stream.
 */
export function splitThinking(content: string): { answer: string; thinking: boolean } {
  let s = content.replace(/<think>[\s\S]*?<\/think>/g, '');
  const close = s.lastIndexOf('</think>');
  if (close >= 0) s = s.slice(close + 8);
  const open = s.indexOf('<think>');
  if (open >= 0) return { answer: s.slice(0, open).trimEnd(), thinking: true };
  const partial = /<\/?(?:t(?:h(?:i(?:n(?:k)?)?)?)?)?$/.exec(s);
  return { answer: (partial ? s.slice(0, partial.index) : s).trimStart(), thinking: false };
}

interface Delta {
  content?: string | null;
  reasoning_content?: string | null;
  reasoning?: string | null;
  tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: unknown } }[];
}
interface Chunk {
  choices?: { delta?: Delta; message?: Delta; finish_reason?: string | null }[];
  error?: { message?: string } | string;
}

/** Assembles the pieces of one answer. */
export function collector() {
  let content = '';
  let reasoning = false;
  let finish: string | null = null;
  const calls: { key: number | string; id: string; name: string; args: string }[] = [];
  return {
    add(chunk: Chunk): void {
      if (chunk.error) throw httpError(200, typeof chunk.error === 'string' ? chunk.error : chunk.error.message ?? 'erreur du serveur');
      const choice = chunk.choices?.[0];
      if (!choice) return; // e.g. the usage report
      const d = choice.delta ?? choice.message ?? {};
      if (d.content) content += d.content;
      reasoning = !d.content && !!(d.reasoning_content || d.reasoning);
      for (const t of d.tool_calls ?? []) {
        // Some servers omit `index`: a new id or a name then starts a new call.
        const key = t.index ?? t.id ?? (t.function?.name ? `n${calls.length}` : calls.at(-1)?.key ?? 0);
        let c = calls.find((x) => x.key === key);
        if (!c) calls.push(c = { key, id: '', name: '', args: '' });
        if (t.id) c.id = t.id;
        if (t.function?.name) c.name = t.function.name;
        const a = t.function?.arguments;
        if (a) c.args += typeof a === 'string' ? a : JSON.stringify(a);
      }
      finish = choice.finish_reason ?? finish;
    },
    progress(): Progress {
      const { answer, thinking } = splitThinking(content);
      return { content: answer, thinking: thinking || reasoning };
    },
    done(): Answer {
      return {
        content: splitThinking(content).answer,
        toolCalls: calls.filter((c) => c.name).map((c, i) => ({
          id: c.id || `appel_${Date.now()}_${i}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' },
        })),
        finish,
      };
    },
  };
}

// --- requests ----------------------------------------------------------------

/** What went wrong, from the status and the server's own words. */
export function httpError(status: number, detail: string): LlmError {
  const said = detail.replace(/\s+/g, ' ').slice(0, 300);
  if (status === 401 || status === 403) return new LlmError('auth', 'Le serveur refuse l’accès : clé API absente ou incorrecte.');
  if (/\btools?\b|tool[-_ ]c(?:hoice|all)|--jinja/i.test(said) && /support|require|enable|parser|jinja|not allowed|unknown|extra/i.test(said)) {
    return new LlmError('no-tools', `Ce modèle, ou ce serveur, n’accepte pas les outils. Réponse du serveur : « ${said} »`);
  }
  if (/context (?:length|size|window)|maximum context|too many tokens|exceeds? .*(?:context|tokens)/i.test(said)) {
    return new LlmError('context', 'La conversation dépasse la mémoire du modèle. Commencez une nouvelle conversation, ou augmentez le contexte du serveur.');
  }
  if (status === 404 || /model .*(?:not found|does not exist)/i.test(said)) {
    return new LlmError('model', `Modèle ou adresse introuvable sur ce serveur. Réponse : « ${said || status} »`);
  }
  return new LlmError('server', `Le serveur a répondu par une erreur${status >= 400 ? ` (${status})` : ""} : « ${said || 'sans détail'} »`);
}

async function call(path: string, init: RequestInit, conf: { url: string; key: string }): Promise<Response> {
  const base = baseUrl(conf.url);
  if (!base) throw new LlmError('config', conf.url.trim() ? 'L’adresse du serveur n’est pas valide.' : 'Aucun serveur n’est réglé.');
  let res: Response;
  try {
    res = await fetch(base + path, {
      ...init,
      // Nothing about this page goes to another server (a shared Polis needs its own cookie), and a redirect cannot carry the key elsewhere.
      credentials: 'same-origin', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store',
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(conf.key ? { Authorization: `Bearer ${conf.key}` } : {}) },
    });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    // The browser does not say which of the two it is.
    throw new LlmError('unreachable', `Serveur injoignable à l’adresse ${base}. Soit il est arrêté ou hors du réseau, soit il refuse les pages web : l’option CORS doit alors être activée sur le serveur.`);
  }
  if (res.ok) return res;
  const text = await res.text();
  let detail = text;
  try {
    const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string; detail?: unknown };
    detail = typeof j.error === 'string' ? j.error : j.error?.message ?? j.message ?? (j.detail ? JSON.stringify(j.detail) : text);
  } catch { /* plain text */ }
  throw httpError(res.status, detail);
}

const saved = () => ({ url: getSettings().chatUrl, key: getChatKey() });

export interface Model { id: string; name: string }

export async function listModels(conf = saved(), signal?: AbortSignal): Promise<Model[]> {
  const res = await call('/models', { signal }, conf);
  const json = (await res.json().catch(() => null)) as { data?: { id?: string; name?: unknown }[] } | null;
  if (!Array.isArray(json?.data)) throw new LlmError('server', 'Ce serveur répond, mais ne donne pas la liste de ses modèles. Saisissez le nom du modèle.');
  return json.data.flatMap((m) => (m.id ? [{ id: m.id, name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : m.id }] : []));
}

export type StreamChat = (messages: Message[], tools: LlmTool[], signal: AbortSignal, onProgress: (p: Progress) => void) => Promise<Answer>;

export const streamChat: StreamChat = async (messages, tools, signal, onProgress) => {
  const model = getSettings().chatModel.trim();
  if (!model) throw new LlmError('config', 'Aucun modèle n’est choisi.');
  const res = await call('/chat/completions', { method: 'POST', signal, body: JSON.stringify({ model, messages, ...(tools.length ? { tools } : {}), stream: true }) }, saved());
  const all = collector();
  if ((res.headers.get('Content-Type') ?? '').includes('application/json')) {
    all.add((await res.json()) as Chunk); // a server that ignores `stream`
    onProgress(all.progress());
    return all.done();
  }
  const read = sseReader();
  const body = res.body!.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let ended = false;
  try {
    for (;;) {
      const { value, done } = await body.read();
      // A blank line closes the last event when the server did not.
      for (const data of read(done ? '\n\n' : value)) {
        if (data === '[DONE]') ended = true;
        else all.add(parse(data));
      }
      onProgress(all.progress());
      if (done) break;
    }
  } catch (e) {
    if (e instanceof LlmError || signal.aborted) throw e;
    throw new LlmError('stream', 'La réponse a été coupée : connexion au serveur perdue.');
  }
  const answer = all.done();
  if (!ended && !answer.finish) throw new LlmError('stream', 'La réponse a été coupée avant la fin.');
  return answer;
};

function parse(data: string): Chunk {
  try {
    return JSON.parse(data) as Chunk;
  } catch {
    throw new LlmError('stream', 'Réponse illisible : ce serveur ne suit pas le format OpenAI.');
  }
}
