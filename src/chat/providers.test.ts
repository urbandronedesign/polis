import { claude, claudeCollector, requestBody, toClaude } from './anthropic';
import { isAssumedLocal, isPrivateAddress, whereOf } from './address';
import { canUseTools, LlmError, openAi, type LlmTool, type Message } from './llm';
import { newConversation, runTurn } from './loop';
import type { ToolHost } from './mcp';
import { ollama, toOllama } from './ollamaChat';
import { MAX_LEVELS as DRAWN } from '../volume/blocks';
import { badArguments, DEFS, MAX_LEVELS } from './tooldefs';

/** Recorded in form from the providers' documentation, cut in awkward places on purpose. */
const stream = (body: string, type: string, size = 7) => {
  const bytes = new TextEncoder().encode(body);
  let at = 0;
  return new Response(new ReadableStream({
    pull(c) {
      if (at >= bytes.length) return c.close();
      c.enqueue(bytes.slice(at, (at += size)));
    },
  }), { headers: { 'Content-Type': type } });
};
const events = (list: object[]) => list.map((e) => `event: ${(e as { type: string }).type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
const seen: { url: string; body: Record<string, unknown> | null }[] = [];
const answers = (...list: (() => Response)[]) => {
  seen.length = 0;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    seen.push({ url, body: init.body ? JSON.parse(init.body as string) : null });
    return list[Math.min(seen.length, list.length) - 1]();
  });
};
afterEach(() => vi.unstubAllGlobals());
const never = new AbortController().signal;
const tool: LlmTool = { type: 'function', function: { name: 'parcelle_actuelle', description: 'd', parameters: { type: 'object', properties: {} } } };
const ask: Message[] = [{ role: 'system', content: 'S' }, { role: 'user', content: 'Q' }];

const THINK = { type: 'thinking', thinking: '', signature: '' };
const CLAUDE_TOOL = events([
  { type: 'message_start', message: { usage: { input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 85, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: THINK },
  { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'SIG+é' } },
  { type: 'content_block_stop', index: 0 },
  { type: 'ping' },
  { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'Je regarde.' } },
  { type: 'content_block_stop', index: 1 },
  { type: 'content_block_start', index: 2, content_block: { type: 'tool_use', id: 'toolu_1', name: 'regles_plu', input: {} } },
  { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '' } },
  { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: '{"regle": "haut' } },
  { type: 'content_block_delta', index: 2, delta: { type: 'input_json_delta', partial_json: 'eur_max_m"}' } },
  { type: 'content_block_stop', index: 2 },
  { type: 'content_block_start', index: 3, content_block: { type: 'tool_use', id: 'toolu_2', name: 'parcelle_actuelle', input: {} } },
  { type: 'content_block_stop', index: 3 },
  { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 42 } },
  { type: 'message_stop' },
]);
const claudeSays = (text: string, stop = 'end_turn') => events([
  { type: 'message_start', message: { usage: { input_tokens: 3, output_tokens: 1 } } },
  { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
  { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason: stop }, usage: { output_tokens: 4 } },
  { type: 'message_stop' },
]);
const sse = (body: string) => () => stream(body, 'text/event-stream; charset=utf-8');

describe('Claude (recorded answers, never the real service)', () => {
  it('reads thinking, text, two tool calls and the token count', async () => {
    answers(sse(CLAUDE_TOOL));
    const a = await claude('/c').chat('claude-opus-5-6')(ask, [tool], never, () => {});
    expect(a.content).toBe('Je regarde.');
    expect(a.toolCalls.map((t) => [t.id, t.function.name, t.function.arguments])).toEqual([['toolu_1', 'regles_plu', '{"regle": "hauteur_max_m"}'], ['toolu_2', 'parcelle_actuelle', '{}']]);
    expect(a.usage).toEqual({ input: 100, output: 42 });
    expect((a.raw as object[])[0]).toEqual({ ...THINK, signature: 'SIG+é' });
    expect((a.raw as { input?: object }[])[2].input).toEqual({ regle: 'hauteur_max_m' });
    expect(seen[0].url).toBe('/c/messages');
    // Refused by the present models.
    for (const k of ['temperature', 'top_p', 'thinking']) expect(seen[0].body).not.toHaveProperty(k);
  });

  it('sends no empty text block back', async () => {
    answers(sse(events([
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 't', name: 'x', input: {} } }, { type: 'message_delta', delta: { stop_reason: 'tool_use' } }, { type: 'message_stop' },
    ])));
    expect((await claude('/c').chat('m')(ask, [tool], never, () => {})).raw).toEqual([{ type: 'tool_use', id: 't', name: 'x', input: {} }]);
  });

  it('groups the results of one answer in one message, failures marked', () => {
    const { system, messages } = toClaude([...ask,
      { role: 'assistant', content: 'a', tool_calls: [{ id: '1', type: 'function', function: { name: 'x', arguments: '{oops' } }, { id: '2', type: 'function', function: { name: 'y', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: '1', content: 'non', failed: true }, { role: 'tool', tool_call_id: '2', content: 'oui' }]);
    expect(system).toBe('S');
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(messages[2].content).toEqual([{ type: 'tool_result', tool_use_id: '1', content: 'non', is_error: true }, { type: 'tool_result', tool_use_id: '2', content: 'oui' }]);
  });

  it('keeps the tools in the request when none may be used any more', () => {
    expect(requestBody('m', ask, [], [tool])).toMatchObject({ tools: [{ name: 'parcelle_actuelle' }], tool_choice: { type: 'none' } });
    expect(requestBody('m', ask, [tool], [tool])).not.toHaveProperty('tool_choice');
  });

  it('runs no call of an answer that was cut, and says when it was', async () => {
    answers(sse(CLAUDE_TOOL.replace('"stop_reason":"tool_use"', '"stop_reason":"max_tokens"')));
    const a = await claude('/c').chat('m')(ask, [tool], never, () => {});
    expect(a).toMatchObject({ toolCalls: [], finish: 'length' });
    answers(sse(CLAUDE_TOOL.slice(0, CLAUDE_TOOL.indexOf('event: message_delta'))));
    await expect(claude('/c').chat('m')(ask, [tool], never, () => {})).rejects.toMatchObject({ kind: 'stream' });
  });

  it.each([
    [() => sse(claudeSays('', 'refusal'))(), 'refused'],
    [() => sse(events([{ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }]))(), 'busy'],
    [() => Response.json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, { status: 401 }), 'auth'],
    [() => Response.json({ error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } }, { status: 400 }), 'credit'],
    [() => Response.json({ error: { message: 'rate' } }, { status: 429 }), 'busy'],
    [() => Response.json({ error: { message: 'model: claude-x' } }, { status: 404 }), 'model'],
    [() => Response.json({ error: 'Anthropic ne répond pas.' }, { status: 502, headers: { 'X-Polis-Relay': 'unreachable' } }), 'unreachable'],
  ])('names what went wrong (%#)', async (answer, kind) => {
    answers(answer);
    await expect(claude('/c').chat('m')(ask, [tool], never, () => {})).rejects.toMatchObject({ kind });
  });

  it('within a question only adds to what was sent, thinking untouched; the next one starts without it', async () => {
    answers(sse(CLAUDE_TOOL), sse(claudeSays('Voilà.')), sse(claudeSays('Encore.')));
    const host: ToolHost = { tools: [{ title: 'P', action: false, spec: tool }, { title: 'R', action: false, spec: { ...tool, function: { ...tool.function, name: 'regles_plu' } } }], call: async () => ({ text: '{"ok":1}', failed: false, sources: [] }) };
    const conversation = newConversation();
    const go = (question: string) => runTurn({ to: 'x', conversation, question, host, llm: claude('/c').chat('m'), parcelId: () => 'A', signal: never, events: { progress() {}, toolStart() {}, toolEnd() {} } });
    await go('Un ?');
    const [first, second] = seen.map((s) => s.body as { system: string; tools: unknown; messages: { content: unknown }[] });
    expect(second.system).toBe(first.system);
    expect(second.tools).toEqual(first.tools);
    expect(second.messages.slice(0, first.messages.length)).toEqual(first.messages);
    expect((second.messages[1].content as object[])[0]).toEqual({ ...THINK, signature: 'SIG+é' });
    await go('Deux ?');
    const third = seen[2].body as { messages: { content: unknown }[] };
    expect(third.messages).toHaveLength(3);
    expect(JSON.stringify(third)).not.toContain('SIG');
    expect(String(third.messages[0].content)).toContain('Outils lus : regles_plu, parcelle_actuelle');
  });

  it('lists models by their names', async () => {
    answers(() => Response.json({ data: [{ id: 'claude-opus-5-6', display_name: 'Claude Opus 5.6' }] }));
    expect(await claude('/c').models()).toEqual([{ id: 'claude-opus-5-6', name: 'Claude Opus 5.6', tools: true }]);
  });

  it('ignores an unknown event', () => {
    const c = claudeCollector();
    c.add({ type: 'something_new' });
    expect(c.progress()).toEqual({ content: '', thinking: false });
  });
});

describe('Ollama', () => {
  const lines = (list: object[]) => () => stream(list.map((l) => JSON.stringify(l)).join('\n'), 'application/x-ndjson');
  it('reads thinking, text, calls and counts, even without a final line break', async () => {
    answers(lines([
      { message: { role: 'assistant', content: '', thinking: 'hm' } }, { message: { content: 'Été' } },
      { message: { content: '', tool_calls: [{ function: { name: 'parcelle_actuelle', arguments: { a: 1 } } }] } },
      { message: { content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 9, eval_count: 2 }]));
    const steps: boolean[] = [];
    const a = await ollama('/o').chat('m')(ask, [tool], never, (p) => steps.push(p.thinking));
    expect(a).toMatchObject({ content: 'Été', finish: 'stop', usage: { input: 9, output: 2 }, toolCalls: [{ function: { name: 'parcelle_actuelle', arguments: '{"a":1}' } }] });
    expect(steps).toContain(true);
    // A context long enough, and an error rather than a silent cut.
    expect(seen[0].body).toMatchObject({ options: { num_ctx: 16384 }, truncate: false });
  });
  it.each([
    [() => Response.json({ error: 'registry.ollama.ai/library/gemma3:4b does not support tools' }, { status: 400 }), 'no-tools'],
    [() => Response.json({ error: 'request (4011 tokens) exceeds the available context size (2048 tokens), try increasing it' }, { status: 400 }), 'context'],
    [lines([{ message: { content: 'Bon' } }]), 'stream'],
    [lines([{ error: 'model runner has unexpectedly stopped' }]), 'server'],
  ])('names what went wrong (%#)', async (answer, kind) => {
    answers(answer);
    await expect(ollama('/o').chat('m')(ask, [tool], never, () => {})).rejects.toMatchObject({ kind });
  });
  it('says which models use tools, and which run on the internet', async () => {
    answers(() => Response.json({ models: [{ name: 'q', capabilities: ['completion', 'tools'] }, { name: 'g', capabilities: ['completion'] }, { name: 'x:cloud', remote_host: 'https://ollama.com' }] }));
    expect(await ollama('/o').models()).toEqual([{ id: 'g', name: 'g', tools: false }, { id: 'q', name: 'q', tools: true }, { id: 'x:cloud', name: 'x:cloud', remote: true }]);
  });
  it('names the tool of each result', () => {
    expect(toOllama([{ role: 'assistant', content: null, tool_calls: [{ id: '1', type: 'function', function: { name: 'x', arguments: '{"a":2}' } }] }, { role: 'tool', tool_call_id: '1', content: 'r' }]))
      .toEqual([{ role: 'assistant', content: '', tool_calls: [{ function: { name: 'x', arguments: { a: 2 } } }] }, { role: 'tool', content: 'r', tool_name: 'x' }]);
  });
});

describe('any OpenAI-compatible server', () => {
  it('sends nothing of another kind of server, and asks for the count of a paid one', async () => {
    answers(sse('data: {"choices":[{"delta":{"content":"Oui"},"finish_reason":"stop"}]}\n\ndata: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":1}}\n\ndata: [DONE]\n\n'));
    const a = await openAi('/s', true).chat('m')([...ask, { role: 'assistant', content: 'x', raw: [{ secret: 1 }] }, { role: 'tool', tool_call_id: '1', content: 'r', failed: true }], [tool], never, () => {});
    expect(a).toMatchObject({ content: 'Oui', usage: { input: 7, output: 1 } });
    expect(JSON.stringify(seen[0].body)).not.toMatch(/secret|failed/);
    expect(seen[0].body).toMatchObject({ stream_options: { include_usage: true } });
  });

  it('Stop ends the request', async () => {
    const stop = new AbortController();
    vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => new Response(new ReadableStream({
      start(c) {
        c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"Bon"}}]}\n\n'));
        init.signal!.addEventListener('abort', () => c.error(init.signal!.reason));
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } }));
    const run = openAi('/s').chat('m')(ask, [], stop.signal, () => stop.abort());
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('finds out whether a model calls tools', async () => {
    answers(sse('data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"a","function":{"name":"verifier","arguments":"{}"}}]},"finish_reason":"tool_calls"}]}\n\ndata: [DONE]\n\n'),
      sse('data: {"choices":[{"delta":{"content":"verifier()"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'),
      () => Response.json({ error: { message: '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set' } }, { status: 400 }),
      () => Response.json({ error: { message: 'no' } }, { status: 401 }));
    const chat = openAi('/s').chat('m');
    expect(await canUseTools(chat, never)).toBe(true);
    expect(await canUseTools(chat, never)).toBe(false);
    expect(await canUseTools(chat, never)).toBe(false);
    await expect(canUseTools(chat, never)).rejects.toBeInstanceOf(LlmError);
  });
});

describe('conversation', () => {
  const say = (content: string) => ({ content, toolCalls: [], finish: 'stop' });
  const host = (ran: string[]): ToolHost => ({ tools: [{ title: 'P', action: false, spec: tool }], call: async (name) => { ran.push(name); return { text: '{}', failed: false, sources: [] }; } });
  const quiet = { progress() {}, toolStart() {}, toolEnd() {} };

  it('asks nothing once the token limit is reached', async () => {
    let asked = 0;
    let used = 0;
    const ran: string[] = [];
    const run = () => runTurn({
      to: 'x', conversation: newConversation(), question: 'Q', host: host(ran), parcelId: () => null, signal: never, mayAsk: () => used < 100,
      events: { ...quiet, used: (u) => { used += u.input + u.output; } },
      llm: async () => { asked++; return { ...say(''), toolCalls: [{ id: '1', type: 'function', function: { name: 'parcelle_actuelle', arguments: '{}' } }], usage: { input: 90, output: 20 } }; },
    });
    expect((await run()).end).toBe('budget');
    expect(asked).toBe(1);
    expect((await run()).end).toBe('budget');
    expect(asked).toBe(1);
  });

  it('does not run the same call a third time', async () => {
    const ran: string[] = [];
    await runTurn({ to: 'x', conversation: newConversation(), question: 'Q', host: host(ran), parcelId: () => null, signal: never, events: quiet, llm: async () => ({ ...say(''), toolCalls: [{ id: '1', type: 'function', function: { name: 'parcelle_actuelle', arguments: '{}' } }] }) });
    expect(ran).toHaveLength(2);
  });

  it('gives the method to the model, and neither to the guard nor to the history', async () => {
    const conversation = newConversation();
    let read = '';
    const r = await runTurn({ to: 'x', conversation, question: 'Bonjour', method: 'Hauteur maximale autorisée : 99 m.', host: host([]), parcelId: () => null, signal: never, events: quiet, llm: async (m) => { read = m.at(-1)!.content!; return say('Il y a 99 m ici.'); } });
    expect(read).toContain('99 m');
    expect(r.checked.lines[0][0].refused).toBe('chiffre');
    expect(JSON.stringify(conversation)).not.toContain('99 m');
  });

  it('gives what was said before to no other service without a word', async () => {
    const conversation = newConversation();
    const got: string[] = [];
    const go = (question: string, to: string) => runTurn({ to, conversation, question, host: host([]), parcelId: () => null, signal: never, events: quiet, llm: async (m) => { got.push(`${to} ${JSON.stringify(m)}`); return say('ok'); } });
    await go('Le client secret', 'a');
    await expect(go('Et le vent ?', 'b')).rejects.toMatchObject({ kind: 'config' });
    expect(got).toHaveLength(1);
    await go('Et le vent ?', 'a');
    conversation.readers.push('b'); // the person agreed
    await go('Et la pluie ?', 'b');
    expect(got[2]).toContain('Le client secret');
  });

  it('counts the tokens of an answer that was stopped, and cuts one that never ends', async () => {
    const used: number[] = [];
    const events = { ...quiet, used: (u: { input: number; output: number }) => { used.push(u.input + u.output); } };
    const stop = new AbortController();
    const endless = (after: number) => async (_m: Message[], _t: unknown, signal: AbortSignal, onProgress: (p: { content: string; thinking: boolean }) => void) => {
      for (let i = 1; ; i++) {
        onProgress({ content: 'Bonjour. '.repeat(i * 100), thinking: false });
        if (i === after) stop.abort();
        signal.throwIfAborted();
        if (i > 1000) throw new Error('never cut');
      }
    };
    const base = { to: 'x', question: 'Q', host: host([]), parcelId: () => null, events };
    expect((await runTurn({ ...base, conversation: newConversation(), signal: stop.signal, llm: endless(3) as never })).end).toBe('stopped');
    expect(used[0]).toBeGreaterThan(700);
    const long = await runTurn({ ...base, conversation: newConversation(), signal: never, llm: endless(-1) as never });
    expect(long.end).toBe('cut');
    expect(long.checked.lines.flat().map((p) => p.text).join('').length).toBeLessThanOrEqual(20_000);
    expect(used).toHaveLength(2);
  });

  it('says that a change was made when it was stopped just after', async () => {
    const stop = new AbortController();
    const h: ToolHost = { tools: [{ title: 'M', action: true, spec: tool }], call: async () => { stop.abort(); return { text: '{}', failed: false, sources: [] }; } };
    const r = await runTurn({ to: 'x', conversation: newConversation(), question: 'Ouvre la parcelle', host: h, parcelId: () => null, signal: stop.signal, events: quiet, llm: async () => ({ ...say(''), toolCalls: [{ id: '1', type: 'function', function: { name: 'parcelle_actuelle', arguments: '{}' } }] }) });
    expect(r).toMatchObject({ end: 'stopped', doneBeforeStop: true, nothingDone: false });
  });
});

describe('arguments', () => {
  it('allows as many levels as the workshop', () => expect(MAX_LEVELS).toBe(DRAWN));

  it.each([
    ['modifier_volume', { niveaux: 5 }, null], ['modifier_volume', { niveaux: 5.5 }, 'entier'], ['modifier_volume', { niveaux: '5' }, 'nombre'], ['modifier_volume', { mur: { numero: 1 } }, 'mur.longueur_m'],
    ['modifier_volume', { hauteur_etage_m: 80 }, 'entre 2 et 8'], ['regles_plu', { regle: 'x' }, 'valeurs possibles'], ['regles_plu', { __proto__x: 1 }, 'n’existe pas'], ['chercher_adresse', {}, 'manque'],
    ['chercher_adresse', { adresse: 'x'.repeat(161) }, 'caractères'], ['parcelle_actuelle', [], 'objet'],
  ])('%s %j', (name, args, expected) => {
    const bad = badArguments(DEFS[name as keyof typeof DEFS].input, args);
    if (expected) expect(bad).toContain(expected);
    else expect(bad).toBeNull();
  });
});

describe('addresses', () => {
  it('knows this computer, the network and the internet apart', () => {
    expect(['http://localhost:1/v1', 'http://192.168.1.20:8000/v1', 'http://gpu-pc:8000/v1', 'https://api.example.com/v1'].map(whereOf)).toEqual(['here', 'school', 'school', 'internet']);
    expect(['http://ai/v1', 'https://x.internal/v1', 'http://pc.local:1/v1', 'http://192.168.1.20/v1', 'http://[fd00::1]/v1', 'http://localhost/v1', 'https://api.example.com/v1'].map(isAssumedLocal)).toEqual([true, true, true, false, false, false, false]);
    for (const u of ['http://10.evil.com', 'http://192.168.1.20.evil.com', 'http://172.32.0.1', 'http://fd.example.org']) expect(isPrivateAddress(u)).toBe(false);
  });
});

describe('proposed lessons', () => {
  const base = { competence: 'analyser-site', probleme: 'etat_confondu' as const, attendu: 'Dire que la donnée est inconnue.' };
  it('keeps a general one once, and refuses what points at somebody or somewhere', async () => {
    const { addLesson, lessons, removeLesson, setLesson } = await import('./lessons');
    expect(addLesson({ ...base, constat: '« Non récupéré » a été lu comme « aucun risque ».' })).toBeNull();
    expect(addLesson({ ...base, constat: 'non récupéré a été lu comme aucun risque' })).toContain('déjà');
    for (const constat of ['Écrire à jean@exemple.fr pour voir', 'Voir https://exemple.fr/page', 'Appeler le 06 12 34 56 78 demain', 'La parcelle AB 12 est en zone UA', 'Le 12 rue de la Paix est faux']) expect(addLesson({ ...base, constat }), constat).toContain('refusée');
    expect(lessons()).toHaveLength(1);
    setLesson(lessons()[0].id, 'acceptée');
    expect(lessons()[0].status).toBe('acceptée');
    removeLesson(lessons()[0].id);
    expect(lessons()).toEqual([]);
  });
});

describe('Ollama models that answer from the internet', () => {
  const tags = (m: object) => () => Response.json({ models: [{ name: 'mon-modele:latest', size: 4e9, capabilities: ['tools'], ...m }] });
  it('are known by what Ollama says or by their size, whatever their name; unknown counts as internet', async () => {
    const { describe: about } = await import('./providers');
    for (const [m, remote, where] of [[{ remote_host: 'https://ollama.com:443', size: 380 }, true, 'internet'], [{ size: 380 }, true, 'internet'], [{ size: undefined }, undefined, 'internet'], [{}, false, 'here']] as const) {
      answers(tags(m));
      const [x] = await ollama('/o').models();
      expect(x.remote, JSON.stringify(m)).toBe(remote);
      expect(about('ollama', x.id, x.name, x.remote)).toMatchObject({ where, cloud: where === 'internet' });
    }
  });
});

describe('where a question goes, looked at again before it leaves', () => {
  const at = (port: number, set = true) => () => Response.json({ lab: false, slots: { server: { set, url: `http://127.0.0.1:${port}/v1`, where: 'here' }, cloud: { set: false }, anthropic: { set: false } } });
  it('sees an address changed in another window, and one taken away', async () => {
    const p = await import('./providers');
    answers(at(1));
    await p.refresh();
    const shown = p.describe('server', 'm', 'm');
    answers(at(2));
    const now = await p.checked(shown);
    expect(now.to).not.toBe(shown.to);
    expect(now.address).toBe('http://127.0.0.1:2/v1');
    answers(at(2, false));
    await expect(p.checked(shown)).rejects.toMatchObject({ kind: 'config' });
  });
  it('tells the relay which address was shown, and understands its refusal', async () => {
    const p = await import('./providers');
    let said: string | null = '';
    vi.stubGlobal('fetch', async (_: string, i: RequestInit) => {
      said = new Headers(i.headers).get('X-Polis-To');
      return Response.json({ error: 'L’adresse de ce serveur a changé.' }, { status: 409, headers: { 'X-Polis-Relay': 'moved' } });
    });
    await expect(p.providerOf('server', 'http://127.0.0.1:1/v1').chat('m')(ask, [], never, () => {})).rejects.toMatchObject({ kind: 'moved' });
    expect(decodeURIComponent(said!)).toBe('http://127.0.0.1:1/v1');
  });
  it('keeps a vision test that worked, and never one that failed', async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
    const p = await import('./providers');
    answers(at(1));
    await p.refresh();
    const c = p.describe('server', 'aveugle', 'aveugle');
    const about = () => { answers(() => Response.json({ data: [{ id: 'aveugle' }] })); return p.abilityOf(c, never); };
    p.learnSees('server', 'aveugle', false);
    expect((await about()).vision).toBe(false);
    expect(kept.get('polis.chatSees') ?? '').not.toContain('aveugle');
    expect(p.wasTested(c)).toBe(true);
    p.testAgain(c);
    expect((await about()).vision).toBeUndefined();
    p.learnSees('server', 'aveugle', true);
    expect((await about()).vision).toBe(true);
    expect(kept.get('polis.chatSees')).toContain('aveugle');
  });
});
