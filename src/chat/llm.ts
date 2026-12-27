/**
 * What every model server has in common for the chat, and the client for the OpenAI-compatible
 * ones (`/v1/chat/completions`, streaming, tools): vLLM, SGLang, llama.cpp, LM Studio, LiteLLM…
 * Claude is in anthropic.ts, Ollama in ollamaChat.ts, the choice between them in providers.ts.
 */

export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export type Message =
  | { role: 'system' | 'user'; content: string }
  /** `raw`: the answer as its server gave it, when it must get it back unchanged (Claude, within one question). */
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[]; raw?: unknown }
  | { role: 'tool'; tool_call_id: string; content: string; failed?: boolean };
export interface LlmTool { type: 'function'; function: { name: string; description: string; parameters: unknown } }

export type LlmErrorKind = 'config' | 'unreachable' | 'auth' | 'model' | 'no-tools' | 'context' | 'busy' | 'credit' | 'refused' | 'server' | 'stream';
export class LlmError extends Error {
  constructor(readonly kind: LlmErrorKind, message: string) { super(message); }
}

/** Tokens: everything read, repeats included, and everything written. */
export interface Usage { input: number; output: number }
export interface Answer { content: string; toolCalls: ToolCall[]; finish: string | null; usage?: Usage; raw?: unknown }
export interface Progress { content: string; thinking: boolean }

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
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { message?: string } | string;
}

/** Assembles the pieces of one answer. */
export function collector() {
  let content = '';
  let reasoning = false;
  let finish: string | null = null;
  let usage: Usage | undefined;
  const calls: { key: number | string; id: string; name: string; args: string }[] = [];
  return {
    add(chunk: Chunk): void {
      if (chunk.error) throw httpError(200, typeof chunk.error === 'string' ? chunk.error : chunk.error.message ?? 'erreur du serveur');
      if (chunk.usage) usage = { input: chunk.usage.prompt_tokens ?? 0, output: chunk.usage.completion_tokens ?? 0 };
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
        usage,
      };
    },
  };
}

// --- requests ----------------------------------------------------------------

/** What went wrong, from the status and the server's own words. */
export function httpError(status: number, detail: string): LlmError {
  const said = detail.replace(/\s+/g, ' ').slice(0, 300);
  if (status === 401 || status === 403) return new LlmError('auth', 'Le serveur refuse l’accès : clé absente, incorrecte ou sans droit. À corriger dans les Réglages.');
  if (status === 402 || /credit balance|insufficient_quota|billing/i.test(said)) return new LlmError('credit', 'Ce compte n’a plus de crédit chez le fournisseur. Rechargez-le sur son site, ou choisissez un autre modèle.');
  if (status === 429 || status === 529 || /overloaded/i.test(said)) return new LlmError('busy', 'Le fournisseur est surchargé, ou votre limite de débit est atteinte. Attendez un peu, puis réessayez.');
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

/** Every model server is reached through Polis's own local server, which adds the key: the page never holds one. */
export async function request(url: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, credentials: 'same-origin', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', headers: init.body ? { 'Content-Type': 'application/json' } : {} });
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new LlmError('unreachable', 'Le serveur local de Polis ne répond pas. Rechargez la page, ou redémarrez Polis.');
  }
  if (res.ok) return res;
  const text = await res.text();
  let detail = text;
  try {
    const j = JSON.parse(text) as { error?: { message?: string } | string; message?: string; detail?: unknown };
    detail = typeof j.error === 'string' ? j.error : j.error?.message ?? j.message ?? (j.detail ? JSON.stringify(j.detail) : text);
  } catch { /* plain text */ }
  // Said by Polis's relay (server/assistant.ts), not by the model server.
  const relay = res.headers.get('X-Polis-Relay');
  if (relay) throw new LlmError(relay === 'config' ? 'config' : 'unreachable', detail);
  throw httpError(res.status, detail);
}

export interface Model {
  id: string;
  name: string;
  /** Whether it can call tools, when the server says so. */
  tools?: boolean;
  /** Listed by a program of this computer, but run on the internet (Ollama's cloud models). Undefined when it does not say. */
  remote?: boolean;
}

