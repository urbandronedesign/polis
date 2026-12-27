/**
 * Ollama by its own `/api/chat`, not its OpenAI-compatible one: only this one lets Polis ask for a
 * context long enough. With the default one Ollama cuts the start of the conversation, rules and tools
 * included, without a word; `truncate: false` makes it say so instead. It also says which models can use tools.
 */

import { isRemoteModel } from './address';
import { eachChunk, httpError, LlmError, parse, request, splitThinking, type Message, type Provider, type ToolCall, type Usage } from './llm';

/** The rules, the tools and a few long extracts. */
const CONTEXT = 16_384;

interface Line {
  message?: { content?: string; thinking?: string; tool_calls?: { id?: string; function?: { name?: string; arguments?: unknown } }[] };
  done?: boolean;
  done_reason?: string;
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

export function toOllama(messages: Message[]): object[] {
  const names = new Map<string, string>();
  return messages.map((m) => {
    if (m.role === 'tool') return { role: 'tool', content: m.content, tool_name: names.get(m.tool_call_id) ?? '' };
    if (m.role !== 'assistant') return { role: m.role, content: m.content };
    for (const t of m.tool_calls ?? []) names.set(t.id, t.function.name);
    return {
      role: 'assistant', content: m.content ?? '',
      ...(m.tool_calls ? { tool_calls: m.tool_calls.map((t) => ({ function: { name: t.function.name, arguments: read(t.function.arguments) } })) } : {}),
    };
  });
}
function read(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

export function ollama(base: string): Provider {
  return {
    async models(signal) {
      const json = (await (await request(`${base}/api/tags`, { signal })).json()) as { models?: { name: string; size?: number; remote_host?: string; remote_model?: string; capabilities?: string[] }[] };
      return (json.models ?? []).map((m) => ({
        id: m.name, name: m.name, ...(m.capabilities ? { tools: m.capabilities.includes('tools') } : {}), remote: isRemoteModel(m),
      })).sort((a, b) => a.name.localeCompare(b.name));
    },
    chat: (model) => async (messages, tools, signal, onProgress) => {
      const res = await request(`${base}/api/chat`, { method: 'POST', signal, body: JSON.stringify({ model, messages: toOllama(messages), ...(tools.length ? { tools } : {}), stream: true, truncate: false, shift: false, options: { num_ctx: CONTEXT } }) });
      let content = '';
      let thinking = false;
      let last: Line | null = null;
      let rest = '';
      const toolCalls: ToolCall[] = [];
      await eachChunk(res, signal, (text) => {
        const lines = (rest + text).split('\n');
        rest = lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const o = parse(line) as Line;
          if (o.error) throw httpError(200, o.error);
          content += o.message?.content ?? '';
          thinking = !o.message?.content && !!o.message?.thinking;
          for (const t of o.message?.tool_calls ?? []) {
            if (t.function?.name) toolCalls.push({ id: t.id || `appel_${Date.now()}_${toolCalls.length}`, type: 'function', function: { name: t.function.name, arguments: typeof t.function.arguments === 'string' ? t.function.arguments : JSON.stringify(t.function.arguments ?? {}) } });
          }
          if (o.done) last = o;
        }
        const now = splitThinking(content);
        onProgress({ content: now.answer, thinking: thinking || now.thinking });
      }, '\n');
      const end = last as Line | null;
      if (!end) throw new LlmError('stream', 'La réponse a été coupée avant la fin.');
      const usage: Usage = { input: end.prompt_eval_count ?? 0, output: end.eval_count ?? 0 };
      return { content: splitThinking(content).answer, toolCalls, finish: end.done_reason ?? 'stop', usage };
    },
  };
}