/** `tools` is empty when no tool may be called any more; `all` is then still the full list, for servers that must keep seeing it. */
export type StreamChat = (messages: Message[], tools: LlmTool[], signal: AbortSignal, onProgress: (p: Progress) => void, all?: LlmTool[]) => Promise<Answer>;

/** The one interface behind which every kind of server hides. A local command-line program could be another. */
export interface Provider {
  models(signal?: AbortSignal): Promise<Model[]>;
  chat(model: string): StreamChat;
}

/** Far above any answer; a server that never stops must not fill the memory. */
const MAX_STREAM = 8_000_000;

/** Reads a body in text slices until the end; `flush` is given last. */
export async function eachChunk(res: Response, signal: AbortSignal, take: (text: string) => void, flush: string): Promise<void> {
  const body = res.body!.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  try {
    for (let size = 0; ;) {
      const { value, done } = await body.read();
      if ((size += value?.length ?? 0) > MAX_STREAM) throw new LlmError('stream', 'Réponse beaucoup trop longue : arrêtée.');
      take(done ? flush : value);
      if (done) return;
    }
  } catch (e) {
    void body.cancel().catch(() => {});
    if (e instanceof LlmError || signal.aborted) throw e;
    throw new LlmError('stream', 'La réponse a été coupée : connexion au serveur perdue.');
  }
}

/** Any OpenAI-compatible server behind `base`. `counts`: ask for the token count (paid services). */
export function openAi(base: string, counts = false): Provider {
  return {
    async models(signal) {
      const json = (await (await request(`${base}/models`, { signal })).json().catch(() => null)) as { data?: { id?: string; name?: unknown }[] } | null;
      if (!Array.isArray(json?.data)) throw new LlmError('server', 'Ce serveur répond, mais ne donne pas la liste de ses modèles. Saisissez le nom du modèle.');
      return json.data.flatMap((m) => (m.id ? [{ id: m.id, name: typeof m.name === 'string' && m.name.trim() ? m.name.trim() : m.id }] : []));
    },
    chat: (model) => async (messages, tools, signal, onProgress) => {
      // `raw` belongs to another kind of server, `failed` to none of these.
      const plain = messages.map((m) => (m.role === 'assistant' ? { role: m.role, content: m.content, ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) }
        : m.role === 'tool' ? { role: m.role, tool_call_id: m.tool_call_id, content: m.content } : m));
      const res = await request(`${base}/chat/completions`, {
        method: 'POST', signal,
        body: JSON.stringify({ model, messages: plain, ...(tools.length ? { tools } : {}), stream: true, ...(counts ? { stream_options: { include_usage: true } } : {}) }),
      });
      const all = collector();
      if ((res.headers.get('Content-Type') ?? '').includes('application/json')) {
        all.add((await res.json()) as Chunk); // a server that ignores `stream`
        onProgress(all.progress());
        return all.done();
      }
      const read = sseReader();
      let ended = false;
      // A blank line closes the last event when the server did not.
      await eachChunk(res, signal, (text) => {
        for (const data of read(text)) {
          if (data === '[DONE]') ended = true;
          else all.add(parse(data) as Chunk);
        }
        onProgress(all.progress());
      }, '\n\n');
      const answer = all.done();
      if (!ended && !answer.finish) throw new LlmError('stream', 'La réponse a été coupée avant la fin.');
      return answer;
    },
  };
}

export function parse(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    throw new LlmError('stream', 'Réponse illisible : ce serveur ne suit pas le format attendu.');
  }
}

/** Asks for one harmless call: the only sure way to know with a server that does not say. */
export async function canUseTools(chat: StreamChat, signal: AbortSignal): Promise<boolean> {
  const ping: LlmTool = { type: 'function', function: { name: 'verifier', description: 'Vérifie que les outils marchent.', parameters: { type: 'object', properties: {}, additionalProperties: false } } };
  try {
    return (await chat([{ role: 'user', content: 'Appelle l’outil « verifier », sans rien écrire.' }], [ping], signal, () => {}, [ping])).toolCalls.some((t) => t.function.name === 'verifier');
  } catch (e) {
    if (e instanceof LlmError && e.kind === 'no-tools') return false;
    throw e;
  }
}
